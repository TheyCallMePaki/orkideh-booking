import { toLatinDigits } from '@/modules/booking/lib/digits'
import { FormError } from '@/lib/admin-forms'
import { parseHm } from '@/modules/booking/time/clock'
import type { ShiftInput } from '@/modules/booking/repo/hours'
import { WEEK_ORDER, WEEKDAY_LABELS } from './week'

/**
 * Plain module, not `'use server'`: `saveWeek` in `actions.ts` needs to stay
 * async-only (a `'use server'` file may export nothing else). `WEEK_ORDER` /
 * `WEEKDAY_LABELS` live in `week.ts` so the client `WeekEditor.tsx` can read
 * them without importing this parser; they are re-exported here for the test
 * and any other server-side caller.
 */
export { WEEK_ORDER, WEEKDAY_LABELS }

/** The same shape `parseHm` in `time/clock.ts` accepts: `HH:MM`, 24-hour. */
const HM = /^([01]\d|2[0-3]):([0-5]\d)$/

/**
 * Normalises a clock time the منشی typed before it is validated: Persian or
 * Arabic-Indic digits, and a single-digit hour (`9:00` → `09:00`). This project's
 * standing rule is no native browser time picker on a Persian screen, so the
 * field is a plain text input and nothing upstream already did this for us.
 */
function normalizeHm(raw: string): string {
  const latin = toLatinDigits(raw).trim()
  const m = /^(\d{1,2}):(\d{2})$/.exec(latin)
  if (!m) return latin // not a fixable shape — refused below
  return `${m[1].padStart(2, '0')}:${m[2]}`
}

/**
 * A `FormError`, not `parseHm`'s own throw: that one is a plain `Error` whose
 * message interpolates the typed value, and a plain `Error` is exactly what
 * `asActionState` refuses to show. This message names the day and is fixed.
 */
function requireHm(value: string, weekday: number): string {
  if (!HM.test(value)) {
    throw new FormError(`زمان نامعتبر است — ساعت‌های ${WEEKDAY_LABELS[weekday]} باید مثل 09:00 باشه`)
  }
  return value
}

/**
 * The form posts the WHOLE week every time, so an unticked day simply has no
 * `enabled` entry and its shifts are dropped. That is what makes "replace the
 * template" the only write path, and it is why closing one date must go through
 * time off instead.
 *
 * Every refusal is a `FormError` so the action can return it to the editor.
 * Ordering (end after start) and overlap are still the repo's to refuse.
 */
export function parseWeekForm(fd: FormData): ShiftInput[] {
  const enabled = new Set(fd.getAll('enabled').map((v) => Number(toLatinDigits(String(v)))))
  const rows: ShiftInput[] = []
  for (const weekday of WEEK_ORDER) {
    if (!enabled.has(weekday)) continue
    const starts = fd.getAll(`start-${weekday}`).map(String)
    const ends = fd.getAll(`end-${weekday}`).map(String)
    for (let i = 0; i < starts.length; i++) {
      const start = normalizeHm(starts[i] ?? '')
      const end = normalizeHm(ends[i] ?? '')
      if (!start && !end) continue
      const validStart = requireHm(start, weekday)
      const validEnd = requireHm(end, weekday)
      // Caught here, before the repo's overlap check and the database's own
      // CHECK constraint, so the منشی sees this exact message rather than
      // the repo's shared 23514 fallback.
      if (parseHm(validEnd) <= parseHm(validStart)) {
        throw new FormError('پایان شیفت باید بعد از شروع آن باشد')
      }
      rows.push({ weekday, start: validStart, end: validEnd })
    }
  }
  return rows
}
