/**
 * The patient's progress through the flow, on their own device.
 *
 * localStorage, not a server row: an anonymous visitor writing to our disk
 * is the thing Spec A refused, and nothing here is worth protecting — a
 * slug, a doctor id, a date, a start time. No name, no phone, no کد ملی.
 *
 * The chosen slot is stored so that a refresh at step ۳ can be restored, but
 * it is never trusted: the flow re-derives the day's slots from the server
 * and only keeps the stored one if it is still in the list.
 *
 * This module imports nothing. It runs in the browser and is tested with a
 * plain object standing in for `localStorage`.
 */

export const DRAFT_KEY = 'orkideh.booking.v1'
/** Matches the agreed retention rule for abandoned unverified bookings. */
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000

export type Draft = {
  v: 1
  serviceSlug: string
  staffId: string | null
  /** `1405-06-22` — the day being viewed, not a slot. */
  dateJalali: string | null
  startMinutes: number | null
  step: 1 | 2 | 3
  savedAt: number
}

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const SLUG_MAX = 60
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isDraft(x: unknown): x is Draft {
  if (typeof x !== 'object' || x === null) return false
  const d = x as Record<string, unknown>
  return d.v === 1
    && typeof d.serviceSlug === 'string' && d.serviceSlug.length <= SLUG_MAX && SLUG.test(d.serviceSlug)
    && (d.staffId === null || (typeof d.staffId === 'string' && UUID.test(d.staffId)))
    && (d.dateJalali === null || (typeof d.dateJalali === 'string' && DATE.test(d.dateJalali)))
    && (d.startMinutes === null || (typeof d.startMinutes === 'number' && Number.isInteger(d.startMinutes)))
    && (d.step === 1 || d.step === 2 || d.step === 3)
    && typeof d.savedAt === 'number' && Number.isFinite(d.savedAt)
}

/** `localStorage`, or null where merely touching it throws. Every caller handles null. */
export function safeStorage(): Store | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function readDraft(store: Store, now: number): Draft | null {
  let raw: string | null
  try {
    raw = store.getItem(DRAFT_KEY)
  } catch {
    return null
  }
  if (raw === null) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    parsed = undefined
  }
  if (isDraft(parsed) && now - parsed.savedAt <= DRAFT_TTL_MS) return parsed

  clearDraft(store)
  return null
}

export function writeDraft(store: Store, draft: Omit<Draft, 'v' | 'savedAt'>, now: number): void {
  try {
    store.setItem(DRAFT_KEY, JSON.stringify({ v: 1, ...draft, savedAt: now }))
  } catch {
    // Quota, private mode, blocked site data: the flow works without a draft.
  }
}

export function clearDraft(store: Store): void {
  try {
    store.removeItem(DRAFT_KEY)
  } catch {
    // Same as above.
  }
}
