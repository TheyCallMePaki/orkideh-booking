import { toLatinDigits } from './digits'

/**
 * کد ملی — the Iranian national identity number.
 *
 * Ten digits where the last is a checksum over the first nine, weighted 10..2.
 * Validating by checksum rather than by length does two jobs: it catches the
 * transposition the منشی makes while a patient reads the number down the
 * phone, and it stops an invented number entering a health record.
 *
 * The repdigit guard is NOT redundant with the checksum. `1111111111` satisfies
 * the arithmetic cleanly — weighted sum 54, 54 % 11 = 10, 11 - 10 = 1, and the
 * tenth digit is 1. Every repdigit has to be refused explicitly.
 *
 * This value is never logged, never put in a URL, and never used as a
 * credential. It is a search key for staff and nothing else.
 */
export function normalizeNationalId(raw: string): string {
  return toLatinDigits(raw).replace(/[\s-]/g, '')
}

export function isValidNationalId(raw: string): boolean {
  const id = normalizeNationalId(raw)
  if (!/^\d{10}$/.test(id)) return false
  if (/^(\d)\1{9}$/.test(id)) return false

  let sum = 0
  for (let i = 0; i < 9; i++) sum += Number(id[i]) * (10 - i)

  const remainder = sum % 11
  const check = Number(id[9])
  return remainder < 2 ? check === remainder : check === 11 - remainder
}
