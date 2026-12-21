import { describe, it, expect } from 'vitest'
import { parseTimeOffForm } from '@/app/admin/hours/parse-time-off'
import { FormError } from '@/lib/admin-forms'

const TZ = 'Asia/Tehran'
const STAFF_ID = '11111111-1111-1111-1111-111111111111'

function form(entries: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(entries)) fd.set(k, v)
  return fd
}

// The parser throws; the action turns that into `{ error }`. Every refusal
// here is asserted to be a FormError — the one class `asActionState` shows.
describe('parseTimeOffForm', () => {
  it('refuses with a FormError, never a plain Error', () => {
    const cases: Record<string, string>[] = [
      { staffId: 'not-a-uuid', startsAt: '1405/06/19', endsAt: '1405/06/21' },
      { staffId: STAFF_ID, startsAt: '1405/13/01', endsAt: '1405/06/21' },
      { staffId: STAFF_ID, startsAt: '1405/06/21', endsAt: '1405/06/19' },
      { staffId: STAFF_ID, startsAt: '1405/06/19', endsAt: '1405/06/21', reason: 'x'.repeat(201) },
    ]
    for (const c of cases) {
      expect(() => parseTimeOffForm(form(c), TZ), JSON.stringify(c)).toThrow(FormError)
    }
  })

  it('parses a normal multi-day range, end exclusive of the day after', () => {
    const input = parseTimeOffForm(
      form({ staffId: STAFF_ID, startsAt: '1405/06/19', endsAt: '1405/06/21' }),
      TZ,
    )
    expect(input.staffId).toBe(STAFF_ID)
    expect(input.startsAt.toISOString()).toBe('2026-09-09T20:30:00.000Z')
    // Inclusive of the end date: the boundary is midnight after 06/21, i.e. 06/22.
    expect(input.endsAt.toISOString()).toBe('2026-09-12T20:30:00.000Z')
  })

  it('treats the same start and end date as one full day off', () => {
    const input = parseTimeOffForm(
      form({ staffId: STAFF_ID, startsAt: '1405/06/19', endsAt: '1405/06/19' }),
      TZ,
    )
    expect(input.startsAt.toISOString()).toBe('2026-09-09T20:30:00.000Z')
    expect(input.endsAt.toISOString()).toBe('2026-09-10T20:30:00.000Z')
    expect(input.endsAt.getTime() - input.startsAt.getTime()).toBe(24 * 60 * 60 * 1000)
  })

  it('rejects an end day before the start day', () => {
    expect(() =>
      parseTimeOffForm(
        form({ staffId: STAFF_ID, startsAt: '1405/06/21', endsAt: '1405/06/19' }),
        TZ,
      ),
    ).toThrow('پایان باید بعد از شروع باشد')
  })

  it('accepts Persian digits in both dates', () => {
    const input = parseTimeOffForm(
      form({ staffId: STAFF_ID, startsAt: '۱۴۰۵/۰۶/۱۹', endsAt: '۱۴۰۵/۰۶/۲۱' }),
      TZ,
    )
    expect(input.startsAt.toISOString()).toBe('2026-09-09T20:30:00.000Z')
    expect(input.endsAt.toISOString()).toBe('2026-09-12T20:30:00.000Z')
  })

  it('rejects a malformed date', () => {
    expect(() =>
      parseTimeOffForm(
        form({ staffId: STAFF_ID, startsAt: '1405/13/01', endsAt: '1405/06/21' }),
        TZ,
      ),
    ).toThrow('تاریخ نامعتبر است')
  })

  it('rejects a reason longer than 200 characters', () => {
    expect(() =>
      parseTimeOffForm(
        form({
          staffId: STAFF_ID, startsAt: '1405/06/19', endsAt: '1405/06/21', reason: 'x'.repeat(201),
        }),
        TZ,
      ),
    ).toThrow('متن طولانی‌تر از حد مجاز است')
  })

  it('rejects a malformed staffId before it reaches the database', () => {
    expect(() =>
      parseTimeOffForm(
        form({ staffId: 'not-a-uuid', startsAt: '1405/06/19', endsAt: '1405/06/21' }),
        TZ,
      ),
    ).toThrow('پرسنل پیدا نشد')
  })

  it('trims a short reason and keeps it', () => {
    const input = parseTimeOffForm(
      form({
        staffId: STAFF_ID, startsAt: '1405/06/19', endsAt: '1405/06/21', reason: '  مرخصی استعلاجی  ',
      }),
      TZ,
    )
    expect(input.reason).toBe('مرخصی استعلاجی')
  })

  it('leaves reason undefined when blank', () => {
    const input = parseTimeOffForm(
      form({ staffId: STAFF_ID, startsAt: '1405/06/19', endsAt: '1405/06/21' }),
      TZ,
    )
    expect(input.reason).toBeUndefined()
  })
})
