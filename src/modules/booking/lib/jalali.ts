// Named imports, not a default: jalaali-js is CommonJS and the interop default
// is undefined under Vitest's ESM loader.
import { isValidJalaaliDate, jalaaliMonthLength, toGregorian, toJalaali } from 'jalaali-js'
import { toLatinDigits } from './digits'
import { zonedTimeToUtc, utcToZonedMinutes } from '../time/clock'

/**
 * The one place a Jalali calendar day meets a UTC instant, for any Persian
 * business — not just this clinic. A day is a `{ jy, jm, jd }` triple; it only
 * becomes an instant here, for a given business timezone, the same way `clock.ts`
 * only turns an `HH:MM` into an instant for a given zone and date.
 *
 * Unlike RelStatus.ir's `src/lib/jalali.ts`, there is no Tehran-hardcoded offset
 * anywhere in this file. That file's `TEHRAN_OFFSET_MINUTES` shortcut is exactly
 * the mistake `clock.ts` already warns about: an offset is correct until the
 * government changes it. Every conversion here goes through `zonedTimeToUtc` /
 * `utcToZonedMinutes`, which resolve the real offset via `Intl.DateTimeFormat`
 * for whatever `tz` the caller passes.
 */

export type JalaliDay = { jy: number; jm: number; jd: number }

/** Farvardin first. */
export const JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
]

/** Saturday first — the Iranian week, not the European one. */
export const WEEKDAYS_FA = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

/** The same seven, Saturday first, in full — the week strip's labels and the bar's weekday. */
export const WEEKDAY_NAMES_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه']

/**
 * Parses whatever the منشی typed into a Jalali date field: Persian or Latin
 * digits, `/` or `-` as the separator, a single-digit month or day. Returns
 * `null` on anything malformed or calendrically invalid (month 13, Esfand 30 in
 * a non-leap year) rather than throwing — the caller decides the Persian error.
 */
export function parseJalaliInput(raw: string): JalaliDay | null {
  const normalized = toLatinDigits(raw).trim()
  const m = /^(\d{1,4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(normalized)
  if (!m) return null
  const jy = Number(m[1])
  const jm = Number(m[2])
  const jd = Number(m[3])
  if (!isValidJalaaliDate(jy, jm, jd)) return null
  return { jy, jm, jd }
}

/** `YYYY-MM-DD` of the Gregorian date this Jalali day is. What `zonedTimeToUtc` wants. */
export function jalaliToISO(day: JalaliDay): string {
  const { gy, gm, gd } = toGregorian(day.jy, day.jm, day.jd)
  return `${String(gy).padStart(4, '0')}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`
}

/** Midnight of a Jalali day, in the business zone, as the UTC instant to store. */
export function jalaliDayToUtc(day: JalaliDay, tz: string): Date {
  return zonedTimeToUtc(jalaliToISO(day), 0, tz)
}

/** The inverse: an instant → the Jalali day it falls on, seen in the business zone. */
export function utcToJalaliDay(at: Date, tz: string): JalaliDay {
  const { dateISO } = utcToZonedMinutes(at, tz)
  const [gy, gm, gd] = dateISO.split('-').map(Number)
  return toJalaali(gy, gm, gd)
}

/** `{ jy: 1405, jm: 6, jd: 19 }` → `'1405/06/19'`, zero-padded, Latin digits. */
export function formatJalali(day: JalaliDay): string {
  return `${day.jy}/${String(day.jm).padStart(2, '0')}/${String(day.jd).padStart(2, '0')}`
}

/**
 * Day arithmetic goes through the Gregorian calendar because that is where
 * `Date.UTC` does the carrying for free. No zone is involved: this is a
 * calendar day plus a count, not an instant plus a duration.
 */
export function addJalaliDays(day: JalaliDay, n: number): JalaliDay {
  const { gy, gm, gd } = toGregorian(day.jy, day.jm, day.jd)
  const d = new Date(Date.UTC(gy, gm - 1, gd + n))
  return toJalaali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** 0 = Sunday … 6 = Saturday, the same numbering `working_hours.weekday` stores. */
export function weekdayOf(day: JalaliDay): number {
  const { gy, gm, gd } = toGregorian(day.jy, day.jm, day.jd)
  return new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay()
}

export function monthLength(jy: number, jm: number): number {
  return jalaaliMonthLength(jy, jm)
}

export function sameDay(a: JalaliDay, b: JalaliDay): boolean {
  return a.jy === b.jy && a.jm === b.jm && a.jd === b.jd
}
