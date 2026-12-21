import { describe, it, expect } from 'vitest'
import { atLeast } from '../floor'

function clock(times: number[]) {
  const slept: number[] = []
  // Past the listed times the clock reads Infinity, so a re-check after the last sleep ends the wait.
  return { slept, now: () => times.shift() ?? Infinity, sleep: async (ms: number) => { slept.push(ms) } }
}

describe('atLeast', () => {
  it('pads a fast answer up to the floor', async () => {
    const c = clock([1000, 1120])
    await expect(atLeast(500, async () => 'ok', c)).resolves.toBe('ok')
    expect(c.slept).toEqual([380])
  })

  // A Node timer can fire about 1 ms early against Date.now(): the suite once measured 499 ms
  // (2026-10-09). The floor re-reads the clock after each sleep and sleeps the rest.
  it('sleeps again when the timer fires early, so the floor is never short', async () => {
    const c = clock([1000, 1120, 1499, 1500])
    await atLeast(500, async () => 'ok', c)
    expect(c.slept).toEqual([380, 1])
  })

  it('does not pad a slow answer', async () => {
    const c = clock([1000, 1700])
    await atLeast(500, async () => 'ok', c)
    expect(c.slept).toEqual([])
  })

  it('pads a refusal too, then lets it through', async () => {
    const c = clock([1000, 1010])
    await expect(atLeast(500, async () => { throw new Error('no') }, c)).rejects.toThrow('no')
    expect(c.slept).toEqual([490])
  })
})
