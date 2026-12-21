import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { listStaff } from '@/modules/booking/repo/staff'
import { getWeeklyHours, listTimeOff } from '@/modules/booking/repo/hours'
import { getBusiness } from '@/modules/booking/repo/business'
import { formatHm } from '@/modules/booking/time/clock'
import { formatJalali, utcToJalaliDay } from '@/modules/booking/lib/jalali'
import { WeekEditor } from './WeekEditor'
import { pickStaff } from './pick-staff'
import { saveTimeOff, deleteTimeOff } from './actions'
import { AdminForm } from '../AdminForm'
import { ActionButton } from '../ActionButton'
import { Field } from '../fields'
import { TIME_OFF_REASON_MAX } from '../limits'

export const dynamic = 'force-dynamic'

export default async function HoursPage({
  searchParams,
}: {
  searchParams: Promise<{ staff?: string }>
}) {
  await requireAdmin()
  const db = getDb()
  const [people, business] = await Promise.all([listStaff(db), getBusiness(db)])
  // Resolved against the loaded list, never sent to Postgres raw — see pick-staff.ts.
  const staffId = pickStaff(people, (await searchParams).staff)?.id

  if (!staffId) {
    return (
      <section className="flex w-full min-w-0 flex-col gap-4">
        <h1 className="text-2xl font-bold text-ink">ساعات کاری</h1>
        <p className="text-sm text-soft">اول یک پرسنل در صفحه «پرسنل» اضافه کن.</p>
      </section>
    )
  }

  const tz = business.timezone
  const [hours, off] = await Promise.all([
    getWeeklyHours(db, staffId),
    listTimeOff(db, staffId),
  ])

  const shifts = hours.map((h) => ({
    weekday: h.weekday,
    start: formatHm(h.startMinutes),
    end: formatHm(h.endMinutes),
  }))

  return (
    <section className="flex w-full min-w-0 flex-col gap-8">
      <div>
        <h1 className="text-2xl font-bold text-ink">ساعات کاری</h1>
        <p className="mt-1 text-sm text-soft">
          ساعات هفتگی و مرخصی هر پرسنل را اینجا تنظیم کن.
        </p>
      </div>

      {people.length > 1 && (
        <nav className="flex w-full min-w-0 flex-wrap gap-3 text-sm">
          {people.map((p) => (
            <a
              key={p.id}
              href={`/admin/hours?staff=${p.id}`}
              className={`rounded-card px-2 py-1 outline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                p.id === staffId ? 'font-medium text-accent' : 'text-soft'
              }`}
            >
              {p.name}
            </a>
          ))}
        </nav>
      )}

      <WeekEditor key={staffId} staffId={staffId} initialShifts={shifts} />

      <div className="flex w-full min-w-0 flex-col gap-3 rounded-card border border-line bg-panel p-4">
        <h2 className="text-lg font-bold text-ink">مرخصی</h2>

        <ul className="flex w-full min-w-0 flex-col gap-2 text-sm">
          {off.length === 0 && <li className="text-soft">مرخصی‌ای ثبت نشده.</li>}
          {off.map((t) => {
            const start = utcToJalaliDay(t.startsAt, tz)
            // endsAt is midnight AFTER the last day off; step back 1ms to land
            // inside the actual last day for display.
            const lastDay = utcToJalaliDay(new Date(t.endsAt.getTime() - 1), tz)
            const sameDay = start.jy === lastDay.jy && start.jm === lastDay.jm && start.jd === lastDay.jd
            return (
              <li
                key={t.id}
                className="flex min-w-0 flex-wrap items-start justify-between gap-2 border-t border-line pt-2 first:border-0 first:pt-0"
              >
                <span className="min-w-0 text-ink">
                  {formatJalali(start)}
                  {!sameDay && <> تا {formatJalali(lastDay)}</>}
                  {t.reason && <span className="text-soft"> — {t.reason}</span>}
                </span>
                <ActionButton action={deleteTimeOff} id={t.id} label="حذف" pendingLabel="در حال حذف…" />
              </li>
            )
          })}
        </ul>

        {/* `key` resets the form's state when the منشی switches staff. */}
        <AdminForm
          key={staffId}
          action={saveTimeOff}
          submitLabel="افزودن"
          className="flex w-full min-w-0 flex-col gap-3"
        >
          <input type="hidden" name="staffId" value={staffId} />
          <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
            {/* inputMode="text", not "numeric": a numeric keyboard has no "/" key. */}
            <Field label="از" name="startsAt" placeholder="1405/06/19" dir="ltr" inputMode="text" required />
            <Field label="تا" name="endsAt" placeholder="1405/06/19" dir="ltr" inputMode="text" required />
            <Field label="دلیل (اختیاری)" name="reason" maxLength={TIME_OFF_REASON_MAX} />
          </div>
        </AdminForm>
      </div>
    </section>
  )
}
