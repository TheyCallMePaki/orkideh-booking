import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { listStaff, staffForService } from '@/modules/booking/repo/staff'
import { listServices } from '@/modules/booking/repo/services'
import { saveStaff, archiveStaffAction } from './actions'
import { StaffServicesForm } from './StaffServicesForm'
import { AdminForm } from '../AdminForm'
import { ConfirmButton } from '../ConfirmButton'
import { Field } from '../fields'
import { STAFF_NAME_MAX, STAFF_TITLE_MAX } from '../limits'

export const dynamic = 'force-dynamic'

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>
}) {
  await requireAdmin()
  const db = getDb()
  const { edit } = await searchParams
  const [people, services] = await Promise.all([listStaff(db), listServices(db)])
  // Resolved against the loaded list, same as services/page.admin.tsx — a
  // malformed or unknown ?edit= just falls back to the add form.
  const editing = edit ? people.find((p) => p.id === edit) : undefined

  /**
   * No repo function returns "the services this staff member performs" — only the
   * reverse, `staffForService`. Adding one to the repo layer (Tasks 1-6, already
   * done and tested) felt like the wrong place to make an unreviewed change for a
   * single screen, so this calls `staffForService` once per service (small N for a
   * clinic) and inverts the result in memory instead.
   */
  const assignedByStaff = new Map<string, string[]>(people.map((p) => [p.id, []]))
  const perService = await Promise.all(
    services.map(async (s) => [s.id, await staffForService(db, s.id)] as const),
  )
  for (const [serviceId, assignedStaff] of perService) {
    for (const member of assignedStaff) assignedByStaff.get(member.id)?.push(serviceId)
  }

  return (
    <section className="flex w-full min-w-0 flex-col gap-8">
      <div>
        <h1 className="text-2xl font-bold text-ink">پرسنل</h1>
        <p className="mt-1 text-sm text-soft">
          هر کسی که نوبت می‌گیرد را اینجا وارد کن و مشخص کن هرکدام چه سرویس‌هایی را انجام می‌دهند.
        </p>
      </div>

      <ul className="flex w-full min-w-0 flex-col gap-3">
        {people.length === 0 && (
          <li className="rounded-card border border-line bg-panel p-4 text-sm text-soft">
            هنوز پرسنلی ثبت نشده — با فرم پایین صفحه اولین نفر را اضافه کن.
          </li>
        )}
        {people.map((p) => (
          <li key={p.id} className="flex w-full min-w-0 flex-col gap-3 rounded-card border border-line p-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium text-ink">{p.name}</p>
                {p.title && <p className="text-sm text-soft">{p.title}</p>}
              </div>
              <div className="flex min-w-0 flex-wrap gap-3">
                <a
                  href={`/admin/staff?edit=${p.id}`}
                  className="self-start text-accent outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  ویرایش
                </a>
                <ConfirmButton
                  action={archiveStaffAction}
                  id={p.id}
                  label="آرشیو"
                  confirmLabel="بله، آرشیو کن"
                  pendingLabel="در حال آرشیو…"
                />
              </div>
            </div>
            {services.length > 0 ? (
              <StaffServicesForm
                staffId={p.id}
                services={services.map((s) => ({ id: s.id, name: s.name }))}
                assignedServiceIds={assignedByStaff.get(p.id) ?? []}
              />
            ) : (
              <p className="text-sm text-soft">اول یک سرویس در صفحه سرویس‌ها اضافه کن.</p>
            )}
          </li>
        ))}
      </ul>

      {/* `key` resets the form (and its `useActionState`) when the منشی switches
          between «افزودن» and editing a row — same as services/page.admin.tsx. */}
      <AdminForm
        key={editing?.id ?? 'new'}
        action={saveStaff}
        submitLabel={editing ? 'ذخیره تغییرات' : 'افزودن پرسنل'}
        cancelHref={editing ? '/admin/staff' : undefined}
        className="flex w-full min-w-0 flex-col gap-4 rounded-card border border-line bg-panel p-4"
      >
        <h2 className="text-lg font-bold text-ink">
          {editing ? `ویرایش «${editing.name}»` : 'افزودن پرسنل جدید'}
        </h2>
        {editing && <input type="hidden" name="id" value={editing.id} />}
        <div className="grid w-full min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="نام"
            name="name"
            placeholder="مثلاً دکتر محمدی"
            defaultValue={editing?.name}
            maxLength={STAFF_NAME_MAX}
            required
          />
          <Field
            label="تخصص"
            name="title"
            placeholder="مثلاً متخصص پوست"
            defaultValue={editing?.title ?? undefined}
            maxLength={STAFF_TITLE_MAX}
          />
        </div>
      </AdminForm>
    </section>
  )
}
