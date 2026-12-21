/**
 * Free times grouped the way the clinic's day reads (docs/booking-directions.html, phone 2):
 * صبح before 12:00, ظهر 12:00–13:59, عصر from 14:00. Minutes after midnight in, order kept,
 * empty groups dropped.
 */
export type SlotGroup = { key: 'morning' | 'noon' | 'evening'; label: string; slots: number[] }

export function groupSlots(slots: number[]): SlotGroup[] {
  const groups: SlotGroup[] = [
    { key: 'morning', label: 'صبح', slots: [] },
    { key: 'noon', label: 'ظهر', slots: [] },
    { key: 'evening', label: 'عصر', slots: [] },
  ]
  for (const m of slots) groups[m < 720 ? 0 : m < 840 ? 1 : 2].slots.push(m)
  return groups.filter((g) => g.slots.length > 0)
}
