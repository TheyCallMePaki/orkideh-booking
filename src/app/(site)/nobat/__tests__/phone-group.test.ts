import { describe, expect, it } from 'vitest'
import { editPhone, groupPhone } from '../phone-group'

describe('groupPhone', () => {
  it.each([
    ['9', '9'],
    ['912', '912'],
    ['9123', '912 3'],
    ['912345', '912 345'],
    ['9123456', '912 345 6'],
    ['9123456789', '912 345 6789'],
    ['912 345 6789', '912 345 6789'],
    ['912 34', '912 34'],
    ['۹۱۲۳۴۵۶۷۸۹', '912 345 6789'],
    ['٩١٢٣٤٥٦٧٨٩', '912 345 6789'],
  ])('groups %s as %s, three · three · four', (raw, grouped) => {
    expect(groupPhone(raw)).toBe(grouped)
  })

  it.each([
    ['0', ''],
    ['09', '9'],
    ['09123456789', '912 345 6789'],
    ['0912 345 6789', '912 345 6789'],
    ['۰۹۱۲۳۴۵۶۷۸۹', '912 345 6789'],
    ['+98', ''],
    ['+989123456789', '912 345 6789'],
    ['+98 912 345 6789', '912 345 6789'],
    ['+98 0912 345 6789', '912 345 6789'],
    ['00989123456789', '912 345 6789'],
    ['989123456789', '912 345 6789'],
  ])('drops what the fixed +98 already says: %s becomes %s', (raw, grouped) => {
    expect(groupPhone(raw)).toBe(grouped)
  })

  it.each(['', '+', '+9', '812', '91234567890', '091234567890', '0912 خونه'])(
    'leaves %s exactly as typed, for the server to normalise or refuse',
    (raw) => {
      expect(groupPhone(raw)).toBe(raw)
    },
  )
})

describe('editPhone', () => {
  it('groups as the digits are typed and keeps the caret after the last one', () => {
    expect(editPhone('912', '9123', 4)).toEqual({ value: '912 3', caret: 5 })
    expect(editPhone('912 345', '912 3456', 8)).toEqual({ value: '912 345 6', caret: 9 })
  })

  it('drops the habit 0 and keeps the caret after the same digits', () => {
    expect(editPhone('', '0', 1)).toEqual({ value: '', caret: 0 })
    expect(editPhone('', '09', 2)).toEqual({ value: '9', caret: 1 })
  })

  it('keeps the caret where a digit was typed in the middle', () => {
    // A 0 typed after «91»: the groups move, the caret stays right after the 0.
    expect(editPhone('912 345 678', '9102 345 678', 3)).toEqual({ value: '910 234 5678', caret: 3 })
  })

  it('puts the caret at the end of a pasted full number, prefix dropped', () => {
    expect(editPhone('', '+98 912 345 6789', 16)).toEqual({ value: '912 345 6789', caret: 12 })
    expect(editPhone('', '989123456789', 12)).toEqual({ value: '912 345 6789', caret: 12 })
  })

  it('deletes the digit before a space with one backspace, instead of stepping over the space', () => {
    // Caret right after the first space (index 4); backspace removes the space at index 3.
    expect(editPhone('912 345 6789', '912345 6789', 3)).toEqual({ value: '913 456 789', caret: 2 })
    // After the second space.
    expect(editPhone('912 345 6789', '912 3456789', 7)).toEqual({ value: '912 346 789', caret: 6 })
  })

  it('deletes the digit after a space with the Delete key', () => {
    expect(editPhone('912 345 6789', '912345 6789', 3, true)).toEqual({ value: '912 456 789', caret: 3 })
  })

  it('deletes normally from the end, one digit per press', () => {
    expect(editPhone('912 3', '912 ', 4)).toEqual({ value: '912', caret: 3 })
    expect(editPhone('912', '91', 2)).toEqual({ value: '91', caret: 2 })
  })

  it('leaves anything that is not a number exactly as typed, caret untouched', () => {
    expect(editPhone('912', '912خ', 4)).toEqual({ value: '912خ', caret: 4 })
    // A backspace after a space in free text removes only the space.
    expect(editPhone('0912 خونه', '0912خونه', 4)).toEqual({ value: '0912خونه', caret: 4 })
  })
})
