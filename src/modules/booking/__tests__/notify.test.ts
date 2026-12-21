import { describe, it, expect, afterEach, vi } from 'vitest'
import { RecordingNotifier } from '../notify/recording'
import { NoneNotifier } from '../notify/none'
import { ConsoleNotifier } from '../notify/console'
import { getNotifier } from '../notify'

describe('notifier', () => {
  it('records what it was asked to send', async () => {
    const n = new RecordingNotifier()
    await n.send({ to: '+989121234567', kind: 'reminder_24h', params: { time: '۱۴:۳۰' } })
    expect(n.sent).toHaveLength(1)
    expect(n.sent[0].kind).toBe('reminder_24h')
    expect(n.sent[0].params.time).toBe('۱۴:۳۰')
  })

  it('none adapter accepts everything and sends nothing', async () => {
    const n = new NoneNotifier()
    await expect(
      n.send({ to: '+989121234567', kind: 'booking_confirmed', params: {} }),
    ).resolves.toBeUndefined()
  })
})

// CRITICAL 2: ConsoleNotifier prints the live OTP code in plain text — that's
// its only purpose in dev, but it must never be reachable in production.
describe('getNotifier', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('refuses NOTIFY_PROVIDER=console in production', () => {
    vi.stubEnv('NOTIFY_PROVIDER', 'console')
    vi.stubEnv('NODE_ENV', 'production')
    expect(() => getNotifier()).toThrow('NOTIFY_PROVIDER=console is not allowed in production')
  })

  it('returns the console notifier outside production', () => {
    vi.stubEnv('NOTIFY_PROVIDER', 'console')
    vi.stubEnv('NODE_ENV', 'test')
    expect(getNotifier()).toBeInstanceOf(ConsoleNotifier)
  })
})
