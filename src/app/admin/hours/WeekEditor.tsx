'use client'

import { useState, useTransition } from 'react'
import { WEEK_ORDER, WEEKDAY_LABELS } from './week'
import { saveWeek } from './actions'

/**
 * Client component: enabling a day and adding/removing split shifts needs
 * local state that a plain `<form action={saveWeek}>` (the pattern the
 * services/staff screens use) cannot give without a page round trip per click.
 *
 * Imports nothing from a server or DB module except `saveWeek` itself — the
 * one action it calls — and `WEEK_ORDER` / `WEEKDAY_LABELS` from the
 * import-free `week.ts`. The action RETURNS `{ ok } | { error }` and both are
 * shown inline; nothing is caught, because a thrown server-action error
 * arrives as a digest only in a production build (see `AdminForm`).
 */

type Shift = { start: string; end: string }
type DayState = { enabled: boolean; shifts: Shift[] }

const DEFAULT_SHIFT: Shift = { start: '09:00', end: '17:00' }

function initialDays(initialShifts: { weekday: number; start: string; end: string }[]) {
  const days: Record<number, DayState> = {}
  for (const w of WEEK_ORDER) days[w] = { enabled: false, shifts: [] }
  for (const s of initialShifts) {
    days[s.weekday].enabled = true
    days[s.weekday].shifts.push({ start: s.start, end: s.end })
  }
  return days
}

export function WeekEditor({
  staffId,
  initialShifts,
}: {
  staffId: string
  initialShifts: { weekday: number; start: string; end: string }[]
}) {
  const [days, setDays] = useState<Record<number, DayState>>(() => initialDays(initialShifts))
  const [isPending, startTransition] = useTransition()
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function toggleDay(w: number) {
    setSaved(false)
    setDays((prev) => {
      const enabled = !prev[w].enabled
      const shifts = enabled && prev[w].shifts.length === 0 ? [{ ...DEFAULT_SHIFT }] : prev[w].shifts
      return { ...prev, [w]: { enabled, shifts } }
    })
  }

  function addShift(w: number) {
    setSaved(false)
    setDays((prev) => ({
      ...prev,
      [w]: { ...prev[w], shifts: [...prev[w].shifts, { ...DEFAULT_SHIFT }] },
    }))
  }

  function removeShift(w: number, i: number) {
    setSaved(false)
    setDays((prev) => ({
      ...prev,
      [w]: { ...prev[w], shifts: prev[w].shifts.filter((_, idx) => idx !== i) },
    }))
  }

  function updateShift(w: number, i: number, field: 'start' | 'end', value: string) {
    setSaved(false)
    setDays((prev) => ({
      ...prev,
      [w]: {
        ...prev[w],
        shifts: prev[w].shifts.map((s, idx) => (idx === i ? { ...s, [field]: value } : s)),
      },
    }))
  }

  function submit() {
    startTransition(async () => {
      const fd = new FormData()
      fd.set('staffId', staffId)
      for (const w of WEEK_ORDER) {
        const day = days[w]
        if (!day.enabled) continue
        fd.append('enabled', String(w))
        for (const s of day.shifts) {
          fd.append(`start-${w}`, s.start)
          fd.append(`end-${w}`, s.end)
        }
      }
      const result = await saveWeek(fd)
      setError(result.error ?? null)
      setSaved(Boolean(result.ok))
    })
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 rounded-card border border-line bg-panel p-4">
      <h2 className="text-lg font-bold text-ink">ساعات هفتگی</h2>
      <p className="text-sm text-soft">
        این جدول یک الگوی هفتگی است. برای بستن یک روز مشخص از «مرخصی» پایین همین صفحه استفاده کن، نه از ویرایش هفته.
      </p>

      <div className="flex w-full min-w-0 flex-col">
        {WEEK_ORDER.map((w) => {
          const day = days[w]
          return (
            <div key={w} className="flex w-full min-w-0 flex-col gap-2 border-b border-line py-3 last:border-0">
              <label className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                <input
                  type="checkbox"
                  checked={day.enabled}
                  onChange={() => toggleDay(w)}
                  className="h-4 w-4 shrink-0 accent-[var(--accent)] outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                />
                {WEEKDAY_LABELS[w]}
              </label>

              {day.enabled && (
                <div className="flex w-full min-w-0 flex-col gap-2 ps-6">
                  {day.shifts.map((s, i) => (
                    <div key={i} className="flex min-w-0 flex-wrap items-center gap-2">
                      <input
                        type="text"
                        // "text", not "numeric": a numeric keyboard has no ":" key.
                        inputMode="text"
                        dir="ltr"
                        placeholder="09:00"
                        aria-label={`شروع شیفت ${WEEKDAY_LABELS[w]}`}
                        value={s.start}
                        onChange={(e) => updateShift(w, i, 'start', e.target.value)}
                        className="w-20 min-w-0 shrink-0 rounded-card border border-line bg-ground px-2 py-1 text-sm text-ink outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                      />
                      <span className="shrink-0 text-sm text-soft">تا</span>
                      <input
                        type="text"
                        inputMode="text"
                        dir="ltr"
                        placeholder="17:00"
                        aria-label={`پایان شیفت ${WEEKDAY_LABELS[w]}`}
                        value={s.end}
                        onChange={(e) => updateShift(w, i, 'end', e.target.value)}
                        className="w-20 min-w-0 shrink-0 rounded-card border border-line bg-ground px-2 py-1 text-sm text-ink outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                      />
                      {day.shifts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeShift(w, i)}
                          className="self-start text-sm text-danger outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => addShift(w)}
                    className="self-start text-sm text-accent outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    + شیفت دیگر
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={isPending}
          className="self-start rounded-card bg-accent px-5 py-2 font-medium text-on-accent outline-offset-2 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
        >
          {isPending ? 'در حال ذخیره…' : 'ذخیره'}
        </button>
        {saved && !isPending && <span className="text-sm text-soft">ذخیره شد</span>}
      </div>
      {error && !isPending && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}
