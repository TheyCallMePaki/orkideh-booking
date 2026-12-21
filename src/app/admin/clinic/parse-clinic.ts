import { FormError, bounded } from '@/lib/admin-forms'
import { toLatinDigits } from '@/modules/booking/lib/digits'
import type { BusinessInfo } from '@/modules/booking/repo/business'
import { CLINIC_ADDRESS_MAX, CLINIC_INSTAGRAM_MAX, CLINIC_NAME_MAX, CLINIC_PHONE_MAX } from '../limits'

/**
 * A blank optional field is "nothing", not an error — so it cannot go through
 * `bounded`. Digits are normalised to Latin on the way in for every field, not
 * only the phone: the address is rendered in the public footer, and a Persian
 * «۱۲» typed by the clinic would be the one wrong-script digit on the page.
 */
function optional(fd: FormData, key: string): string | null {
  const v = toLatinDigits(String(fd.get(key) ?? '').trim())
  return v === '' ? null : v
}

function within(v: string | null, max: number): string | null {
  if (v !== null && v.length > max) throw new FormError('متن طولانی‌تر از حد مجاز است')
  return v
}

/**
 * Pure and tested on its own, like every other admin parser. The phone is
 * a free-form landline or mobile — digits normalised to Latin, spaces and
 * `+()-` allowed, nothing else, and at least one digit: the footer turns it
 * into a `tel:` link, and «+» alone would be a dead one. The Instagram field is a handle, never a
 * URL: a leading `@` is dropped, then only `[A-Za-z0-9._]`.
 */
export function parseClinicForm(fd: FormData): BusinessInfo {
  const name = toLatinDigits(bounded(fd, 'name', CLINIC_NAME_MAX))

  const phoneRaw = optional(fd, 'phone')
  const phone = phoneRaw === null ? null : within(phoneRaw, CLINIC_PHONE_MAX)
  if (phone !== null && !/^[\d\s+()-]*\d[\d\s+()-]*$/.test(phone)) throw new FormError('شماره تلفن نامعتبر است')

  const handleRaw = optional(fd, 'instagram')
  const instagram = handleRaw === null ? null : within(handleRaw.replace(/^@/, ''), CLINIC_INSTAGRAM_MAX)
  if (instagram !== null && !/^[A-Za-z0-9._]+$/.test(instagram)) throw new FormError('نام کاربری اینستاگرام نامعتبر است')

  const address = within(optional(fd, 'address'), CLINIC_ADDRESS_MAX)
  return { name, phone, instagram, address }
}
