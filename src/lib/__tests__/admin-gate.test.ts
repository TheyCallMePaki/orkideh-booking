import { describe, it, expect } from 'vitest'
import { adminGateDecision } from '../admin-gate'

describe('adminGateDecision', () => {
  it('allows the panel in development, where there is no auth yet', () => {
    expect(adminGateDecision({ nodeEnv: 'development' })).toBe('allow')
    expect(adminGateDecision({ nodeEnv: 'test' })).toBe('allow')
  })

  // The whole point of the task. Phase 1 has no auth, so a production build
  // must not serve the panel at all.
  it('hides the panel in production while auth is not ready', () => {
    expect(adminGateDecision({ nodeEnv: 'production' })).toBe('not_found')
  })

  it('allows it in production once auth is ready', () => {
    expect(adminGateDecision({ nodeEnv: 'production', adminAuthReady: '1' }))
      .toBe('allow')
  })

  // Fails closed on anything it does not understand, rather than open.
  it('hides the panel when the environment is unreadable', () => {
    expect(adminGateDecision({})).toBe('not_found')
    expect(adminGateDecision({ nodeEnv: 'produciton' })).toBe('not_found')
    expect(adminGateDecision({ nodeEnv: 'production', adminAuthReady: 'true' }))
      .toBe('not_found')
    expect(adminGateDecision({ nodeEnv: 'production', adminAuthReady: 'yes' }))
      .toBe('not_found')
  })

  // adminAuthReady must be the exact string '1' — nothing that merely looks
  // truthy or numeric passes. A stray space, a leading zero, or an unset/
  // empty value are all real ways a shell or a .env loader could mangle it.
  it('pins an exact match on adminAuthReady, not anything truthy-looking', () => {
    expect(adminGateDecision({ nodeEnv: 'production', adminAuthReady: '1 ' }))
      .toBe('not_found')
    expect(adminGateDecision({ nodeEnv: 'production', adminAuthReady: '01' }))
      .toBe('not_found')
    expect(adminGateDecision({ nodeEnv: 'production', adminAuthReady: '' }))
      .toBe('not_found')
    expect(adminGateDecision({ nodeEnv: 'production', adminAuthReady: '0' }))
      .toBe('not_found')
  })

  // nodeEnv must match 'development'/'test' exactly, case-sensitively — a
  // capitalised or otherwise-mistyped value is treated as unrecognised, not
  // coerced into a known one.
  it('is case-sensitive on nodeEnv', () => {
    expect(adminGateDecision({ nodeEnv: 'Development' })).toBe('not_found')
  })

  // The brief's function checks adminAuthReady === '1' before it looks at
  // nodeEnv at all, so an explicit "auth is ready" statement wins even when
  // nodeEnv is missing entirely — pinning that ordering here.
  it('allows on adminAuthReady alone, before nodeEnv is even considered', () => {
    expect(adminGateDecision({ adminAuthReady: '1' })).toBe('allow')
  })
})
