import { describe, it, expect } from 'vitest'
import { parseWeekForm, WEEK_ORDER, WEEKDAY_LABELS } from '@/app/admin/hours/parse-week'
import { FormError } from '@/lib/admin-forms'

function form(pairs: Array<[string, string]>) {
  const fd = new FormData()
  for (const [k, v] of pairs) fd.append(k, v)
  return fd
}

describe('parseWeekForm', () => {
  it('reads one shift per enabled day and ignores disabled days', () => {
    const rows = parseWeekForm(
      form([
        ['enabled', '6'],
        ['start-6', '09:00'], ['end-6', '13:00'],
        ['start-0', '10:00'], ['end-0', '14:00'],
      ]),
    )
    expect(rows).toEqual([{ weekday: 6, start: '09:00', end: '13:00' }])
  })

  it('reads a split shift as two rows on the same day', () => {
    const rows = parseWeekForm(
      form([
        ['enabled', '6'],
        ['start-6', '09:00'], ['end-6', '13:00'],
        ['start-6', '16:00'], ['end-6', '20:00'],
      ]),
    )
    expect(rows).toHaveLength(2)
    expect(rows[1]).toEqual({ weekday: 6, start: '16:00', end: '20:00' })
  })

  // A FormError, not parseHm's own Error: only a FormError is shown by
  // `asActionState`, and parseHm's message interpolates the typed value.
  it('rejects a malformed time with a FormError before it reaches the database', () => {
    const bad = form([['enabled', '6'], ['start-6', '9'], ['end-6', '13:00']])
    expect(() => parseWeekForm(bad)).toThrow(FormError)
    expect(() => parseWeekForm(bad)).toThrow(/زمان نامعتبر است/)
  })

  it.each(['25:00', '09:60', '9', '0900', 'abc'])('refuses %s as an end time', (raw) => {
    const bad = form([['enabled', '6'], ['start-6', '09:00'], ['end-6', raw]])
    expect(() => parseWeekForm(bad)).toThrow(FormError)
    expect(() => parseWeekForm(bad)).toThrow('زمان نامعتبر است — ساعت‌های شنبه باید مثل 09:00 باشه')
  })

  it('never puts a Persian digit or the typed value in the message', () => {
    let message = ''
    try {
      parseWeekForm(form([['enabled', '0'], ['start-0', '۹۹:۹۹'], ['end-0', '13:00']]))
    } catch (e) {
      message = (e as Error).message
    }
    expect(message).not.toBe('')
    expect(message).not.toMatch(/[۰-۹٠-٩]/)
    expect(message).not.toContain('99')
  })

  it('accepts Persian digits in a time', () => {
    const rows = parseWeekForm(
      form([['enabled', '6'], ['start-6', '۹:۳۰'], ['end-6', '۱۳:۰۰']]),
    )
    expect(rows).toEqual([{ weekday: 6, start: '09:30', end: '13:00' }])
  })

  it('rejects an end that is not after the start, before it reaches the database', () => {
    const bad = form([['enabled', '6'], ['start-6', '17:00'], ['end-6', '09:00']])
    expect(() => parseWeekForm(bad)).toThrow(FormError)
    expect(() => parseWeekForm(bad)).toThrow('پایان شیفت باید بعد از شروع آن باشد')
  })

  it('rejects an end equal to the start', () => {
    const bad = form([['enabled', '6'], ['start-6', '09:00'], ['end-6', '09:00']])
    expect(() => parseWeekForm(bad)).toThrow('پایان شیفت باید بعد از شروع آن باشد')
  })

  it('accepts a single-digit hour', () => {
    const rows = parseWeekForm(
      form([['enabled', '6'], ['start-6', '9:30'], ['end-6', '13:00']]),
    )
    expect(rows).toEqual([{ weekday: 6, start: '09:30', end: '13:00' }])
  })
})

describe('week ordering', () => {
  it('starts the week on Saturday for an Iranian clinic', () => {
    expect(WEEK_ORDER).toEqual([6, 0, 1, 2, 3, 4, 5])
    expect(WEEKDAY_LABELS[6]).toBe('شنبه')
    expect(WEEKDAY_LABELS[5]).toBe('جمعه')
  })
})
