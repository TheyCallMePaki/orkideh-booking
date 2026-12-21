/**
 * Weekday display order and Persian labels — owned by the booking module
 * because both the admin app layer (the hours screen re-exports these for
 * its week editor and form parser) and the repo layer (`repo/hours.ts`'s
 * overlap message) need them, and the admin actions boundary rule runs the
 * other way: the app layer may reach into this module, but this module may
 * never reach into the admin app layer (see `admin-actions-boundary.test.ts`).
 *
 * Storage stays 0=Sunday to match `Date.getUTCDay()`; Iran's week merely
 * *starts* on Saturday, which is a display concern only — see schema.ts.
 */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5] as const

export const WEEKDAY_LABELS: Record<number, string> = {
  6: 'شنبه', 0: 'یکشنبه', 1: 'دوشنبه', 2: 'سه‌شنبه',
  3: 'چهارشنبه', 4: 'پنجشنبه', 5: 'جمعه',
}
