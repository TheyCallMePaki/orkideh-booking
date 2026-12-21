import type { Notification, Notifier } from './types'

/** Ships when no provider has been bought. Loses reminders, nothing else. */
export class NoneNotifier implements Notifier {
  async send(_n: Notification): Promise<void> {}
}
