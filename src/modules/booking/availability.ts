import { getBusiness } from './repo/business'
import { serviceById } from './repo/services'
import { staffForService } from './repo/staff'
import { getBreaks, getWeeklyHours, listTimeOff } from './repo/hours'
import { listBlocking } from './repo/appointments'
import { computeSlots, type Span } from './time/slots'
import { utcToZonedMinutes } from './time/clock'
import {
  addJalaliDays, jalaliDayToUtc, jalaliToISO, utcToJalaliDay, weekdayOf, type JalaliDay,
} from './lib/jalali'
import type { Db } from './types'

export type DayAvailability = { day: JalaliDay; free: number }

type Query = { serviceId: string; staffId: string }

/**
 * Everything the engine needs for a run of days, loaded once. Hours and
 * breaks are weekly templates (one read covers every day); time off and
 * appointments are read for the whole `[from, to)` window and clamped per
 * day below. A month view is therefore four queries, not a hundred and twenty.
 */
type Context = {
  stepMinutes: number
  earliest: { dateISO: string; minutes: number }   // now + minimum notice, in the zone
  lastDayISO: string                                // horizon, inclusive
  service: { durationMinutes: number; bufferBeforeMinutes: number; bufferAfterMinutes: number }
  shiftsByWeekday: Map<number, Span[]>
  breaksByWeekday: Map<number, Span[]>
  /** Endpoints already resolved to their zoned date/minutes — once here, not per day. */
  blocked: { from: ZonedInstant; to: ZonedInstant }[]
}

type ZonedInstant = { dateISO: string; minutes: number }

async function loadContext(db: Db, q: Query, from: JalaliDay, days: number, now: Date): Promise<Context | null> {
  const business = await getBusiness(db)
  const s = business.settings
  const service = await serviceById(db, q.serviceId)
  if (!service) return null
  const performers = await staffForService(db, service.id)
  if (!performers.some((p) => p.id === q.staffId)) return null

  const tz = business.timezone
  const today = utcToJalaliDay(now, tz)
  const lastDayISO = jalaliToISO(addJalaliDays(today, s.maxHorizonDays))
  const earliest = utcToZonedMinutes(new Date(now.getTime() + s.minNoticeMinutes * 60_000), tz)

  const byWeekday = (rows: { weekday: number; startMinutes: number; endMinutes: number }[]) => {
    const m = new Map<number, Span[]>()
    for (const r of rows) {
      const list = m.get(r.weekday) ?? []
      list.push({ from: r.startMinutes, to: r.endMinutes })
      m.set(r.weekday, list)
    }
    return m
  }

  const windowFrom = jalaliDayToUtc(from, tz)
  const windowTo = jalaliDayToUtc(addJalaliDays(from, days), tz)
  const [hours, breaks, off, booked] = await Promise.all([
    getWeeklyHours(db, q.staffId),
    getBreaks(db, q.staffId),
    listTimeOff(db, q.staffId, { from: windowFrom, to: windowTo }),
    listBlocking(db, q.staffId, windowFrom, windowTo),
  ])

  return {
    stepMinutes: s.slotStepMinutes,
    earliest,
    lastDayISO,
    service,
    shiftsByWeekday: byWeekday(hours),
    breaksByWeekday: byWeekday(breaks),
    blocked: [
      ...off.map((r) => ({ from: utcToZonedMinutes(r.startsAt, tz), to: utcToZonedMinutes(r.endsAt, tz) })),
      ...booked.map((r) => ({ from: utcToZonedMinutes(r.blocksFrom, tz), to: utcToZonedMinutes(r.blocksUntil, tz) })),
    ],
  }
}

/**
 * A zoned instant's wall-clock minutes on `dateISO`, clamped: before that day
 * is 0, after it is 1440. Wall-clock through the zone, not elapsed-since-
 * midnight, so a shift stored as 09:00 and an appointment stored as an
 * instant agree even on a day the offset changes.
 *
 * Pure comparison — `p` is already resolved by `utcToZonedMinutes` in
 * `loadContext`, once per blocked instant, not once per day it is checked
 * against. Re-resolving it here for every day of a range was the hot path a
 * 60-day month grid felt.
 */
function minutesOn(p: ZonedInstant, dateISO: string): number {
  if (p.dateISO < dateISO) return 0
  if (p.dateISO > dateISO) return 1440
  return p.minutes
}

function slotsForDay(ctx: Context, day: JalaliDay): number[] {
  const dateISO = jalaliToISO(day)
  if (dateISO < ctx.earliest.dateISO || dateISO > ctx.lastDayISO) return []
  const notBefore = dateISO === ctx.earliest.dateISO ? ctx.earliest.minutes : 0
  const weekday = weekdayOf(day)

  const blocked: Span[] = []
  for (const b of ctx.blocked) {
    const from = minutesOn(b.from, dateISO)
    const to = minutesOn(b.to, dateISO)
    if (to > from) blocked.push({ from, to })
  }

  return computeSlots({
    shifts: ctx.shiftsByWeekday.get(weekday) ?? [],
    breaks: ctx.breaksByWeekday.get(weekday) ?? [],
    blocked,
    durationMinutes: ctx.service.durationMinutes,
    bufferBeforeMinutes: ctx.service.bufferBeforeMinutes,
    bufferAfterMinutes: ctx.service.bufferAfterMinutes,
    stepMinutes: ctx.stepMinutes,
    notBefore,
  })
}

/**
 * The start minutes a patient may pick on one day for one doctor and one
 * service. Empty for a past day, a day past the horizon, a doctor who does
 * not perform the service, or an archived service — the caller never learns
 * which, and the booking write (`book.ts`) re-runs exactly this before it
 * inserts, so a start that is not in this list is refused there too.
 */
export async function availableSlots(
  db: Db,
  q: Query & { day: JalaliDay },
  now: Date = new Date(),
): Promise<number[]> {
  const ctx = await loadContext(db, q, q.day, 1, now)
  return ctx ? slotsForDay(ctx, q.day) : []
}

/** Free-slot counts for `days` consecutive days from `from`. The month grid reads this. */
export async function availableDays(
  db: Db,
  q: Query & { from: JalaliDay; days: number },
  now: Date = new Date(),
): Promise<DayAvailability[]> {
  const ctx = await loadContext(db, q, q.from, q.days, now)
  const out: DayAvailability[] = []
  for (let i = 0; i < q.days; i++) {
    const day = addJalaliDays(q.from, i)
    out.push({ day, free: ctx ? slotsForDay(ctx, day).length : 0 })
  }
  return out
}
