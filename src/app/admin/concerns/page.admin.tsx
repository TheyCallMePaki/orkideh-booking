import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { listConcerns } from '@/modules/booking/repo/concerns'
import { listServices } from '@/modules/booking/repo/services'
import { addConcern, removeConcern } from './actions'
import { AdminForm } from '../AdminForm'
import { ActionButton } from '../ActionButton'
import { Field, SelectField } from '../fields'
import { CONCERN_CTA_MAX, CONCERN_TITLE_MAX } from '../limits'

export const dynamic = 'force-dynamic'

export default async function ConcernsPage() {
  await requireAdmin()
  const db = getDb()
  const [concerns, services] = await Promise.all([
    listConcerns(db),
    listServices(db),
  ])
  const serviceNameBySlug = new Map(services.map((s) => [s.slug, s.name]))

  return (
    <section className="flex w-full min-w-0 flex-col gap-8">
      <div>
        <h1 className="text-2xl font-bold text-ink">لینک‌های ورودی</h1>
        <p className="mt-1 text-sm text-soft">
          دغدغه‌هایی که بیمار روی سایت می‌بیند و با یک کلیک به نوبت‌گیری همان خدمت می‌رسد.
        </p>
      </div>

      <div className="w-full min-w-0 overflow-x-auto rounded-card border border-line">
        <table className="w-full min-w-[560px] text-right text-sm">
          <thead>
            <tr className="border-b border-line bg-panel text-soft">
              <th className="px-3 py-2 font-medium">عنوان</th>
              <th className="px-3 py-2 font-medium">متن دکمه</th>
              <th className="px-3 py-2 font-medium">خدمت مقصد</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {concerns.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-soft">
                  هنوز لینکی ثبت نشده — با فرم پایین صفحه اولین لینک را اضافه کن.
                </td>
              </tr>
            )}
            {concerns.map((c) => (
              <tr key={c.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2">{c.title}</td>
                <td className="px-3 py-2 text-soft">{c.ctaText}</td>
                <td className="px-3 py-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-ink">
                      {serviceNameBySlug.get(c.serviceSlug) ?? c.serviceSlug}
                    </span>
                    <span className="text-xs text-soft" dir="ltr">{c.serviceSlug}</span>
                  </div>
                </td>
                <td className="px-3 py-2">
                  <ActionButton action={removeConcern} id={c.id} label="حذف" pendingLabel="در حال حذف…" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {services.length === 0 ? (
        <p className="text-sm text-soft">
          اول یک سرویس در صفحه‌ی «سرویس‌ها» بساز، بعد اینجا برایش لینک اضافه کن.
        </p>
      ) : (
        <AdminForm
          action={addConcern}
          submitLabel="افزودن لینک"
          className="flex w-full min-w-0 flex-col gap-4 rounded-card border border-line bg-panel p-4"
        >
          <h2 className="text-lg font-bold text-ink">افزودن لینک جدید</h2>

          <Field
            label="عنوان"
            name="title"
            placeholder="مثلاً: چروک"
            maxLength={CONCERN_TITLE_MAX}
            required
          />
          <Field
            label="متن دکمه"
            name="ctaText"
            placeholder="مثلاً: برای از بین بردن چروک، نوبت بگیر"
            maxLength={CONCERN_CTA_MAX}
            required
          />
          <SelectField
            label="خدمت مقصد"
            name="serviceId"
            options={services.map((s) => ({ value: s.id, label: s.name }))}
          />
        </AdminForm>
      )}
    </section>
  )
}
