import { toLatinDigits } from '@/modules/booking/lib/digits'
import { bounded, FormError } from '@/lib/admin-forms'
import type { ServiceInput } from '@/modules/booking/repo/services'
import {
  ACTIVE_CAP_MAX, MINUTES_MAX, PRICE_TOMAN_MAX, SERVICE_NAME_MAX, SERVICE_NOT_FOR_MAX, SERVICE_SLUG_MAX,
} from '../limits'

/**
 * Same pattern as the DB check `services_slug_format`, and deliberately more
 * lenient than it looks — the slug is trimmed and lower-cased BEFORE this
 * runs, so `Endolift` normalises to `endolift` rather than failing here. The
 * Postgres check is the real backstop; this one exists so the clinic sees a
 * Persian message instead of a driver error.
 */
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/**
 * A non-negative integer typed into a text field, or a Persian refusal.
 *
 * Only a run of digits counts: `Number()` would happily read `1e3` as 1000,
 * `0x10` as 16 and `300000.5` as a float, and `Number.isFinite` catches none
 * of them. Persian and Arabic-Indic digits are normalised first — the clinic
 * types ۲۰, and `/^\d+$/` would refuse it otherwise. A leading minus gets its
 * own message so «منفی» keeps meaning negative; everything else that is not
 * plain digits is «باید عدد صحیح باشه».
 */
function parseCount(
  fd: FormData,
  key: string,
  label: string,
  opts: { fallback?: number; max: number; unit?: string },
): number {
  const raw = toLatinDigits(String(fd.get(key) ?? '')).trim()
  if (raw === '') {
    if (opts.fallback !== undefined) return opts.fallback
    throw new FormError(`«${label}» الزامیه`)
  }
  if (raw.startsWith('-')) throw new FormError(`«${label}» نمی‌تونه منفی باشه`)
  if (!/^\d+$/.test(raw)) throw new FormError(`«${label}» باید عدد صحیح باشه`)
  const n = Number(raw)
  if (n > opts.max) {
    throw new FormError(
      opts.unit
        ? `«${label}» نمی‌تونه بیشتر از ${opts.max} ${opts.unit} باشه`
        : `«${label}» خیلی بزرگه`,
    )
  }
  return n
}

/**
 * Pure, exported, and tested on its own — a server action cannot be called from
 * vitest, but the validation is the part worth testing, so it lives out here.
 *
 * It also has to live here rather than in `actions.ts`: a `'use server'` module
 * may only export async functions, and this needs to stay synchronous to be
 * testable without a round trip.
 *
 * Every refusal is a `FormError` — the action returns its message to the form
 * instead of throwing it (see `asActionState`). Messages quote bounds in
 * Latin digits.
 */
export function parseServiceForm(fd: FormData): ServiceInput {
  const name = String(fd.get('name') ?? '').trim()
  if (!name) throw new FormError('نام سرویس الزامیه')
  if (name.length > SERVICE_NAME_MAX) {
    throw new FormError(`نام سرویس خیلی طولانیه — حداکثر ${SERVICE_NAME_MAX} حرف`)
  }

  // Trim and lower-case BEFORE validating, so `Endolift` becomes `endolift`
  // rather than an error — the value that reaches Postgres is normalised.
  const slug = bounded(fd, 'slug', SERVICE_SLUG_MAX).toLowerCase()
  if (!SLUG_PATTERN.test(slug)) {
    throw new FormError('نشانی صفحه فقط می‌تواند حروف انگلیسی کوچک، عدد و خط تیره باشد')
  }

  const durationMinutes = parseCount(fd, 'durationMinutes', 'مدت زمان', {
    max: MINUTES_MAX, unit: 'دقیقه',
  })
  if (durationMinutes <= 0) throw new FormError('«مدت زمان» باید بزرگ‌تر از صفر باشه')

  const priceToman = parseCount(fd, 'priceToman', 'قیمت', { max: PRICE_TOMAN_MAX })

  const bufferBeforeMinutes = parseCount(fd, 'bufferBeforeMinutes', 'فاصله قبل از نوبت', {
    fallback: 0, max: MINUTES_MAX, unit: 'دقیقه',
  })
  const bufferAfterMinutes = parseCount(fd, 'bufferAfterMinutes', 'فاصله بعد از نوبت', {
    fallback: 0, max: MINUTES_MAX, unit: 'دقیقه',
  })

  const priceBasisRaw = String(fd.get('priceBasis') ?? '').trim() || 'fixed'
  if (priceBasisRaw !== 'fixed' && priceBasisRaw !== 'per_session') {
    throw new FormError('نوع قیمت نامعتبر است')
  }
  const priceBasis = priceBasisRaw

  const notForRaw = String(fd.get('notFor') ?? '').trim()
  if (notForRaw.length > SERVICE_NOT_FOR_MAX) {
    throw new FormError(
      `توضیح «برای چه کسانی مناسب نیست» خیلی طولانیه — حداکثر ${SERVICE_NOT_FOR_MAX} حرف`,
    )
  }
  const notFor = notForRaw === '' ? null : notForRaw

  const capRaw = toLatinDigits(String(fd.get('maxActivePerPhone') ?? '')).trim()
  let maxActivePerPhone: number | null = null
  if (capRaw !== '') {
    maxActivePerPhone = parseCount(fd, 'maxActivePerPhone', 'سقف نوبت فعال', { max: ACTIVE_CAP_MAX })
    if (maxActivePerPhone <= 0) throw new FormError('«سقف نوبت فعال» باید بزرگ‌تر از صفر باشه')
  }

  return {
    name,
    slug,
    durationMinutes,
    priceToman,
    bufferBeforeMinutes,
    bufferAfterMinutes,
    priceBasis,
    notFor,
    maxActivePerPhone,
  }
}
