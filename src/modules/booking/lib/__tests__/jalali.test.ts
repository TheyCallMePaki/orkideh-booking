import { describe, it, expect } from 'vitest'
import {
  parseJalaliInput, jalaliDayToUtc, utcToJalaliDay, formatJalali,
  addJalaliDays, weekdayOf, jalaliToISO, monthLength, sameDay,
} from '../jalali'

const TZ = 'Asia/Tehran'

describe('parseJalaliInput', () => {
  it('parses a plain YYYY/MM/DD string', () => {
    expect(parseJalaliInput('1405/06/19')).toEqual({ jy: 1405, jm: 6, jd: 19 })
  })

  it('accepts a dash separator', () => {
    expect(parseJalaliInput('1405-06-19')).toEqual({ jy: 1405, jm: 6, jd: 19 })
  })

  it('accepts Persian digits', () => {
    expect(parseJalaliInput('۱۴۰۵/۰۶/۱۹')).toEqual({ jy: 1405, jm: 6, jd: 19 })
  })

  it('accepts a single-digit month and day', () => {
    expect(parseJalaliInput('1405/6/9')).toEqual({ jy: 1405, jm: 6, jd: 9 })
  })

  it('rejects month 13', () => {
    expect(parseJalaliInput('1405/13/01')).toBeNull()
  })

  it('rejects the 31st of Shahrivar in a non-leap year', () => {
    // 1405 is not a leap year — verified against jalaali-js's isLeapJalaaliYear,
    // so Esfand 1405 has 29 days and Shahrivar (month 6) never has 31.
    expect(parseJalaliInput('1405/12/31')).toBeNull()
  })

  it('rejects garbage', () => {
    expect(parseJalaliInput('not a date')).toBeNull()
    expect(parseJalaliInput('')).toBeNull()
  })
})

describe('jalaliDayToUtc', () => {
  it('converts a Jalali day to midnight in the business zone, as UTC', () => {
    const at = jalaliDayToUtc({ jy: 1405, jm: 6, jd: 19 }, TZ)
    expect(at.toISOString()).toBe('2026-09-09T20:30:00.000Z')
  })
})

describe('utcToJalaliDay', () => {
  it('round-trips back to the same Jalali day', () => {
    const day = { jy: 1405, jm: 6, jd: 19 }
    const at = jalaliDayToUtc(day, TZ)
    expect(utcToJalaliDay(at, TZ)).toEqual(day)
  })

  it('round-trips a moment near the end of the day', () => {
    const day = { jy: 1405, jm: 6, jd: 19 }
    const at = jalaliDayToUtc(day, TZ)
    const almostNextDay = new Date(at.getTime() + 24 * 60 * 60 * 1000 - 1)
    expect(utcToJalaliDay(almostNextDay, TZ)).toEqual(day)
  })
})

describe('formatJalali', () => {
  it('zero-pads month and day with Latin digits', () => {
    expect(formatJalali({ jy: 1405, jm: 6, jd: 19 })).toBe('1405/06/19')
    expect(formatJalali({ jy: 1405, jm: 1, jd: 1 })).toBe('1405/01/01')
  })
})

describe('calendar arithmetic', () => {
  it('adds days across a month boundary', () => {
    expect(addJalaliDays({ jy: 1405, jm: 6, jd: 30 }, 2)).toEqual({ jy: 1405, jm: 7, jd: 1 })
  })

  it('adds days across Esfand into the next year', () => {
    // 1405 is not a leap year: Esfand has 29 days.
    expect(addJalaliDays({ jy: 1405, jm: 12, jd: 29 }, 1)).toEqual({ jy: 1406, jm: 1, jd: 1 })
  })

  it('subtracts', () => {
    expect(addJalaliDays({ jy: 1405, jm: 7, jd: 1 }, -1)).toEqual({ jy: 1405, jm: 6, jd: 31 })
  })

  it('gives the Gregorian ISO date', () => {
    expect(jalaliToISO({ jy: 1405, jm: 6, jd: 20 })).toBe('2026-09-11')
  })

  it('gives the weekday in storage numbering (0 = Sunday)', () => {
    // 1405/06/20 = 2026-09-11, a Friday.
    expect(weekdayOf({ jy: 1405, jm: 6, jd: 20 })).toBe(5)
    expect(weekdayOf({ jy: 1405, jm: 6, jd: 21 })).toBe(6)  // Saturday
  })

  it('knows the month lengths', () => {
    expect(monthLength(1405, 1)).toBe(31)
    expect(monthLength(1405, 7)).toBe(30)
    expect(monthLength(1405, 12)).toBe(29)
    expect(monthLength(1403, 12)).toBe(30)  // leap
  })

  it('compares days by value', () => {
    expect(sameDay({ jy: 1405, jm: 6, jd: 20 }, { jy: 1405, jm: 6, jd: 20 })).toBe(true)
    expect(sameDay({ jy: 1405, jm: 6, jd: 20 }, { jy: 1405, jm: 6, jd: 21 })).toBe(false)
  })
})
