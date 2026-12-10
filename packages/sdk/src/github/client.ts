import type { GitHubAccess } from '../types'

const API = 'https://api.github.com'

export type GraphQLError = Readonly<{
  type?: string
  path?: ReadonlyArray<string | number>
  message: string
}>

/** What a request came to. Expected failures are values, so the caller can halve, stop or record. */
export type Outcome<T> =
  | Readonly<{ kind: 'ok'; value: T }>
  /** 502, 503, 504, or a GraphQL response without `data`: the request was too heavy. */
  | Readonly<{ kind: 'overloaded'; message: string }>
  | Readonly<{ kind: 'rate-limited'; retryAt: string | null; message: string }>
  | Readonly<{ kind: 'failed'; status: number; message: string }>

export type GraphQLResult<T> = Readonly<{ data: T; errors: ReadonlyArray<GraphQLError> }>
export type RestResult<T> = Readonly<{ body: T; remaining: number | null; resetAt: string | null }>

export type GitHubClient = Readonly<{
  /**
   * `T` is the `data` shape the document selects. GitHub validates every document against its schema,
   * so a response with `data` has that shape; only the presence of `data` is checked here.
   */
  graphql: <T>(
    document: string,
    variables: Readonly<Record<string, string | null>>
  ) => Promise<Outcome<GraphQLResult<T>>>
  /** `T` is the documented response body of the endpoint. */
  rest: <T>(pathAndQuery: string) => Promise<Outcome<RestResult<T>>>
}>

const resetTime = (headers: Headers): string | null => {
  const reset = Number(headers.get('x-ratelimit-reset'))
  return reset > 0 ? new Date(reset * 1000).toISOString() : null
}

const remainingOf = (headers: Headers): number | null => {
  const remaining = headers.get('x-ratelimit-remaining')
  return remaining === null ? null : Number(remaining)
}

const retryTime = (headers: Headers): string | null => {
  const seconds = Number(headers.get('retry-after'))
  return seconds > 0 ? new Date(Date.now() + seconds * 1000).toISOString() : resetTime(headers)
}

/** GitHub signals a spent budget with 403 or 429 plus `x-ratelimit-remaining: 0` or `retry-after`. */
const isRateLimited = (response: Response): boolean =>
  (response.status === 403 || response.status === 429) &&
  (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after'))

const messageOf = async (response: Response): Promise<string> => {
  const text = await response.text()
  try {
    const body: { message?: unknown } = JSON.parse(text)
    return typeof body.message === 'string' ? body.message : text.slice(0, 200)
  } catch {
    return text.slice(0, 200)
  }
}

/** The outcome of any response that is not a 2xx. Throws for 401: no other request can succeed. */
const failure = async (response: Response): Promise<Outcome<never>> => {
  const message = `${response.status} ${await messageOf(response)}`
  if (response.status === 401) {
    throw new Error(`GitHub rejected the token: ${message}`)
  }
  if (isRateLimited(response)) {
    return { kind: 'rate-limited', retryAt: retryTime(response.headers), message }
  }
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    return { kind: 'overloaded', message }
  }
  return { kind: 'failed', status: response.status, message }
}

/** Throws when the token is empty. */
export const createClient = (access: GitHubAccess): GitHubClient => {
  if (access.token.trim() === '') {
    throw new Error('A GitHub token is required: the GraphQL API refuses anonymous requests.')
  }
  const fetch = access.fetch ?? globalThis.fetch
  const headers = {
    authorization: `Bearer ${access.token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    // GitHub refuses requests without a user agent, and workerd's fetch does not add one.
    'user-agent': 'promat-sdk',
  }

  const graphql = async <T>(
    document: string,
    variables: Readonly<Record<string, string | null>>
  ): Promise<Outcome<GraphQLResult<T>>> => {
    const response = await fetch(`${API}/graphql`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ query: document, variables }),
    })
    if (!response.ok) {
      return failure(response)
    }
    const text = await response.text()
    let body: { data?: T | null; errors?: ReadonlyArray<GraphQLError> }
    try {
      body = JSON.parse(text)
    } catch {
      return { kind: 'overloaded', message: `${response.status} ${text.slice(0, 200)}` }
    }
    const errors = body.errors ?? []
    const rateLimited = errors.find(error => error.type === 'RATE_LIMITED')
    if (rateLimited !== undefined) {
      return {
        kind: 'rate-limited',
        retryAt: resetTime(response.headers),
        message: rateLimited.message,
      }
    }
    if (body.data === undefined || body.data === null) {
      return {
        kind: 'overloaded',
        message: errors.map(error => error.message).join('; ') || 'no data in the response',
      }
    }
    return { kind: 'ok', value: { data: body.data, errors } }
  }

  const rest = async <T>(pathAndQuery: string): Promise<Outcome<RestResult<T>>> => {
    const response = await fetch(`${API}${pathAndQuery}`, { headers })
    if (!response.ok) {
      return failure(response)
    }
    const body: T = await response.json()
    return {
      kind: 'ok',
      value: {
        body,
        remaining: remainingOf(response.headers),
        resetAt: resetTime(response.headers),
      },
    }
  }

  return { graphql, rest }
}
