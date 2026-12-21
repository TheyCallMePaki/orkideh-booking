import { describe, it, expect } from 'vitest'
import { computeSlots, overlaps, ceilTo, type SlotQuery } from '../slots'

const H = (h: number, m = 0) => h * 60 + m

/** A 09:00–12:00 shift, 30-minute service, 15-minute grid, nothing blocked, any time today. */
function base(over: Partial<SlotQuery> = {}): SlotQuery {
  return {
    shifts: [{ from: H(9), to: H(12) }],
    breaks: [],
    blocked: [],
    durationMinutes: 30,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    stepMinutes: 15,
    notBefore: 0,
    ...over,
  }
}

describe('overlaps', () => {
  it('is half-open on both ends', () => {
    expect(overlaps({ from: 0, to: 10 }, { from: 10, to: 20 })).toBe(false)
    expect(overlaps({ from: 0, to: 10 }, { from: 9, to: 20 })).toBe(true)
    expect(overlaps({ from: 5, to: 6 }, { from: 0, to: 10 })).toBe(true)
  })
})

describe('ceilTo', () => {
  it('rounds up to the grid and leaves a grid value alone', () => {
    expect(ceilTo(550, 15)).toBe(555)
    expect(ceilTo(555, 15)).toBe(555)
    expect(ceilTo(0, 15)).toBe(0)
  })
})

describe('computeSlots', () => {
  it('offers every grid start whose appointment fits inside the shift', () => {
    // 09:00 … 11:30 — the 11:45 start would end at 12:15, outside the shift.
    expect(computeSlots(base())).toEqual([540, 555, 570, 585, 600, 615, 630, 645, 660, 675, 690])
  })

  it('returns nothing for a service longer than the shift', () => {
    expect(computeSlots(base({ durationMinutes: 200 }))).toEqual([])
  })

  it('returns nothing with no shifts', () => {
    expect(computeSlots(base({ shifts: [] }))).toEqual([])
  })

  it('removes starts whose appointment would touch a break', () => {
    // Lunch 10:00–10:30. 09:45 ends 10:15 (touches), 10:00 and 10:15 overlap, 10:30 is fine.
    const slots = computeSlots(base({ breaks: [{ from: H(10), to: H(10, 30) }] }))
    expect(slots).not.toContain(H(9, 45))
    expect(slots).not.toContain(H(10))
    expect(slots).not.toContain(H(10, 15))
    expect(slots).toContain(H(9, 30))
    expect(slots).toContain(H(10, 30))
  })

  it('removes starts whose appointment would overlap an existing booking', () => {
    const slots = computeSlots(base({ blocked: [{ from: H(11), to: H(11, 30) }] }))
    expect(slots).not.toContain(H(10, 45))
    expect(slots).not.toContain(H(11))
    expect(slots).not.toContain(H(11, 15))
    expect(slots).toContain(H(10, 30))
    expect(slots).toContain(H(11, 30))
  })

  it('lets an appointment start exactly when a blocked span ends', () => {
    const slots = computeSlots(base({ blocked: [{ from: H(9), to: H(10) }] }))
    expect(slots[0]).toBe(H(10))
  })

  it('keeps the grid on the clock, not on the shift start, when a buffer-before pushes the first slot', () => {
    // Shift opens 09:00, 10 minutes of prep: earliest start 09:10, snapped up to 09:15.
    const slots = computeSlots(base({ bufferBeforeMinutes: 10 }))
    expect(slots[0]).toBe(H(9, 15))
  })

  it('counts the buffer-after against the shift end', () => {
    // 30 + 10 must fit before 12:00: last start 11:20, snapped to the grid = 11:15.
    const slots = computeSlots(base({ bufferAfterMinutes: 10 }))
    expect(slots[slots.length - 1]).toBe(H(11, 15))
  })

  it('applies buffers when testing overlap with blocked spans', () => {
    // Booking 10:00–10:30. With 15 minutes of buffer-after, a 09:30 start blocks
    // until 10:15 and collides; 09:15 blocks until 10:00 and is fine.
    const slots = computeSlots(base({ bufferAfterMinutes: 15, blocked: [{ from: H(10), to: H(10, 30) }] }))
    expect(slots).toContain(H(9, 15))
    expect(slots).not.toContain(H(9, 30))
  })

  it('drops everything before notBefore (today, minimum notice)', () => {
    const slots = computeSlots(base({ notBefore: H(10, 5) }))
    expect(slots[0]).toBe(H(10, 15))
  })

  it('handles a split shift as two independent runs', () => {
    const slots = computeSlots(base({
      shifts: [{ from: H(9), to: H(10) }, { from: H(16), to: H(17) }],
    }))
    expect(slots).toEqual([540, 555, 570, 960, 975, 990])
  })

  it('never returns the same start twice when shifts overlap by mistake', () => {
    const slots = computeSlots(base({ shifts: [{ from: H(9), to: H(10) }, { from: H(9), to: H(10) }] }))
    expect(slots).toEqual([540, 555, 570])
  })

  it('uses the step for a service whose duration is not a multiple of it', () => {
    // 90 minutes on a 20-minute grid inside 09:00–12:00: 09:00, 09:20, 09:40, 10:00, 10:20 (ends 11:50), not 10:40.
    const slots = computeSlots(base({ durationMinutes: 90, stepMinutes: 20 }))
    expect(slots).toEqual([540, 560, 580, 600, 620])
  })

  it('refuses a non-positive step or duration rather than looping forever', () => {
    expect(() => computeSlots(base({ stepMinutes: 0 }))).toThrow()
    expect(() => computeSlots(base({ durationMinutes: 0 }))).toThrow()
  })
})
