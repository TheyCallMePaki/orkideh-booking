import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { formatDay, formatInt, formatLastLogin, formatStaffPhone, formatTime, formatUntil } from '@/lib/format'
import { getBusiness } from '@/modules/booking/repo/business'
import { listAdminUsers } from '@/modules/booking/auth/admin-users'
import { loginHistory, type LoginHistoryRow } from '@/modules/booking/auth/audit'
import { codeRequestLog, type CodeRequestRow } from '@/modules/booking/auth/code-log'

export const dynamic = 'force-dynamic'

const DAY = 86_400_000
const END_LABEL = { logout: 'خروج', expired: 'پایان 12 ساعت', removed: 'حذف از فهرست', open: 'اکنون در پنل' } as const
const ATTEMPT_LABEL = { failed: 'کد نادرست', locked: 'قفل 15 دقیقه‌ای' } as const

/**
 * docs/admin-comps.html g1b: hairlines between rows and none around the tables' heads, the status
 * column at the far (left) edge. The table's own bottom border closes its last row only. Every
 * cell sets text-align, because a dir="ltr" inside one would otherwise pull it left, and sets it
 * once: with text-right and text-left on one cell the stylesheet's order picks, and text-right won
 * (T8; the walk's lastColumnOnEdge).
 */
const ROW = 'h-[46px] border-t border-line align-middle'
const CELL = `${ROW} text-right`
const HEAD_BASE = 'pb-2 text-xs font-bold text-soft'
const HEAD = `${HEAD_BASE} text-right`
const T = {
  group: 'mt-8',
  h2: 'flex justify-between pb-2 text-[13px] font-bold text-soft',
  intro: 'mb-3.5 text-[13px] leading-[1.85] text-soft',
  table: 'w-full border-collapse border-b border-line text-sm',
  th: HEAD,
  thTime: `${HEAD} w-[58px]`,
  thCount: `${HEAD} w-[44px]`,
  thEnd: `${HEAD_BASE} text-left`,
  number: `${CELL} font-medium text-ink`,
  ip: `${CELL} pe-2.5 text-soft`,
  more: 'border-t border-line py-2.5 text-right text-[13px] text-soft',
  day: 'pt-5 pb-1.5 text-right text-[13px] font-bold text-ink',
  who: `${CELL} pe-2.5 font-medium text-ink`,
  cell: CELL,
  phone: `${CELL} text-soft`,
  end: `${ROW} whitespace-nowrap text-left`,
  open: "inline-flex items-center gap-1.5 font-bold text-accent before:h-2 before:w-2 before:rounded-full before:bg-accent before:content-['']",
  bad: 'font-medium text-danger',
} as const

