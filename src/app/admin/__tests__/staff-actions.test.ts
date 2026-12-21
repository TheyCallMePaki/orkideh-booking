import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { createStaff } from '@/modules/booking/repo/staff'
import { createService } from '@/modules/booking/repo/services'
import { parseStaffForm } from '@/app/admin/staff/parse-staff'
import { saveStaffServicesAction } from '@/app/admin/staff/save-staff-services'
import { STAFF_SERVICE_IDS_MAX } from '@/app/admin/limits'
import { FormError } from '@/lib/admin-forms'

function form(entries: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(entries)) fd.set(k, v)
  return fd
}

// The parser throws; the action turns that into `{ error }`. Every refusal
// here is asserted to be a FormError — the one class `asActionState` shows.
describe('parseStaffForm', () => {
  it('accepts a normal name and title with no Persian digits in the result', () => {
    const parsed = parseStaffForm(form({ name: 'دکتر سارا محمدی', title: 'متخصص پوست و مو' }))
    expect(parsed).toEqual({ name: 'دکتر سارا محمدی', title: 'متخصص پوست و مو' })
    expect(parsed.name).not.toMatch(/[۰-۹٠-٩]/)
    expect(parsed.title).not.toMatch(/[۰-۹٠-٩]/)
  })

  it('rejects a blank name with a FormError', () => {
    expect(() => parseStaffForm(form({ name: '   ', title: 'x' }))).toThrow(FormError)
    expect(() => parseStaffForm(form({ name: '   ', title: 'x' }))).toThrow('این فیلد نمی‌تواند خالی باشد')
  })

  it('rejects a name of 121 characters with a FormError', () => {
    const long = 'x'.repeat(121)
    expect(() => parseStaffForm(form({ name: long }))).toThrow(FormError)
    expect(() => parseStaffForm(form({ name: long }))).toThrow('متن طولانی‌تر از حد مجاز است')
  })

  it('rejects a title of 121 characters', () => {
    expect(() => parseStaffForm(form({ name: 'دکتر محمدی', title: 'x'.repeat(121) }))).toThrow(FormError)
  })

  it('returns undefined for a blank title', () => {
    const parsed = parseStaffForm(form({ name: 'دکتر محمدی', title: '   ' }))
    expect(parsed.title).toBeUndefined()
  })

  it('returns undefined for a missing title', () => {
    const parsed = parseStaffForm(form({ name: 'دکتر محمدی' }))
    expect(parsed.title).toBeUndefined()
  })

  it('returns no id when the create form sends none', () => {
    const parsed = parseStaffForm(form({ name: 'دکتر محمدی' }))
    expect(parsed.id).toBeUndefined()
  })

  it('returns the id from the edit form hidden field', () => {
    const id = '11111111-1111-1111-1111-111111111111'
    const parsed = parseStaffForm(form({ name: 'دکتر محمدی', id }))
    expect(parsed.id).toBe(id)
  })

  it('rejects a malformed id with a FormError before it reaches the database', () => {
    expect(() => parseStaffForm(form({ name: 'دکتر محمدی', id: 'not-a-uuid' })))
      .toThrow(FormError)
    expect(() => parseStaffForm(form({ name: 'دکتر محمدی', id: 'not-a-uuid' })))
      .toThrow('پرسنل پیدا نشد')
  })
})

describe('saveStaffServicesAction', () => {
  let ctx: Awaited<ReturnType<typeof createTestDb>>
  beforeAll(async () => { ctx = await createTestDb() })
  afterAll(async () => { await ctx.close() })
  beforeEach(async () => { await ctx.reset() })

  // The action RETURNS its refusal — a thrown message is redacted to a
  // digest in a production build — so every case below asserts on the
  // resolved value, exactly like the other *-actions test files.
  it('rejects a malformed staff id with a FormError-level message', async () => {
    await expect(saveStaffServicesAction(ctx.db, 'not-a-uuid', []))
      .resolves.toEqual({ error: 'پرسنل پیدا نشد' })
  })

  it('rejects a nil-uuid service id via the repo sanitiser, never leaking the query', async () => {
    const s = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const result = await saveStaffServicesAction(
      ctx.db, s.id, ['00000000-0000-0000-0000-000000000000'],
    )
    expect(result).toEqual({ error: 'خدمت پیدا نشد' })
    expect(JSON.stringify(result)).not.toContain('Failed query')
  })

  it('rejects more than the allowed number of service ids', async () => {
    const s = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const ids = Array.from(
      { length: STAFF_SERVICE_IDS_MAX + 1 },
      (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    )
    await expect(saveStaffServicesAction(ctx.db, s.id, ids)).resolves.toEqual({
      error: 'تعداد سرویس‌های انتخاب‌شده بیش از حد مجاز است',
    })
  })

  it('saves a valid set', async () => {
    const s = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const svc = await createService(ctx.db, {
      name: 'ویزیت', slug: 'vizit-save', durationMinutes: 20, priceToman: 1,
    })
    await expect(saveStaffServicesAction(ctx.db, s.id, [svc.id])).resolves.toEqual({ ok: true })
  })
})
