import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { getBusiness } from '@/modules/booking/repo/business'
import { saveClinicInfo } from './actions'
import { AdminForm } from '../AdminForm'
import { Field, TextareaField } from '../fields'
import { CLINIC_ADDRESS_MAX, CLINIC_INSTAGRAM_MAX, CLINIC_NAME_MAX, CLINIC_PHONE_MAX } from '../limits'

export const dynamic = 'force-dynamic'

/** «اطلاعات کلینیک» — what the site footer shows. One form, the whole row. */
export default async function ClinicPage() {
  await requireAdmin()
  const business = await getBusiness(getDb())
  return (
    <section className="flex w-full min-w-0 flex-col gap-8">
      <div>
        <h1 className="text-2xl font-bold text-ink">اطلاعات کلینیک</h1>
        <p className="mt-1 text-sm text-soft">نام، تلفن، اینستاگرام و نشانی که پایین هر صفحه‌ی سایت نمایش داده می‌شود.</p>
      </div>
      <AdminForm action={saveClinicInfo} submitLabel="ذخیره">
        <Field label="نام کلینیک" name="name" defaultValue={business.name} required maxLength={CLINIC_NAME_MAX} />
        <Field label="تلفن" name="phone" defaultValue={business.phone ?? ''} dir="ltr" inputMode="tel" maxLength={CLINIC_PHONE_MAX} placeholder="021 1234 5678" />
        <Field label="اینستاگرام (نام کاربری)" name="instagram" defaultValue={business.instagram ?? ''} dir="ltr" maxLength={CLINIC_INSTAGRAM_MAX + 1} help="بدون @" />
        <TextareaField label="نشانی" name="address" defaultValue={business.address ?? ''} maxLength={CLINIC_ADDRESS_MAX} />
      </AdminForm>
    </section>
  )
}
