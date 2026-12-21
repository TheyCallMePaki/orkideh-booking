import { toLatinDigits } from './digits'

export function normalizePhone(input: string): string | null {
  let n = toLatinDigits(input).replace(/[^\d+]/g, '')

  if (n.startsWith('00')) n = n.slice(2)
  else if (n.startsWith('+')) n = n.slice(1)

  if (n.startsWith('98')) n = n.slice(2)
  else if (n.startsWith('0')) n = n.slice(1)

  if (!/^9\d{9}$/.test(n)) return null
  return `+98${n}`
}
