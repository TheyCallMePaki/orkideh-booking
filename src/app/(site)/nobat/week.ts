import { monthLength, weekdayOf } from '@/modules/booking/lib/jalali'

/** Saturday-first column of a day: 0 = شنبه … 6 = جمعه. The stored weekday is 0 = Sunday. */
export function columnOf(jy: number, jm: number, jd: number): number {
  return (weekdayOf({ jy, jm, jd }) + 1) % 7
}

/** The month as week rows, Saturday first; `null` before the 1st and after the last day. */
export function weekRows(jy: number, jm: number): (number | null)[][] {
  const cells: (number | null)[] = Array.from({ length: columnOf(jy, jm, 1) }, () => null)
  for (let jd = 1; jd <= monthLength(jy, jm); jd++) cells.push(jd)
  while (cells.length % 7 !== 0) cells.push(null)
  const rows: (number | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7))
  return rows
}

/** The week to open on: the chosen day's, else the first with anything free, else the first. */
export function openingRow(
  rows: (number | null)[][],
  selectedJd: number | null,
  freeOn: (jd: number) => number,
): number {
  const rowWhere = (hit: (jd: number) => boolean) => rows.findIndex((r) => r.some((jd) => jd !== null && hit(jd)))
  const chosen = selectedJd === null ? -1 : rowWhere((jd) => jd === selectedJd)
  if (chosen >= 0) return chosen
  const free = rowWhere((jd) => freeOn(jd) > 0)
  return free >= 0 ? free : 0
}

const ALL = [0, 1, 2, 3, 4, 5, 6]

/**
 * The weekday columns the week strip draws. A weekday with nothing free all month is the clinic's
 * closed day and is dropped — the approved comp shows شنبه to پنج‌شنبه — but only when at least five
 * weekdays have something: a thin month keeps all seven, so the strip never shrinks to a stub.
 */
export function openColumns(jy: number, jm: number, freeOn: (jd: number) => number): number[] {
  const open = new Set<number>()
  for (let jd = 1; jd <= monthLength(jy, jm); jd++) if (freeOn(jd) > 0) open.add(columnOf(jy, jm, jd))
  return open.size >= 5 ? ALL.filter((c) => open.has(c)) : ALL
}
