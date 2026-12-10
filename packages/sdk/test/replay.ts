import { readFileSync } from 'node:fs'

/** A recorded GitHub response, by file name in fixtures/github. */
export const recorded = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/github/${name}`, import.meta.url), 'utf8'))

export const recordedText = (name: string): string =>
  readFileSync(new URL(`./fixtures/github/${name}`, import.meta.url), 'utf8')

export type Reply = Readonly<{
  status?: number
  /** A string is sent as is (an HTML error page); anything else as JSON. */
  body: unknown
  headers?: Readonly<Record<string, string>>
}>

/**
 * `graphql:<operation name>` for a GraphQL request, `GET <path and query>` (a prefix) for REST.
 * The replay fails the test on any request that does not match the next step.
 */
export type Step = Readonly<{ expect: string; reply: Reply }>

export type SentRequest = Readonly<{
  route: string
  headers: Headers
  /** GraphQL only. */
  query: string | null
  variables: Readonly<Record<string, unknown>>
}>

const operationName = (query: string): string => /query\s+(\w+)/.exec(query)?.[1] ?? '?'

export const replayFetch = (steps: ReadonlyArray<Step>) => {
  const queue = [...steps]
  const requests: SentRequest[] = []

  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const method = init?.method ?? 'GET'
    const headers = new Headers(init?.headers)
    let route = `${method} ${url.pathname}${url.search}`
    let query: string | null = null
    let variables: Readonly<Record<string, unknown>> = {}

    if (url.pathname === '/graphql') {
      const body: { query: string; variables: Record<string, unknown> } = JSON.parse(
        String(init?.body)
      )
      query = body.query
      variables = body.variables
      route = `graphql:${operationName(body.query)}`
    }
    requests.push({ route, headers, query, variables })

    const step = queue.shift()
    if (step === undefined || !route.startsWith(step.expect)) {
      throw new Error(`unexpected request ${route}; expected ${step?.expect ?? 'none'}`)
    }
    const { status = 200, body, headers: replyHeaders = {} } = step.reply
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: {
        'content-type': typeof body === 'string' ? 'text/html' : 'application/json',
        ...replyHeaders,
      },
    })
  }

  return { fetch, requests, pending: () => queue.length }
}
