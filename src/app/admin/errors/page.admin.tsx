import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { formatAt, formatInt } from '@/lib/format'
import { getBusiness } from '@/modules/booking/repo/business'
import { listErrors } from '@/modules/booking/repo/error-log'

export const dynamic = 'force-dynamic'

const DAY = 86_400_000
const SOURCE_LABEL: Record<string, string> = {
  'otp:booking': 'کد نوبت‌دهی',
  'otp:admin_login': 'کد ورود به پنل',
  admin_login: 'ورود به پنل',
  'actions/site': 'فرم‌های سایت',
  'actions/login': 'فرم ورود به پنل',
  'actions/panel': 'فرم‌های پنل',
}
const HANDLED_LABEL: Record<string, string> = {
  sms_failed: 'پیامک ارسال نشد',
  daily_ceiling: 'سقف روزانه‌ی ارسال کد پر شد',
  login_locked: 'یک شماره به‌دلیل کدهای نادرست 15 دقیقه قفل شد',
  auth_secret_missing: 'کلید امنیتی سرور تنظیم نشده است',
}

/**
 * docs/admin-comps.html e1: the count is the row's strongest number, with «بار» under it; on a
 * phone what happened and where stack beside it, from 900px the row is one line. In RTL grid
 * column 1 is the right edge.
 */
const E = {
  row: 'grid grid-cols-[52px_1fr] items-center gap-x-3.5 gap-y-0.5 border-t border-line py-3 last:border-b min-[900px]:min-h-16 min-[900px]:grid-cols-[64px_1fr_auto]',
  count: 'row-span-2 flex flex-col items-center text-[28px] font-bold leading-none tracking-[-0.025em] text-ink min-[900px]:row-span-1',
  times: 'mt-1 text-xs font-normal tracking-normal text-soft',
  what: 'col-start-2 text-base font-medium text-ink',
  meta: 'col-start-2 text-[13px] text-soft min-[900px]:col-start-3 min-[900px]:row-start-1 min-[900px]:text-sm',
} as const

function what(kind: string) {
  if (HANDLED_LABEL[kind]) return HANDLED_LABEL[kind]
  return <>خطای سرور <span dir="ltr">{kind.split(':')[1] ?? kind}</span></>
}

function where(source: string) {
  return SOURCE_LABEL[source] ?? <span dir="ltr">{source}</span>
}

/** «خطاها» (spec 4b §6): the last 7 days, one row per hour and kind, the count first. Nothing is clickable. */
export default async function ErrorsPage() {
  await requireAdmin()
  const db = getDb()
  const now = new Date()
  const { timezone } = await getBusiness(db)
  const rows = await listErrors(db, new Date(now.getTime() - 7 * DAY))

  return (
    <section className="flex w-full min-w-0 flex-col">
      <h1 className="text-2xl font-bold text-ink">خطاها</h1>
      <p className="mt-1 text-sm leading-[1.85] text-soft">
        خطاهای سرور در 7 روز گذشته، هر ساعت یک ردیف. متن خطاها ذخیره نمی‌شود، چون ممکن است اطلاعات مراجعان را در بر داشته باشد.
      </p>
      {rows.length === 0 ? (
        <p className="mt-8 text-sm text-soft">در 7 روز گذشته خطایی ثبت نشده است.</p>
      ) : (
        <ul className="mt-8">
          {rows.map((r) => (
            <li key={`${r.hour.toISOString()}|${r.source}|${r.kind}`} className={E.row}>
              <span className={E.count}>
                <span dir="ltr">{formatInt(r.count)}</span>
                <small className={E.times}>بار</small>
              </span>
              <span className={E.what}>{what(r.kind)}</span>
              <span className={E.meta}>{where(r.source)} · {formatAt(r.lastAt, timezone)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
