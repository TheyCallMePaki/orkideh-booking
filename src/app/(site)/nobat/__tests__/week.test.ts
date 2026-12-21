import { describe, it, expect } from 'vitest'
import { WEEKDAY_NAMES_FA } from '@/modules/booking/lib/jalali'
import { columnOf, openColumns, openingRow, weekRows } from '../week'

// 1405/06/01 = 2026-08-23, a Sunday · 1405/06/21 = 2026-09-12, a Saturday · 1405/06/27, a Friday.
const freeFrom = (from: number, except: number[] = []) => (jd: number) => (jd >= from && !except.includes(jd) ? 3 : 0)

describe('columnOf', () => {
  it('counts the week from Saturday', () => {
    expect(columnOf(1405, 6, 1)).toBe(1)
    expect(columnOf(1405, 6, 21)).toBe(0)
    expect(columnOf(1405, 6, 27)).toBe(6)
    expect(WEEKDAY_NAMES_FA[columnOf(1405, 6, 22)]).toBe('یکشنبه')
  })
})

describe('weekRows', () => {
  it('lays the month out Saturday-first with blanks at both ends', () => {
    const rows = weekRows(1405, 6)
    expect(rows).toHaveLength(5)
    expect(rows[0]).toEqual([null, 1, 2, 3, 4, 5, 6])
    expect(rows[3]).toEqual([21, 22, 23, 24, 25, 26, 27])
    expect(rows[4]).toEqual([28, 29, 30, 31, null, null, null])
  })
})

describe('openingRow', () => {
  const rows = weekRows(1405, 6)
  it('opens on the chosen day\'s week', () => expect(openingRow(rows, 9, freeFrom(21))).toBe(1))
  it('else on the week of the first free day', () => expect(openingRow(rows, null, freeFrom(21))).toBe(3))
  it('else on the first week', () => expect(openingRow(rows, null, () => 0)).toBe(0))
})

describe('openColumns', () => {
  it('drops the weekday with nothing free all month — the clinic\'s closed day', () => {
    expect(openColumns(1405, 6, freeFrom(21, [27]))).toEqual([0, 1, 2, 3, 4, 5])
  })
  it('keeps all seven when fewer than five weekdays have anything', () => {
    expect(openColumns(1405, 6, (jd) => (jd === 22 ? 1 : 0))).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(openColumns(1405, 6, () => 0)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
})
