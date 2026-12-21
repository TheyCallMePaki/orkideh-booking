import { FormError, requireUuid } from '@/lib/admin-forms'
import { toLatinDigits } from '@/modules/booking/lib/digits'
import { parseJalaliInput, type JalaliDay } from '@/modules/booking/lib/jalali'
import { normalizePhone } from '@/modules/booking/lib/phone'

/**
 * Every value the public flow posts, refused in Persian before it reaches a
 * repo. Same shape as the admin parsers: a `FormError` per refusal, no
 * value ever interpolated into a message. A slug is the one thing that
 * appears in a URL, so it is also the one thing that can carry a path
 * traversal attempt — the pattern refuses anything but the slug alphabet.
 */
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const SLUG_MAX = 60
const PHONE_INPUT_MAX = 30
const NAME_MAX = 120
const DAYS_MAX = 62

/** The alphabet AND the length bound — the pages' 404 check and `parseSlug` share this. */
export function isSlug(v: string): boolean {
  return v.length > 0 && v.length <= SLUG_MAX && SLUG.test(v)
}

export function parseSlug(raw: unknown): string {
  const v = typeof raw === 'string' ? raw : ''
  if (!isSlug(v)) throw new FormError('نشانی نامعتبر است')
  return v
}

export function parseDay(raw: unknown): JalaliDay {
  const day = typeof raw === 'string' ? parseJalaliInput(raw) : null
  if (!day) throw new FormError('تاریخ نامعتبر است')
  return day
}

export function parseStartMinutes(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 1439) {
    throw new FormError('زمان نامعتبر است')
  }
  return raw
}

export function parseDays(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > DAYS_MAX) {
    throw new FormError('بازه‌ی نامعتبر است')
  }
  return raw
}

export function parsePhoneInput(raw: unknown): string {
  const v = typeof raw === 'string' ? raw.trim() : ''
  if (v.length > PHONE_INPUT_MAX) throw new FormError('شماره موبایل معتبر نیست')
  const phone = normalizePhone(v)
  if (!phone) throw new FormError('شماره موبایل معتبر نیست')
  return phone
}

export function parseCode(raw: unknown): string {
  const v = toLatinDigits(typeof raw === 'string' ? raw : '').replace(/\s/g, '')
  if (!/^[0-9]{6}$/.test(v)) throw new FormError('کد باید 6 رقم باشد')
  return v
}

export function parseName(raw: unknown): string | undefined {
  const v = typeof raw === 'string' ? raw.trim() : ''
  if (v === '') return undefined
  if (v.length > NAME_MAX) throw new FormError('نام طولانی‌تر از حد مجاز است')
  return v
}

/** A malformed id answers exactly like a dead code — there is no third thing to say. */
export function parseChallengeId(raw: unknown): string {
  return requireUuid(raw, 'کد منقضی شده است؛ لطفاً کد جدید درخواست کنید')
}