/** «ورودها» (spec 4b §5): read-only. No control on this screen grants, edits or removes access. */
export default async function LoginsPage() {
  await requireAdmin()
  const db = getDb()
  const now = new Date()
  const { timezone } = await getBusiness(db)
  const since = new Date(now.getTime() - 30 * DAY)
  const [staff, history, requests] = await Promise.all([
    listAdminUsers(db),
    loginHistory(db, since, now),
    codeRequestLog(db, since, timezone),
  ])

  return (
    <section className="flex w-full min-w-0 flex-col">
      <h1 className="text-2xl font-bold text-ink">ورودها</h1>
      <p className="mt-1 text-sm leading-[1.85] text-soft">
        چه کسانی می‌توانند وارد پنل شوند و چه کسی چه زمانی وارد شد. افزودن یا حذف شماره فقط از طریق پشتیبانی فنی انجام می‌شود.
      </p>
      <div className={T.group}>
        <h2 className={T.h2}>
          دسترسی‌ها <span className="font-normal"><span dir="ltr">{formatInt(staff.length)}</span> نفر</span>
        </h2>
        <table className={T.table}>
          <thead>
            <tr><th className={T.th}>نام</th><th className={T.th}>شماره</th><th className={T.thEnd}>آخرین ورود</th></tr>
          </thead>
          <tbody>
            {staff.map((u) => (
              <tr key={u.id}>
                <td className={T.who}>{u.name}</td>
                <td className={T.phone}><span dir="ltr">{formatStaffPhone(u.phone)}</span></td>
                <td className={T.end}>{u.lastLoginAt ? formatLastLogin(u.lastLoginAt, timezone, now) : 'هنوز وارد نشده است'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={T.group}>
        <h2 className={T.h2}>30 روز گذشته</h2>
        {history.length === 0 ? (
          <p className="text-sm text-soft">در 30 روز گذشته ورودی ثبت نشده است.</p>
        ) : (
          <table className={T.table}>
            <thead>
              <tr><th className={T.th}>نام</th><th className={T.thTime}>از</th><th className={T.thTime}>تا</th><th className={T.thEnd}>وضعیت</th></tr>
            </thead>
            {byDay(history, timezone).map(({ day, rows }) => (
              <tbody key={day}>
                <tr><th colSpan={4} scope="rowgroup" className={T.day}>{day}</th></tr>
                {rows.map((row, i) => <HistoryRow key={i} row={row} tz={timezone} />)}
              </tbody>
            ))}
          </table>
        )}
      </div>
      <div className={T.group}>
        <h2 className={T.h2}>
          درخواست کد از مرورگرهای ناشناس <span className="font-normal">30 روز گذشته</span>
        </h2>
        <p className={T.intro}>
          پیامک فقط به شماره‌های فهرست بالا فرستاده می‌شود. آی‌پی نشان می‌دهد درخواست از کجا آمده است، اما ممکن است هزاران کاربر یک اپراتور هم‌زمان یک آی‌پی داشته باشند.
        </p>
        {requests.length === 0 ? (
          <p className="text-sm text-soft">در 30 روز گذشته درخواستی ثبت نشده است.</p>
        ) : (
          <table className={T.table}>
            <thead>
              <tr><th className={T.th}>شماره</th><th className={T.th}>آی‌پی</th><th className={T.thCount}>بار</th><th className={T.thEnd}>آخرین</th></tr>
            </thead>
            {requestsByDay(requests, timezone).map(({ day, rows }) => (
              <tbody key={day}>
                <tr><th colSpan={4} scope="rowgroup" className={T.day}>{day}</th></tr>
                {rows.map((row, i) => <RequestRow key={i} row={row} tz={timezone} />)}
              </tbody>
            ))}
          </table>
        )}
      </div>
    </section>
  )
}

/** The code-request rows arrive newest day first, each day's rows together (code-log.ts). */
function requestsByDay(rows: CodeRequestRow[], tz: string): { day: string; rows: CodeRequestRow[] }[] {
  const days: { day: string; rows: CodeRequestRow[] }[] = []
  for (const row of rows) {
    const day = formatDay(row.day, tz)
    const last = days.at(-1)
    if (last?.day === day) last.rows.push(row)
    else days.push({ day, rows: [row] })
  }
  return days
}

/**
 * docs/admin-comps.html g2. A number on the staff list shows her name: her code was asked for
 * from a browser new to her. Every other number shows in full. The counted-only row closes its day.
 */
function RequestRow({ row, tz }: { row: CodeRequestRow; tz: string }) {
  if (row.phone === null) {
    return (
      <tr>
        <td colSpan={4} className={T.more}>
          و <span dir="ltr">{formatInt(row.count)}</span> درخواست دیگر در این روز که فقط شمرده شد
        </td>
      </tr>
    )
  }
  return (
    <tr>
      {row.name
        ? <td className={T.who}>{row.name}</td>
        : <td className={T.number}><span dir="ltr">{formatStaffPhone(row.phone)}</span></td>}
      <td className={T.ip}>{row.ip ? <span dir="ltr">{row.ip}</span> : 'نامشخص'}</td>
      <td className={T.cell}><span dir="ltr">{formatInt(row.count)}</span></td>
      <td className={T.end}><span dir="ltr">{formatTime(row.lastAt, tz)}</span></td>
    </tr>
  )
}

const startOf = (row: LoginHistoryRow) => (row.kind === 'session' ? row.startedAt : row.at)

/** The rows arrive newest first, so the rows of one day are neighbours and share its heading. */
function byDay(rows: LoginHistoryRow[], tz: string): { day: string; rows: LoginHistoryRow[] }[] {
  const days: { day: string; rows: LoginHistoryRow[] }[] = []
  for (const row of rows) {
    const day = formatDay(startOf(row), tz)
    const last = days.at(-1)
    if (last?.day === day) last.rows.push(row)
    else days.push({ day, rows: [row] })
  }
  return days
}

function HistoryRow({ row, tz }: { row: LoginHistoryRow; tz: string }) {
  if (row.kind === 'session') {
    return (
      <tr>
        <td className={T.who}>{row.name}</td>
        <td className={T.cell}><span dir="ltr">{formatTime(row.startedAt, tz)}</span></td>
        <td className={T.cell}>{row.endedAt ? formatUntil(row.startedAt, row.endedAt, tz) : null}</td>
        <td className={T.end}>{row.end === 'open' ? <span className={T.open}>{END_LABEL.open}</span> : END_LABEL[row.end]}</td>
      </tr>
    )
  }
  return (
    <tr>
      <td className={T.who}>{row.name}</td>
      <td className={T.cell}><span dir="ltr">{formatTime(row.at, tz)}</span></td>
      <td className={T.cell} />
      <td className={T.end}><span className={T.bad}>{ATTEMPT_LABEL[row.kind]}</span></td>
    </tr>
  )
}
