import { describe, it, expect } from 'vitest'
import { ADMIN_LIMITS, ADMIN_OTP_SETTINGS } from '../limits'

// Spec 4b §4.6. A change here loosens the panel's door; it needs Iliya's word, not a refactor.
describe('the admin limits', () => {
  it('are the spec values', () => {
    expect(ADMIN_LIMITS).toEqual({
      codeTtlMinutes: 5, guessesPerCode: 5, cooldownSeconds: 60, codesPerNumberPerDay: 10,
      codesPerDaySiteWide: 50, lockoutFailures: 5, lockoutWindowMinutes: 15, lockMinutes: 15,
      sessionHours: 12, replyFloorMs: 500,
      deviceCookieDays: 180, deviceTokensPerBrowser: 5, codeLogRowsPerDay: 500, codeLogRetentionDays: 30,
    })
    expect(ADMIN_OTP_SETTINGS).toEqual({
      otpTtlMinutes: 5, otpMaxAttempts: 5, otpCooldownSeconds: 60, otpDailyCeiling: 50, otpPerPhoneDailyCap: 10,
    })
  })
})
