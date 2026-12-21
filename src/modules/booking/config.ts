/** The single tenant's row id. Fixed, so no lookup is ever ambiguous. */
export const BUSINESS_ID = '00000000-0000-0000-0000-000000000001'

export type BusinessSettings = {
  /** Grid the booking page offers slots on, in minutes. */
  slotStepMinutes: number
  /** How soon before a slot booking closes. 120 = no booking inside two hours. */
  minNoticeMinutes: number
  /** How far ahead the calendar opens. */
  maxHorizonDays: number
  /**
   * Minutes before the appointment to send each patient reminder. Empty disables them.
   * Default is 24 hours and 2 hours. The admin is never texted — staff see upcoming
   * appointments in the admin panel instead.
   */
  reminders: number[]
  /**
   * How much of the price is taken at booking, as a percent.
   *
   * Payment is never optional — a slot is confirmed by a verified payment and by
   * nothing else — so this tunes the AMOUNT, not whether there is a checkout.
   * 100 charges the full price; 20-30 holds the slot just as well and more people
   * finish the gateway.
   */
  depositPercent: number
  currency: 'IRT'
  /** How a booking reaches `confirmed`. See {@link PaymentMode}. */
  paymentMode: PaymentMode

  /**
   * OTP. With no deposit at launch, the code is the only thing standing between
   * the calendar and a stranger — so the attempt cap and the two rate limits below
   * are the guard, and the hash is just hygiene (a 6-digit space is small).
   */
  /** How long a code stays valid. */
  otpTtlMinutes: number
  /** Wrong guesses allowed on one code before it is dead. */
  otpMaxAttempts: number
  /** Per recipient: no second code inside this many seconds of the last. */
  otpCooldownSeconds: number
  /**
   * Global: codes sent per business-timezone day, all recipients. SMS costs real
   * money and a flood here empties the credit — this is the ceiling on that bill.
   */
  otpDailyCeiling: number

  /**
   * Per recipient: codes sent per business-timezone day. Stops one number being sent code after
   * code, which costs SMS credit and harasses whoever owns it. 30 for a patient (Iliya,
   * 2026-10-03); the admin login's own is 10 (auth/limits.ts).
   */
  otpPerPhoneDailyCap: number

  /**
   * Booking limits, keyed on the verified phone — never on IP, which CGNAT makes
   * useless in Iran. Two limits because they stop different things: the cooldown
   * stops rapid-fire spam, the active cap stops slow, quiet calendar hoarding.
   */
  /** One booking per phone inside this many minutes. */
  bookingCooldownMinutes: number
  /**
   * Future active appointments one phone may hold, across every service. A
   * per-service cap (`services.max_active_per_phone`) tightens this for the cheap
   * entry point — مشاوره — without touching treatments.
   */
  maxActivePerPhone: number
}

/**
 * How a booking reaches `confirmed`.
 *
 * `none`  — the booking confirms on OTP alone and all money is taken at the
 *           clinic's POS. This is what ships, and it will ship for months:
 *           the gateway needs Enamad, and Enamad needs a live site.
 * `deposit` — phase 3. A held slot confirms only on a verified payment.
 *
 * This exists in phase 1 with nothing reading it yet, so that turning the
 * gateway on later is a settings change and not a migration.
 */
export type PaymentMode = 'none' | 'deposit'

export const DEFAULT_SETTINGS: BusinessSettings = {
  slotStepMinutes: 15,
  minNoticeMinutes: 120,
  maxHorizonDays: 60,
  reminders: [1440, 120],
  depositPercent: 100,
  currency: 'IRT',
  paymentMode: 'none' as PaymentMode,
  otpTtlMinutes: 5,
  otpMaxAttempts: 5,
  otpCooldownSeconds: 60,
  otpDailyCeiling: 500,
  otpPerPhoneDailyCap: 30,
  bookingCooldownMinutes: 30,
  maxActivePerPhone: 3,
}
