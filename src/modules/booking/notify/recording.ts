import type { Notification, Notifier } from './types'

/** Test double. Assert on `sent` instead of spying on a provider. */
export class RecordingNotifier implements Notifier {
  sent: Notification[] = []
  async send(n: Notification): Promise<void> {
    this.sent.push(n)
  }
}
