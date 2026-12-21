const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Runs `work` and answers no sooner than `ms` after it started, success and refusal alike, so the
 * staff path's extra database work cannot be told from the unknown-number path by timing
 * (spec 4b §4.3). `clock` is for tests.
 */
export async function atLeast<T>(
  ms: number,
  work: () => Promise<T>,
  clock: { now: () => number; sleep: (ms: number) => Promise<void> } = { now: () => Date.now(), sleep: delay },
): Promise<T> {
  const start = clock.now()
  try {
    return await work()
  } finally {
    // A Node timer can fire about 1 ms early against Date.now(), so re-read the clock and sleep the rest.
    for (let left = ms - (clock.now() - start); left > 0; left = ms - (clock.now() - start)) await clock.sleep(left)
  }
}
