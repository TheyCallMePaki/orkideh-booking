import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { listServices } from '@/modules/booking/repo/services'
import { formatInt } from '@/lib/format'
import { saveService, archiveServiceAction, unarchiveServiceAction } from './actions'
import { AdvisoryEditor } from './AdvisoryEditor'
import { AdminForm } from '../AdminForm'
import { ActionButton } from '../ActionButton'
import { ConfirmButton } from '../ConfirmButton'
import { Field, SelectField, TextareaField } from '../fields'
import {
  ACTIVE_CAP_MAX, MINUTES_MAX, PRICE_TOMAN_MAX, SERVICE_NAME_MAX, SERVICE_NOT_FOR_MAX, SERVICE_SLUG_MAX,
} from '../limits'

/** Digit count of each numeric bound — the input's own backstop, same reasoning as the text fields' maxLength. */
const MINUTES_DIGITS = String(MINUTES_MAX).length
const PRICE_TOMAN_DIGITS = String(PRICE_TOMAN_MAX).length

export const dynamic = 'force-dynamic'

/** Persian label for the price-basis column and the form's select options. */
const PRICE_BASIS_LABEL: Record<string, string> = {
  fixed: 'قیمت کامل',
  per_session: 'قیمت هر جلسه',
}

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>
}) {
  await requireAdmin()
  const { edit } = await searchParams
  // One query for both lists: active services stay the default listing shape
  // everything below already expects, and the archived ones feed the
  // «آرشیوشده» section at the bottom.
  const allServices = await listServices(getDb(), { includeArchived: true })
  const services = allServices.filter((s) => s.archivedAt == null)
  const archivedServices = allServices.filter((s) => s.archivedAt != null)
  const editing = edit ? services.find((s) => s.id === edit) : undefined

  return (
    <section className="flex w-full min-w-0 flex-col gap-8">
      <div>
        <h1 className="text-2xl font-bold text-ink">سرویس‌ها</h1>
        <p className="mt-1 text-sm text-soft">
          هر خدمتی که کلینیک ارائه می‌دهد را اینجا وارد کن — نام، نشانی صفحه، مدت، قیمت و فاصله قبل و بعد از نوبت.
        </p>
      </div>

      <div className="w-full min-w-0 overflow-x-auto rounded-card border border-line">
        <table className="w-full min-w-[720px] text-right text-sm">
          <thead>
            <tr className="border-b border-line bg-panel text-soft">
              <th className="px-3 py-2 font-medium">نام سرویس</th>
              <th className="px-3 py-2 font-medium">نشانی صفحه</th>
              <th className="px-3 py-2 font-medium">نوع قیمت</th>
              <th className="px-3 py-2 font-medium">مدت (دقیقه)</th>
              <th className="px-3 py-2 font-medium">قیمت (تومان)</th>
              <th className="px-3 py-2 font-medium">فاصله قبل/بعد (دقیقه)</th>
              <th className="px-3 py-2 font-medium">سقف/شماره</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {services.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-soft">
                  هنوز سرویسی ثبت نشده — با فرم پایین صفحه اولین سرویس را اضافه کن.
                </td>
              </tr>
            )}
            {services.map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2">{s.name}</td>
                <td className="px-3 py-2 text-soft" dir="ltr">{s.slug}</td>
                <td className="px-3 py-2">{PRICE_BASIS_LABEL[s.priceBasis] ?? s.priceBasis}</td>
                <td className="px-3 py-2">{formatInt(s.durationMinutes)}</td>
                <td className="px-3 py-2">{formatInt(s.priceToman)}</td>
                <td className="px-3 py-2 text-soft">
                  {formatInt(s.bufferBeforeMinutes)} / {formatInt(s.bufferAfterMinutes)}
                </td>
                <td className="px-3 py-2 text-soft">
                  {s.maxActivePerPhone == null ? '—' : formatInt(s.maxActivePerPhone)}
                </td>
                <td className="px-3 py-2">
                  <div className="flex min-w-0 flex-wrap gap-3">
                    <a
                      href={`/admin/services?edit=${s.id}`}
                      className="self-start text-accent outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      ویرایش
                    </a>
                    <ConfirmButton
                      action={archiveServiceAction}
                      id={s.id}
                      label="آرشیو"
                      confirmLabel="بله، آرشیو کن"
                      pendingLabel="در حال آرشیو…"
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/*
        `key` resets the form (and its `useActionState`) when the منشی switches
        between «افزودن» and editing a row — otherwise a stale «ذخیره شد» or
        error from the previous target would sit under the new form.
      */}
      <AdminForm
        key={editing?.id ?? 'new'}
        action={saveService}
        submitLabel={editing ? 'ذخیره تغییرات' : 'افزودن سرویس'}
        cancelHref={editing ? '/admin/services' : undefined}
        className="flex w-full min-w-0 flex-col gap-4 rounded-card border border-line bg-panel p-4"
      >
        <h2 className="text-lg font-bold text-ink">
          {editing ? `ویرایش «${editing.name}»` : 'افزودن سرویس جدید'}
        </h2>
        {editing && <input type="hidden" name="id" value={editing.id} />}

        <Field
          label="نام سرویس"
          name="name"
          placeholder="مثلاً ویزیت پوست"
          defaultValue={editing?.name}
          maxLength={SERVICE_NAME_MAX}
          required
        />
        <Field
          label="نشانی صفحه"
          name="slug"
          placeholder="endolift"
          defaultValue={editing?.slug}
          dir="ltr"
          inputMode="url"
          maxLength={SERVICE_SLUG_MAX}
          help="نشانی صفحه‌ی این خدمت، فقط انگلیسی — مثلاً endolift"
          required
        />
        <div className="grid w-full min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="مدت زمان"
            name="durationMinutes"
            placeholder="20"
            unit="دقیقه"
            defaultValue={editing ? String(editing.durationMinutes) : undefined}
            numeric
            maxLength={MINUTES_DIGITS}
            required
          />
          <Field
            label="قیمت"
            name="priceToman"
            placeholder="300000"
            unit="تومان"
            defaultValue={editing ? String(editing.priceToman) : undefined}
            numeric
            maxLength={PRICE_TOMAN_DIGITS}
            required
          />
          <SelectField
            label="نوع قیمت"
            name="priceBasis"
            defaultValue={editing?.priceBasis ?? 'fixed'}
            options={[
              { value: 'fixed', label: PRICE_BASIS_LABEL.fixed },
              { value: 'per_session', label: PRICE_BASIS_LABEL.per_session },
            ]}
          />
          <Field
            label="فاصله قبل از نوبت"
            name="bufferBeforeMinutes"
            placeholder="0"
            unit="دقیقه"
            defaultValue={editing ? String(editing.bufferBeforeMinutes) : undefined}
            numeric
            maxLength={MINUTES_DIGITS}
          />
          <Field
            label="فاصله بعد از نوبت"
            name="bufferAfterMinutes"
            placeholder="0"
            unit="دقیقه"
            defaultValue={editing ? String(editing.bufferAfterMinutes) : undefined}
            numeric
            maxLength={MINUTES_DIGITS}
          />
          <Field
            label="سقف نوبت فعال برای هر شماره"
            name="maxActivePerPhone"
            numeric
            maxLength={String(ACTIVE_CAP_MAX).length}
            defaultValue={editing?.maxActivePerPhone == null ? '' : String(editing.maxActivePerPhone)}
            help="خالی یعنی فقط سقف کلی کلینیک. برای مشاوره معمولاً 1."
          />
        </div>

        <TextareaField
          label="این خدمت برای چه کسانی مناسب نیست؟"
          name="notFor"
          placeholder="مثلاً بارداری و شیردهی"
          defaultValue={editing?.notFor ?? undefined}
          maxLength={SERVICE_NOT_FOR_MAX}
          help="این متن روی صفحه‌ی همین خدمت به بیمار نمایش داده می‌شود."
        />
      </AdminForm>

      {editing ? (
        <AdvisoryEditor serviceId={editing.id} />
      ) : (
        <p className="text-sm text-soft">
          بعد از ذخیره‌ی خدمت می‌تونی یادآوری‌ها رو اضافه کنی
        </p>
      )}

      {archivedServices.length > 0 && (
        <div className="flex w-full min-w-0 flex-col gap-3 rounded-card border border-line bg-panel p-4">
          <div>
            <h2 className="text-lg font-bold text-ink">آرشیوشده</h2>
            <p className="mt-1 text-sm text-soft">
              نشانی صفحه هر خدمت حتی بعد از آرشیو رزرو می‌ماند — برای فعال کردنش دوباره، بازگردانش کن.
            </p>
          </div>
          <ul className="flex w-full min-w-0 flex-col gap-2">
            {archivedServices.map((s) => (
              <li
                key={s.id}
                className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-line pt-2 first:border-0 first:pt-0"
              >
                <span className="min-w-0 text-sm text-ink">{s.name}</span>
                <ActionButton
                  action={unarchiveServiceAction}
                  id={s.id}
                  label="بازگردانی"
                  pendingLabel="در حال بازگردانی…"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
