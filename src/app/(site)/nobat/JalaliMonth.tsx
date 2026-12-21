'use client'

import { useState } from 'react'
import {
  JALALI_MONTHS, WEEKDAYS_FA, WEEKDAY_NAMES_FA, sameDay, type JalaliDay,
} from '@/modules/booking/lib/jalali'
import type { DayAvailability } from '@/modules/booking/availability'
import { ChevronNext, ChevronPrev } from './icons'
import { openColumns, openingRow, weekRows } from './week'

const NAV =
  'flex h-11 w-11 items-center justify-center rounded-card text-accent outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:text-line-strong/50'

const TOGGLE =
  'inline-flex min-h-11 items-center self-center text-[13px] text-accent underline decoration-link-line underline-offset-[5px] outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent'

type Pos = { jy: number; jm: number; row: number | 'last' }

/**
 * Step ۲'s calendar in the «درشت‌نویس» look (docs/booking-directions.html, phone 2): one week of big
 * numerals by default — the weekday small, the numeral at 34px, the chosen day bold accent with a
 * bar under it — and «نمایش کل ماه» for the whole month. The week strip leaves out a weekday with
 * nothing free all month (the clinic's closed day, see `openColumns`); the month keeps all seven.
 * A day is a button, disabled rather than hidden when nothing is free, so the week keeps its shape.
 * Latin digits; no native date control anywhere — the browser would draw its own English inside it.
 *
 * The week buttons walk the month's rows and step into the next or previous month at the edges,
 * through `onNext`/`onPrev`, which load that month's availability. Going back opens the previous
 * month on its last week; going forward opens the next on its first free week.
 */
export function JalaliMonth({
  jy, jm, days, selected, canPrev, canNext, onPrev, onNext, onSelect,
}: {
  jy: number
  jm: number
  days: DayAvailability[]
  selected: JalaliDay | null
  canPrev: boolean
  canNext: boolean
  onPrev: () => void
  onNext: () => void
  onSelect: (day: JalaliDay) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [at, setAt] = useState<Pos | null>(null)

  const freeOn = (jd: number) => days.find((d) => sameDay(d.day, { jy, jm, jd }))?.free ?? 0
  const rows = weekRows(jy, jm)
  const last = rows.length - 1
  const selectedJd = selected && selected.jy === jy && selected.jm === jm ? selected.jd : null
  const row = at && at.jy === jy && at.jm === jm
    ? (at.row === 'last' ? last : Math.min(at.row, last))
    : openingRow(rows, selectedJd, freeOn)
  const monthName = JALALI_MONTHS[jm - 1]

  function prevWeek() {
    if (row > 0) { setAt({ jy, jm, row: row - 1 }); return }
    setAt(jm === 1 ? { jy: jy - 1, jm: 12, row: 'last' } : { jy, jm: jm - 1, row: 'last' })
    onPrev()
  }
  function nextWeek() {
    if (row < last) { setAt({ jy, jm, row: row + 1 }); return }
    setAt(null)
    onNext()
  }
  function showWeek() {
    setExpanded(false)
    setAt(null)
  }

  function weekDay(jd: number, label: string, initial: string) {
    const free = freeOn(jd)
    const pressed = selectedJd === jd
    const tone = pressed ? 'font-bold text-accent' : free === 0 ? 'font-normal text-line-strong/60' : 'font-normal text-muted'
    return (
      <button
        type="button"
        disabled={free === 0}
        aria-pressed={pressed}
        aria-label={`${jd} ${monthName}`}
        onClick={() => onSelect({ jy, jm, jd })}
        className="relative flex w-full flex-col items-center gap-0.5 pt-2 pb-3 outline-offset-[-2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed"
      >
        <small className={`text-xs ${pressed ? 'font-bold text-accent' : free === 0 ? 'text-line-strong' : 'text-soft'}`}>{label === initial ? label : (
          // Under 360px the full names of a six-day week touch, so each day keeps only its initial.
          <><span className="max-[359px]:hidden">{label}</span><span className="hidden max-[359px]:inline">{initial}</span></>
        )}</small>
        <b dir="ltr" className={`text-[34px] leading-[1.1] ${tone}`}>{jd}</b>
        {pressed && <span aria-hidden="true" className="absolute inset-x-2.5 -bottom-px h-1 rounded-t bg-accent" />}
      </button>
    )
  }

  function monthDay(jd: number) {
    const free = freeOn(jd)
    return (
      <button
        type="button"
        disabled={free === 0}
        aria-pressed={selectedJd === jd}
        aria-label={`${jd} ${monthName}`}
        onClick={() => onSelect({ jy, jm, jd })}
        dir="ltr"
        className="grid h-11 w-11 place-items-center rounded-full text-[17px] font-medium text-ink outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-line-strong/60 aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-on-accent"
      >
        {jd}
      </button>
    )
  }

  const cols = openColumns(jy, jm, freeOn)
  const names = cols.length <= 6 ? WEEKDAY_NAMES_FA : WEEKDAYS_FA

  return (
    <div className="flex w-full min-w-0 flex-col">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-ink">
          {monthName} <span dir="ltr">{jy}</span>
        </h2>
        <div className="flex">
          {expanded ? (
            <>
              <button type="button" onClick={onPrev} disabled={!canPrev} aria-label="ماه قبل" className={NAV}><ChevronPrev /></button>
              <button type="button" onClick={onNext} disabled={!canNext} aria-label="ماه بعد" className={NAV}><ChevronNext /></button>
            </>
          ) : (
            <>
              <button type="button" onClick={prevWeek} disabled={row === 0 && !canPrev} aria-label="هفته‌ی قبل" className={NAV}><ChevronPrev /></button>
              <button type="button" onClick={nextWeek} disabled={row === last && !canNext} aria-label="هفته‌ی بعد" className={NAV}><ChevronNext /></button>
            </>
          )}
        </div>
      </div>

      {expanded ? (
        <div role="grid" aria-label={`${monthName} ${jy}`} className="mt-1.5 w-full min-w-0">
          <div role="row" className="grid grid-cols-7">
            {WEEKDAYS_FA.map((w) => (
              <div key={w} role="columnheader" className="py-1 text-center text-[13px] text-soft">{w}</div>
            ))}
          </div>
          {rows.map((r, i) => (
            <div key={i} role="row" className="grid grid-cols-7">
              {r.map((jd, c) => (
                <div key={c} role="gridcell" className="flex h-12 items-center justify-center">
                  {jd === null ? null : monthDay(jd)}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div role="grid" aria-label={`${monthName} ${jy}`} className="mt-1.5 w-full min-w-0 border-b border-line">
          <div role="row" className="grid" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
            {cols.map((c) => {
              const jd = rows[row][c]
              return (
                <div key={c} role="gridcell" className="min-w-0">
                  {jd === null ? null : weekDay(jd, names[c], WEEKDAYS_FA[c])}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <button type="button" onClick={expanded ? showWeek : () => setExpanded(true)} className={TOGGLE}>
        {expanded ? 'نمایش یک هفته' : 'نمایش کل ماه'}
      </button>
    </div>
  )
}
