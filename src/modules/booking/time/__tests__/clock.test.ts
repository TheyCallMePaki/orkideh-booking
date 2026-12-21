import { describe, it, expect } from 'vitest'
import { parseHm, formatHm, zonedTimeToUtc, utcToZonedMinutes } from '../clock'

describe('parseHm', () => {
  it.each([
    ['00:00', 0],
    ['09:30', 570],
    ['23:59', 1439],
  ])('parses %s', (s, m) => expect(parseHm(s)).toBe(m))

  it.each(['24:00', '09:60', '9:30', 'nine', '', '09:30:00'])('rejects %s', (s) => {
    expect(() => parseHm(s)).toThrow(/زمان نامعتبر است/)
  })
})

describe('formatHm', () => {
  it('pads to two digits both sides', () => {
    expect(formatHm(570)).toBe('09:30')
    expect(formatHm(0)).toBe('00:00')
    expect(formatHm(1439)).toBe('23:59')
  })
  it('round-trips with parseHm', () => {
    for (const m of [0, 1, 570, 725, 1439]) expect(parseHm(formatHm(m))).toBe(m)
  })
})

describe('zonedTimeToUtc', () => {
  it('converts a Tehran wall-clock time to the right instant', () => {
    // Iran is UTC+03:30 with no DST since 2022.
    const utc = zonedTimeToUtc('2026-09-01', parseHm('09:30'), 'Asia/Tehran')
    expect(utc.toISOString()).toBe('2026-09-01T06:00:00.000Z')
  })

  it('handles a zone that does observe DST, on both sides of the change', () => {
    // Berlin: CEST (+02:00) in July, CET (+01:00) in January.
    expect(zonedTimeToUtc('2026-07-01', parseHm('09:00'), 'Europe/Berlin').toISOString())
      .toBe('2026-07-01T07:00:00.000Z')
    expect(zonedTimeToUtc('2026-01-15', parseHm('09:00'), 'Europe/Berlin').toISOString())
      .toBe('2026-01-15T08:00:00.000Z')
  })
})

describe('utcToZonedMinutes', () => {
  it('is the inverse of zonedTimeToUtc', () => {
    const utc = zonedTimeToUtc('2026-09-01', 570, 'Asia/Tehran')
    expect(utcToZonedMinutes(utc, 'Asia/Tehran')).toEqual({
      dateISO: '2026-09-01',
      minutes: 570,
    })
  })
})
