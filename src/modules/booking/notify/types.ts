/**
 * Every message this module can send. Adding a kind means adding an approved
 * template at the provider, so the list is deliberately closed.
 */
export type NotificationKind =
  | 'otp'
  | 'booking_confirmed'
  | 'reminder_24h'
  | 'reminder_2h'
  | 'booking_cancelled'

/**
 * A message as template + params, never as assembled text.
 *
 * Iranian service lines (Kavenegar verify/lookup, SMS.ir templates) deliver only
 * pre-approved templates with token substitution. A `send(to, text)` API cannot be
 * delivered on one, and free-form text on an advertising line is silently dropped
 * for any patient who has blacklisted advertising SMS. So the shape is fixed here,
 * before a provider exists, and no provider can widen it later.
 */
export interface Notification {
  to: string // E.164, always +98…
  kind: NotificationKind
  params: Record<string, string>
}

export interface Notifier {
  send(n: Notification): Promise<void>
}
