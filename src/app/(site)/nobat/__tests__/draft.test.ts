import { describe, it, expect } from 'vitest'
import { DRAFT_KEY, DRAFT_TTL_MS, readDraft, writeDraft, clearDraft, type Store } from '../draft'

function memory(initial: Record<string, string> = {}): Store & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = v },
    removeItem: (k) => { delete data[k] },
  }
}

const NOW = 1_789_000_000_000
const good = { serviceSlug: 'endolift', staffId: null, dateJalali: '1405-06-22', startMinutes: null, step: 2 as const }

describe('readDraft', () => {
  it('returns null when the key is absent', () => {
    expect(readDraft(memory(), NOW)).toBeNull()
  })

  it('round-trips what writeDraft stored', () => {
    const s = memory()
    writeDraft(s, good, NOW)
    expect(readDraft(s, NOW)).toEqual({ v: 1, ...good, savedAt: NOW })
    // Also test with a valid UUID staffId
    const withStaffId = { ...good, staffId: '3f2504e0-4f89-11d3-9a0c-0305e82c3301' }
    const s2 = memory()
    writeDraft(s2, withStaffId, NOW)
    expect(readDraft(s2, NOW)).toEqual({ v: 1, ...withStaffId, savedAt: NOW })
  })

  it('discards invalid JSON silently and removes it', () => {
    const s = memory({ [DRAFT_KEY]: '{not json' })
    expect(readDraft(s, NOW)).toBeNull()
    expect(s.data[DRAFT_KEY]).toBeUndefined()
  })

  it('discards a different version', () => {
    const s = memory({ [DRAFT_KEY]: JSON.stringify({ v: 2, ...good, savedAt: NOW }) })
    expect(readDraft(s, NOW)).toBeNull()
  })

  it('discards a draft older than 24 hours, keeps one exactly 24 hours old', () => {
    const fresh = memory({ [DRAFT_KEY]: JSON.stringify({ v: 1, ...good, savedAt: NOW - DRAFT_TTL_MS }) })
    expect(readDraft(fresh, NOW)).not.toBeNull()
    const stale = memory({ [DRAFT_KEY]: JSON.stringify({ v: 1, ...good, savedAt: NOW - DRAFT_TTL_MS - 1 }) })
    expect(readDraft(stale, NOW)).toBeNull()
    expect(stale.data[DRAFT_KEY]).toBeUndefined()
  })

  it('discards a draft whose fields have the wrong shape', () => {
    const bad = [
      { v: 1, ...good, serviceSlug: 'Bad Slug', savedAt: NOW },
      { v: 1, ...good, step: 4, savedAt: NOW },
      { v: 1, ...good, startMinutes: '600', savedAt: NOW },
      { v: 1, ...good, savedAt: 'now' },
      { v: 1, ...good, staffId: 42, savedAt: NOW },
      { v: 1, ...good, serviceSlug: 'a'.repeat(61), savedAt: NOW },
      { v: 1, ...good, staffId: 'not-a-uuid', savedAt: NOW },
      { v: 1, ...good, staffId: 'a'.repeat(1000), savedAt: NOW },
      'a string',
      null,
    ]
    for (const b of bad) {
      expect(readDraft(memory({ [DRAFT_KEY]: JSON.stringify(b) }), NOW)).toBeNull()
    }
  })

  it('never throws when storage itself throws (private mode, blocked site data)', () => {
    const broken: Store = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
      removeItem: () => { throw new Error('denied') },
    }
    expect(readDraft(broken, NOW)).toBeNull()
    expect(() => writeDraft(broken, good, NOW)).not.toThrow()
    expect(() => clearDraft(broken)).not.toThrow()
  })
})

describe('clearDraft', () => {
  it('removes the key', () => {
    const s = memory()
    writeDraft(s, good, NOW)
    clearDraft(s)
    expect(s.data[DRAFT_KEY]).toBeUndefined()
  })
})
