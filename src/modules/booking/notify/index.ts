import { NoneNotifier } from './none'
import { ConsoleNotifier } from './console'
import type { Notifier } from './types'

export type { Notifier, Notification, NotificationKind } from './types'
export { NoneNotifier, ConsoleNotifier }
export { RecordingNotifier } from './recording'

/**
 * Defaults to `none`, so a fresh deploy with no SMS account works rather than
 * crashing. Phase 4 adds a 'kavenegar' branch here and nothing else changes.
 */
export function getNotifier(): Notifier {
  switch (process.env.NOTIFY_PROVIDER) {
    case 'console':
      // ConsoleNotifier prints the live OTP code in plain text — that's its
      // whole purpose in dev (a developer with no SMS account still sees the
      // code), which is exactly why it cannot be reachable in production.
      if (process.env.NODE_ENV === 'production') {
        throw new Error('NOTIFY_PROVIDER=console is not allowed in production')
      }
      return new ConsoleNotifier()
    case 'none':
    case undefined:
      return new NoneNotifier()
    default:
      throw new Error(`unknown NOTIFY_PROVIDER: ${process.env.NOTIFY_PROVIDER}`)
  }
}
