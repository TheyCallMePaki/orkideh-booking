import type { Notification, Notifier } from './types'

export class ConsoleNotifier implements Notifier {
  async send(n: Notification): Promise<void> {
    console.log(`[notify] ${n.kind} -> ${n.to}`, n.params)
  }
}
