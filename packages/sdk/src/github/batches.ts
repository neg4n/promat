import type { Outcome } from './client'

export const BATCH_SIZE = 20

/** What `onSettled` returns: go on, or stop because the budget is spent (`retryAt` from GitHub). */
export type Next = 'continue' | Readonly<{ stop: Readonly<{ retryAt: string | null }> }>

/**
 * Sends `items` in batches of `BATCH_SIZE`, one request at a time. A batch the server finds too heavy is
 * split in two and sent again; a single item that is still too heavy settles as `overloaded`. When a request
 * is rate-limited, or `onSettled` stops, every batch not yet sent settles as `rate-limited` without a request.
 */
export const sendInBatches = async <Item, T>(
  items: ReadonlyArray<Item>,
  send: (batch: ReadonlyArray<Item>) => Promise<Outcome<T>>,
  onSettled: (batch: ReadonlyArray<Item>, outcome: Outcome<T>) => Next
): Promise<void> => {
  const queue: Array<ReadonlyArray<Item>> = []
  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    queue.push(items.slice(start, start + BATCH_SIZE))
  }

  for (let batch = queue.shift(); batch !== undefined; batch = queue.shift()) {
    const outcome = await send(batch)
    if (outcome.kind === 'overloaded' && batch.length > 1) {
      const half = Math.ceil(batch.length / 2)
      queue.unshift(batch.slice(0, half), batch.slice(half))
      continue
    }
    const next = onSettled(batch, outcome)
    const stop = outcome.kind === 'rate-limited' ? outcome : next === 'continue' ? null : next.stop
    if (stop !== null) {
      for (const unsent of queue.splice(0)) {
        onSettled(unsent, {
          kind: 'rate-limited',
          retryAt: stop.retryAt,
          message: 'not sent: the rate limit was reached',
        })
      }
    }
  }
}
