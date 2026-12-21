/**
 * The slot engine. Pure: minutes in, minutes out, no clock, no database.
 *
 *   slots = working_hours − breaks − time_off − booked − buffers
 *
 * Everything is minutes since local midnight on one day, in the business's
 * zone. `availability.ts` is the only caller; it does the loading and the
 * one conversion to instants. Keeping this file free of dates is what makes
 * every case above a one-line test.
 */

/** Half-open: `from` is inside, `to` is not. */
export type Span = { from: number; to: number }

export type SlotQuery = {
  /** The doctor's shifts on this weekday. */
  shifts: Span[]
  /** Recurring breaks on this weekday. */
  breaks: Span[]
  /** Time off and existing appointments, already clamped to this day. */
  blocked: Span[]
  durationMinutes: number
  bufferBeforeMinutes: number
  bufferAfterMinutes: number
  /** The grid. 15 means starts at :00, :15, :30, :45. */
  stepMinutes: number
  /** Earliest permitted start today (now + minimum notice). 0 for any other day. */
  notBefore: number
}

export function overlaps(a: Span, b: Span): boolean {
  return a.from < b.to && b.from < a.to
}

/** The first grid value at or after `minutes`. */
export function ceilTo(minutes: number, step: number): number {
  return Math.ceil(minutes / step) * step
}

export function computeSlots(q: SlotQuery): number[] {
  if (!(q.stepMinutes > 0)) throw new Error('slot step must be positive')
  if (!(q.durationMinutes > 0)) throw new Error('duration must be positive')

  const taken = [...q.breaks, ...q.blocked]
  const out = new Set<number>()

  for (const shift of q.shifts) {
    // The grid is anchored on the clock (09:00, 09:15 …), not on the shift
    // start — a shift opening at 09:00 with ten minutes of prep offers 09:15,
    // not 09:10. The appointment AND its buffers must sit inside the shift.
    const first = ceilTo(shift.from + q.bufferBeforeMinutes, q.stepMinutes)
    for (
      let start = first;
      start + q.durationMinutes + q.bufferAfterMinutes <= shift.to;
      start += q.stepMinutes
    ) {
      if (start < q.notBefore) continue
      const block: Span = {
        from: start - q.bufferBeforeMinutes,
        to: start + q.durationMinutes + q.bufferAfterMinutes,
      }
      if (taken.some((t) => overlaps(block, t))) continue
      out.add(start)
    }
  }

  return [...out].sort((a, b) => a - b)
}
