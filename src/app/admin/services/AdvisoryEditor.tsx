import { getDb } from '@/db'
import { listAdvisories } from '@/modules/booking/repo/advisories'
import { addAdvisory, removeAdvisory } from './actions'
import { AdminForm } from '../AdminForm'
import { ActionButton } from '../ActionButton'
import { Field } from '../fields'
import { ADVISORY_TEXT_MAX } from '../limits'

/**
 * Sits below the service edit form (never nested inside it — an HTML `<form>`
 * cannot contain another `<form>`, and this renders its own for add/remove).
 * Only shown once a service exists to attach advisories to; see page.admin.tsx
 * for the one-line help shown in create mode instead.
 */
export async function AdvisoryEditor({ serviceId }: { serviceId: string }) {
  const advisories = await listAdvisories(getDb(), serviceId)

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 rounded-card border border-line bg-panel p-4">
      <div>
        <h2 className="text-lg font-bold text-ink">قبل از گرفتن نوبت تماس بگیر اگر:</h2>
        <p className="mt-1 text-sm text-soft">
          این فهرست زیر همین خدمت به بیمار نمایش داده می‌شود.
        </p>
      </div>

      {advisories.length === 0 ? (
        <p className="text-sm text-soft">هنوز یادآوری‌ای برای این خدمت ثبت نشده.</p>
      ) : (
        <ul className="flex w-full min-w-0 flex-col gap-2">
          {advisories.map((a) => (
            <li
              key={a.id}
              className="flex min-w-0 items-start justify-between gap-3 rounded-card border border-line bg-ground px-3 py-2"
            >
              <span className="min-w-0 flex-1 break-words text-sm text-ink">{a.text}</span>
              <ActionButton action={removeAdvisory} id={a.id} label="حذف" pendingLabel="در حال حذف…" />
            </li>
          ))}
        </ul>
      )}

      <AdminForm action={addAdvisory} submitLabel="افزودن" className="flex w-full min-w-0 flex-col gap-3">
        <input type="hidden" name="serviceId" value={serviceId} />
        <Field
          label="یادآوری جدید"
          name="text"
          placeholder="مثلاً: بارداری یا شیردهی"
          maxLength={ADVISORY_TEXT_MAX}
        />
      </AdminForm>
    </div>
  )
}
