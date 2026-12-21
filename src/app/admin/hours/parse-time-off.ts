import { toGregorian, toJalaali } from 'jalaali-js'
import { FormError, requireUuid } from '@/lib/admin-forms'
import { parseJalaliInput, jalaliDayToUtc, type JalaliDay } from '@/modules/booking/lib/jalali'
import { TIME_OFF_REASON_MAX } from '../limits'

/**
 * The calendar-day successor of a Jalali day, not an instant shifted by 24h.
 *
 * Adding a day in the Gregorian y/m/d domain and then re-zoning the result
 * through `jalaliDayToUtc` (which goes back through `zonedTimeToUtc`'s
 * `Intl.DateTimeFormat` lookup) keeps this correct even if Iran's DST policy
 * changes again. A flat `+ 24 * 60 * 60 * 1000` on the instant would assume it
 * never does — exactly the assumption `clock.ts` warns against, even though
 * Tehran's own current offset makes the two computations agree today.
 */
function nextJalaliDay(day: JalaliDay): JalaliDay {
  const { gy, gm, gd } = toGregorian(day.jy, day.jm, day.jd)
  const next = new Date(Date.UTC(gy, gm - 1, gd + 1))
  return toJalaali(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())
}

/**
 * Pure, exported, and tested on its own — same reasoning as
 * `services/parse-service.ts` and `staff/parse-staff.ts`. Every refusal is a
 * `FormError` so the action can return it to the form.
 *
 * Time off is a date range in the business zone, inclusive of the end date: a
 * single-day مرخصی has `startsAt` and `endsAt` 24 hours apart (midnight to the
 * following midnight), never a same-instant range that a half-open comparison
 * would treat as zero-length.
 */
export function parseTimeOffForm(
  fd: FormData,
  tz: string,
): { staffId: string; startsAt: Date; endsAt: Date; reason?: string } {
  const staffId = requireUuid(fd.get('staffId'), 'پرسنل پیدا نشد')

  const start = parseJalaliInput(String(fd.get('startsAt') ?? ''))
  const end = parseJalaliInput(String(fd.get('endsAt') ?? ''))
  if (!start || !end) throw new FormError('تاریخ نامعتبر است')

  const startsAt = jalaliDayToUtc(start, tz)
  const endDayStart = jalaliDayToUtc(end, tz)
  if (endDayStart < startsAt) throw new FormError('پایان باید بعد از شروع باشد')
  const endsAt = jalaliDayToUtc(nextJalaliDay(end), tz)

  const reasonRaw = String(fd.get('reason') ?? '').trim()
  if (reasonRaw.length > TIME_OFF_REASON_MAX) throw new FormError('متن طولانی‌تر از حد مجاز است')

  return { staffId, startsAt, endsAt, reason: reasonRaw || undefined }
}
