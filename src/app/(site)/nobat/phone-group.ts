import { toLatinDigits } from '@/modules/booking/lib/digits'

/**
 * The part of a mobile number the field holds, after the fixed `+98` drawn before it: `9` and up
 * to nine more digits, or null when the typed text is not one on its way. What the `+98` already
 * says is dropped: `+98`, `0098`, a whole `98…` number, and the `0` typed out of habit.
 */
function national(typed: string): string | null {
  let n = toLatinDigits(typed).replace(/\s/g, '')
  if (n.startsWith('+98')) n = n.slice(3)
  else if (n.startsWith('0098')) n = n.slice(4)
  else if (/^98\d{10}$/.test(n)) n = n.slice(2)
  if (n.startsWith('0')) n = n.slice(1)
  return /^(?:9\d{0,9})?$/.test(n) ? n : null
}

/**
 * The typed phone as the field shows it after its `+98`, `912 345 6789`, in Latin digits.
 * Anything that is not a mobile number on its way (a digit too many, a stray letter) is returned
 * exactly as typed: the server normalises it or refuses it, and a field that rewrote it would hide
 * what the person actually entered.
 */
export function groupPhone(raw: string): string {
  const n = national(raw)
  if (n === null) return raw
  return [n.slice(0, 3), n.slice(3, 6), n.slice(6)].filter(Boolean).join(' ')
}

/** Where the caret goes in `grouped` so that `typed` digits sit before it. */
function caretAt(grouped: string, typed: number): number {
  if (typed <= 0) return 0
  let seen = 0
  for (let i = 0; i < grouped.length; i++) {
    if (grouped[i] !== ' ' && ++seen === typed) return i + 1
  }
  return grouped.length
}

/**
 * One edit of the phone field: `prev` was its value, `value` and `caret` are what the browser made
 * of the keystroke. Returns the grouped value and where the caret goes. A delete that removed only
 * a group's space (the caret sat beside it) also removes the digit on the far side of the space,
 * so every press deletes something; `forward` is the Delete key.
 */
export function editPhone(prev: string, value: string, caret: number, forward = false): { value: string; caret: number } {
  const removedSpace =
    /^[\d ]+$/.test(prev) && prev[caret] === ' ' && prev.slice(0, caret) + prev.slice(caret + 1) === value
  if (removedSpace && forward) value = value.slice(0, caret) + value.slice(caret + 1)
  else if (removedSpace && caret > 0) {
    value = value.slice(0, caret - 1) + value.slice(caret)
    caret -= 1
  }
  const grouped = groupPhone(value)
  if (grouped === value) return { value, caret }
  // Digits after the caret are never part of a dropped prefix, so count from the end.
  const after = toLatinDigits(value.slice(caret)).replace(/\D/g, '').length
  return { value: grouped, caret: caretAt(grouped, grouped.replace(/ /g, '').length - after) }
}

/** The number as the code step echoes it: `+98 912 345 6789` when it is a whole one, else its digits. */
export function echoPhone(phone: string): string {
  const grouped = groupPhone(phone)
  return /^9\d\d \d{3} \d{4}$/.test(grouped) ? `+98 ${grouped}` : toLatinDigits(phone).replace(/[^\d+]/g, '')
}
