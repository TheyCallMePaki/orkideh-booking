import type { OtpSettings } from '../otp/challenge'

/**
 * The admin login's limits (spec 4b §4.6). Constants in code, never panel settings, so that
 * nobody inside the panel can loosen them. `limits.test.ts` pins every value.
 */
export const ADMIN_LIMITS = {
  codeTtlMinutes: 5,
  guessesPerCode: 5,
  cooldownSeconds: 60,
  codesPerNumberPerDay: 10,
  codesPerDaySiteWide: 50,
  lockoutFailures: 5,
  lockoutWindowMinutes: 15,
  lockMinutes: 15,
  sessionHours: 12,
  replyFloorMs: 500,
  /** The device cookie (spec 4b §4.2): known for 180 days from the last login on that browser. */
  deviceCookieDays: 180,
  /** Staff tokens one browser's device cookie holds: the shared clinic PC. */
  deviceTokensPerBrowser: 5,
  /** The code-request log (spec 4b §3.1): rows a day before the rest is only counted, and its life. */
  codeLogRowsPerDay: 500,
  codeLogRetentionDays: 30,
} as const

/** The same limits in the shape `issueChallenge` takes. */
export const ADMIN_OTP_SETTINGS: OtpSettings = {
  otpTtlMinutes: ADMIN_LIMITS.codeTtlMinutes,
  otpMaxAttempts: ADMIN_LIMITS.guessesPerCode,
  otpCooldownSeconds: ADMIN_LIMITS.cooldownSeconds,
  otpDailyCeiling: ADMIN_LIMITS.codesPerDaySiteWide,
  otpPerPhoneDailyCap: ADMIN_LIMITS.codesPerNumberPerDay,
}
