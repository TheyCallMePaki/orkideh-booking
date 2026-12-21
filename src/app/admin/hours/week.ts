/**
 * Re-exports the booking module's weekday constants for the admin app layer.
 * No imports besides this one: the client `WeekEditor.tsx` reads these at
 * render time and must not pull `parse-week.ts` (and, through its
 * `FormError`, the admin-forms and pg-error modules) into the browser bundle.
 * `parse-week.ts` re-exports them so the parser's callers see one module.
 *
 * The canonical values live in `@/modules/booking/time/weekday` because
 * `repo/hours.ts`'s overlap message needs them too, and a repo file must
 * never import from `src/app/admin/` (see `admin-actions-boundary.test.ts`).
 */
export { WEEK_ORDER, WEEKDAY_LABELS } from '@/modules/booking/time/weekday'
