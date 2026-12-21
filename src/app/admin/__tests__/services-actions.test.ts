import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { parseServiceForm } from '@/app/admin/services/parse-service'
import { createService, listServices } from '@/modules/booking/repo/services'
import { FormError } from '@/lib/admin-forms'

let ctx: Awaited<ReturnType<typeof createTestDb>>

beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

function form(entries: Record<string, string | undefined>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(entries)) if (v !== undefined) fd.set(k, v)
  return fd
}

describe('parseServiceForm', () => {
  // Every refusal is a FormError: that is the class `asActionState` lets
  // through to the screen. A plain Error would be shown as the generic line.
  it('refuses with a FormError, never a plain Error', () => {
    const cases: Record<string, string>[] = [
      { name: '  ' },
      { name: 'x'.repeat(121) },
      { slug: 'endo_lift' },
      { durationMinutes: '0' },
      { durationMinutes: 'abc' },
      { durationMinutes: '1441' },
      { priceToman: '-1' },
      { priceBasis: 'weird' },
      { notFor: 'x'.repeat(501) },
    ]
    for (const c of cases) {
      expect(() => parseServiceForm(
        form({ name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '1', ...c }),
      ), JSON.stringify(c)).toThrow(FormError)
    }
  })

  it('accepts Persian digits from the admin form', () => {
    const parsed = parseServiceForm(
      form({
        name: 'ویزیت', slug: 'vizit', durationMinutes: '۲۰', priceToman: '۳۰۰۰۰۰',
      }),
    )
    expect(parsed).toEqual({
      name: 'ویزیت',
      slug: 'vizit',
      durationMinutes: 20,
      priceToman: 300_000,
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      priceBasis: 'fixed',
      notFor: null,
      maxActivePerPhone: null,
    })
  })

  it('rejects a blank name', () => {
    expect(() => parseServiceForm(
      form({
        name: '  ', slug: 'vizit', durationMinutes: '20', priceToman: '1',
      }),
    )).toThrow('نام سرویس الزامیه')
  })

  it('rejects a zero duration before it reaches the database', () => {
    expect(() => parseServiceForm(
      form({
        name: 'ویزیت', slug: 'vizit', durationMinutes: '0', priceToman: '1',
      }),
    )).toThrow(/مدت/)
  })

  it('rejects a negative buffer with the negative message', () => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '1', bufferBeforeMinutes: '-5',
    }))).toThrow('«فاصله قبل از نوبت» نمی‌تونه منفی باشه')
  })

  it('rejects a non-integer buffer with its own message, not «منفی»', () => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '1', bufferAfterMinutes: '1.5',
    }))).toThrow('«فاصله بعد از نوبت» باید عدد صحیح باشه')
  })

  it('rejects a name of 121 characters, quoting the bound in Latin digits', () => {
    const long = 'x'.repeat(121)
    expect(() => parseServiceForm(
      form({
        name: long, slug: 'vizit', durationMinutes: '20', priceToman: '1',
      }),
    )).toThrow('نام سرویس خیلی طولانیه — حداکثر 120 حرف')
  })

  it('rejects a float price with the integer message', () => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '300000.5',
    }))).toThrow('«قیمت» باید عدد صحیح باشه')
  })

  // `Number('1e3')` is 1000 and `Number('0x10')` is 16 — both would have
  // slipped through a Number.isFinite check. Only plain digits are a number here.
  it.each(['1e3', '0x10', '2,0', '2 0', 'abc'])('refuses %s as a duration', (raw) => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: raw, priceToman: '1',
    }))).toThrow('«مدت زمان» باید عدد صحیح باشه')
  })

  it('refuses a blank required number with its own message', () => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '', priceToman: '1',
    }))).toThrow('«مدت زمان» الزامیه')
  })

  it('caps the duration at 1440 minutes', () => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '1441', priceToman: '1',
    }))).toThrow('«مدت زمان» نمی‌تونه بیشتر از 1440 دقیقه باشه')
    expect(parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '1440', priceToman: '1',
    })).durationMinutes).toBe(1440)
  })

  it('caps each buffer at 1440 minutes', () => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '1', bufferAfterMinutes: '2000',
    }))).toThrow('«فاصله بعد از نوبت» نمی‌تونه بیشتر از 1440 دقیقه باشه')
  })

  it('caps the price below the integer column', () => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '3000000000',
    }))).toThrow('«قیمت» خیلی بزرگه')
  })

  it('never puts a Persian digit in a message', () => {
    const cases = [
      { name: 'x'.repeat(121) },
      { notFor: 'x'.repeat(501) },
      { durationMinutes: '1441' },
    ]
    for (const c of cases) {
      let message = ''
      try {
        parseServiceForm(form({ name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '1', ...c }))
      } catch (e) {
        message = (e as Error).message
      }
      expect(message).not.toBe('')
      expect(message).not.toMatch(/[۰-۹٠-٩]/)
    }
  })

  it('normalises the slug — trims and lower-cases before validating', () => {
    const parsed = parseServiceForm(form({
      name: 'اندولیفت', slug: ' Endolift ', durationMinutes: '20', priceToman: '1',
    }))
    expect(parsed.slug).toBe('endolift')
  })

  it('rejects a malformed slug with the Persian slug-format message', () => {
    expect(() => parseServiceForm(form({
      name: 'اندولیفت', slug: 'endo_lift', durationMinutes: '20', priceToman: '1',
    }))).toThrow('نشانی صفحه فقط می‌تواند حروف انگلیسی کوچک، عدد و خط تیره باشد')
  })

  it('rejects an unknown priceBasis', () => {
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '1', priceBasis: 'weird',
    }))).toThrow('نوع قیمت نامعتبر است')
  })

  it('rejects a notFor over 500 characters, quoting the bound in Latin digits', () => {
    const long = 'x'.repeat(501)
    expect(() => parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '1', notFor: long,
    }))).toThrow('حداکثر 500 حرف')
  })

  it('turns a blank notFor into null', () => {
    const parsed = parseServiceForm(form({
      name: 'ویزیت', slug: 'vizit', durationMinutes: '20', priceToman: '1', notFor: '   ',
    }))
    expect(parsed.notFor).toBeNull()
  })

  it('reads an optional per-phone active cap, empty meaning no per-service cap', () => {
    const fd = form({
      name: 'مشاوره', slug: 'moshavere', durationMinutes: '15', priceToman: '500000',
    })
    expect(parseServiceForm(fd).maxActivePerPhone).toBeNull()

    fd.set('maxActivePerPhone', '۱')
    expect(parseServiceForm(fd).maxActivePerPhone).toBe(1)
  })

  it('refuses a zero cap — that would make the service unbookable', () => {
    const fd = form({
      name: 'مشاوره', slug: 'moshavere', durationMinutes: '15', priceToman: '500000', maxActivePerPhone: '0',
    })
    expect(() => parseServiceForm(fd)).toThrow('بزرگ‌تر از صفر')
  })
})

describe('services listing', () => {
  it('orders by name', async () => {
    await createService(ctx.db, {
      name: 'ب', slug: 'be', durationMinutes: 20, priceToman: 1,
    })
    await createService(ctx.db, {
      name: 'الف', slug: 'alef', durationMinutes: 20, priceToman: 1,
    })
    const rows = await listServices(ctx.db)
    expect(rows.map((r) => r.name)).toEqual(['الف', 'ب'])
  })
})
