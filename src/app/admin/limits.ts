/**
 * Every length bound the admin forms enforce, in one place, each mirroring
 * the column it protects in `src/modules/booking/schema.ts`. The parser
 * refuses an oversized value with a Persian message and the input's
 * `maxLength` stops most of them before submit; Postgres's own `varchar(n)`
 * is the backstop, never the first line.
 *
 * This module imports nothing, so a client component may read it too.
 */

/** services.name — varchar(120) */
export const SERVICE_NAME_MAX = 120
/** services.slug — varchar(60) */
export const SERVICE_SLUG_MAX = 60
/** services.not_for — varchar(500) */
export const SERVICE_NOT_FOR_MAX = 500
/** staff.name — varchar(120) */
export const STAFF_NAME_MAX = 120
/** staff.title — varchar(120) */
export const STAFF_TITLE_MAX = 120
/** service_advisories.text — varchar(200) */
export const ADVISORY_TEXT_MAX = 200
/** concerns.title — varchar(100) */
export const CONCERN_TITLE_MAX = 100
/** concerns.cta_text — varchar(100) */
export const CONCERN_CTA_MAX = 100
/** time_off.reason — varchar(200) */
export const TIME_OFF_REASON_MAX = 200

/**
 * Not a column width — a sane upper bound on how many service ids one
 * staff-services save can carry. The form posts the whole ticked set as a
 * plain array with no other server-side limit on its length.
 */
export const STAFF_SERVICE_IDS_MAX = 100

/**
 * Minutes in a day. `services.duration_minutes` and the two buffers are
 * `integer` columns with no upper check, so this is the form's own ceiling:
 * a shift is at most a day, and so is anything that fits inside one.
 */
export const MINUTES_MAX = 1440

/**
 * services.price_toman is a 32-bit `integer`; Postgres refuses anything past
 * 2,147,483,647 with `22003`. A billion toman is already beyond any price
 * this clinic will list, and refusing it here keeps the message Persian.
 */
export const PRICE_TOMAN_MAX = 1_000_000_000

/**
 * services.max_active_per_phone — not a column width, a sanity ceiling. A
 * phone holding a hundred future appointments in one service is not a
 * configuration anyone means.
 */
export const ACTIVE_CAP_MAX = 100

/** businesses.name — varchar(120) */
export const CLINIC_NAME_MAX = 120
/** businesses.phone — varchar(20) */
export const CLINIC_PHONE_MAX = 20
/** businesses.instagram — varchar(30) */
export const CLINIC_INSTAGRAM_MAX = 30
/** businesses.address — varchar(200) */
export const CLINIC_ADDRESS_MAX = 200
