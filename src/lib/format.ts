import {
  JALALI_MONTHS, WEEKDAY_NAMES_FA, addJalaliDays, sameDay, utcToJalaliDay, weekdayOf,
} from '@/modules/booking/lib/jalali'
import { formatHm, utcToZonedMinutes } from '@/modules/booking/time/clock'

/**
 * Latin digits in the UI, Persian accepted on input only. `toLocaleString('fa-IR')`
 * renders Perso-Arabic numerals with `٬` grouping — this is the neutral replacement:
 * `en-US` grouping, always Latin digits, regardless of the runtime's default locale.
 */
export function formatInt(n: number): string {
  return n.toLocaleString('en-US')
}

/*
 * The panel's dates, as the clinic says them (Iliya's pick on the comps, 2026-10-03), never
 * '1405/07/11': Jalali, in the clinic's zone, Latin digits. Persian words around the digits, so
 * they are printed as plain text in the RTL flow, never inside a dir="ltr".
 */

/** 'شنبه 11 مهر'. `weekdayOf` counts from Sunday; the names start on Saturday. */
export function formatDay(at: Date, tz: string): string {
  const d = utcToJalaliDay(at, tz)
  return `${WEEKDAY_NAMES_FA[(weekdayOf(d) + 1) % 7]} ${d.jd} ${JALALI_MONTHS[d.jm - 1]}`
}

/** '13:58', 24-hour. */
export function formatTime(at: Date, tz: string): string {
  return formatHm(utcToZonedMinutes(at, tz).minutes)
}

/** 'شنبه 11 مهر · 13:58': a row in «خطاها». */
export function formatAt(at: Date, tz: string): string {
  return `${formatDay(at, tz)} · ${formatTime(at, tz)}`
}

/** «آخرین ورود»: '11 مهر 13:58', narrow enough for the table at 320px; the year only once it is not this year's. */
export function formatLastLogin(at: Date, tz: string, now: Date): string {
  const d = utcToJalaliDay(at, tz)
  const year = d.jy === utcToJalaliDay(now, tz).jy ? '' : ` ${d.jy}`
  return `${d.jd} ${JALALI_MONTHS[d.jm - 1]}${year} ${formatTime(at, tz)}`
}

/**
 * A session's «تا», printed beside its «از» under the day it started: the time alone on the same
 * day, 'فردا 01:58' on the next (a 12-hour session that nobody closed crosses midnight whenever it
 * started after noon), the whole date otherwise.
 */
export function formatUntil(from: Date, to: Date, tz: string): string {
  const start = utcToJalaliDay(from, tz)
  const end = utcToJalaliDay(to, tz)
  if (sameDay(start, end)) return formatTime(to, tz)
  if (sameDay(addJalaliDays(start, 1), end)) return `فردا ${formatTime(to, tz)}`
  return formatAt(to, tz)
}

/** '+989120000001' → '+98 912 000 0001'; anything else as stored. */
export function formatStaffPhone(e164: string): string {
  const m = /^\+98(\d{3})(\d{3})(\d{4})$/.exec(e164)
  return m ? `+98 ${m[1]} ${m[2]} ${m[3]}` : e164
}
