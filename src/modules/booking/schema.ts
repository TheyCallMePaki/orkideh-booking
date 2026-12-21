import {
  pgTable, uuid, varchar, timestamp, jsonb, integer, boolean, check, index, primaryKey, uniqueIndex,
  pgEnum, bigserial, char, unique,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import type { BusinessSettings } from './config'

/**
 * Whether the price on the card is the whole price or the price of one session.
 *
 * This is a LABEL, not arithmetic. Nothing multiplies it. The calculator that
 * would have multiplied it was cut deliberately — a calculator on a fixed price
 * multiplies by one, and it invites the reader to think the price is negotiable.
 */
export const priceBasis = pgEnum('price_basis', ['fixed', 'per_session'])

/**
 * Single-tenant: exactly one row, its id pinned to BUSINESS_ID in config.ts.
 * It exists as a table rather than a config file because the clinic edits it
 * from the admin panel at runtime.
 */
export const businesses = pgTable('businesses', {
  id: uuid('id').primaryKey(),
  name: varchar('name', { length: 120 }).notNull().default('کلینیک'),
  timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Tehran'),
  /**
   * The clinic's public contact details, shown in the site footer. Columns,
   * not keys in `settings`: they are identity rather than tuning, and the
   * settings merge is a read-then-write. All optional — the footer omits
   * whatever is empty.
   */
  phone: varchar('phone', { length: 20 }),
  instagram: varchar('instagram', { length: 30 }),
  address: varchar('address', { length: 200 }),
  /**
   * Everything a clinic and a barber shop disagree about lives here, so adding a
   * vertical is a settings change and never an `if (businessType === …)` branch.
   */
  settings: jsonb('settings').$type<BusinessSettings>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * One row per person. **Phone is the key, not email** — Iranian patients book with
 * a phone number and frequently have no email, and the reminder channel is SMS.
 */
export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phone: varchar('phone', { length: 20 }).notNull().unique(),
    name: varchar('name', { length: 120 }),
    notes: varchar('notes', { length: 2000 }),
    /**
     * کد ملی. Nullable — reception creates records from a phone call long before
     * anyone reads a national id out. Unique where present: one number is one
     * person. Validated by checksum in the repo, never by length.
     */
    nationalId: varchar('national_id', { length: 10 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('contacts_national_id_uniq')
      .on(t.nationalId)
      .where(sql`${t.nationalId} is not null`),
  ],
)

/**
 * What can be booked. Duration and buffers are minutes, never a computed end time —
 * changing a service's length must not silently move appointments already booked.
 *
 * Price is **Toman as an integer**, not a float and not Rial. Floats lose money to
 * rounding; Rial multiplies every number by ten for no benefit, and the gateway
 * conversion happens once, at the Zarinpal boundary in Phase 3.
 */
export const services = pgTable(
  'services',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    /** Public URL key for /nobat/<slug>. Latin only — see the plan's Task 10 note. */
    slug: varchar('slug', { length: 60 }).notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    bufferBeforeMinutes: integer('buffer_before_minutes').notNull().default(0),
    bufferAfterMinutes: integer('buffer_after_minutes').notNull().default(0),
    priceToman: integer('price_toman').notNull(),
    priceBasis: priceBasis('price_basis').notNull().default('fixed'),
    /** The clinic-written list of who this treatment is not for — زبان بدون وعده. */
    notFor: varchar('not_for', { length: 500 }),
    /**
     * Future active appointments one phone may hold in THIS service. Null
     * means only the business-wide cap applies. The clinic sets مشاوره to 1:
     * it is the cheap entry point and therefore what gets hoarded.
     */
    maxActivePerPhone: integer('max_active_per_phone'),
    /** Archived, not deleted: appointments still point at it. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('services_duration_positive', sql`${t.durationMinutes} > 0`),
    check('services_price_non_negative', sql`${t.priceToman} >= 0`),
    check('services_buffers_non_negative',
      sql`${t.bufferBeforeMinutes} >= 0 AND ${t.bufferAfterMinutes} >= 0`),
    check('services_cap_positive',
      sql`${t.maxActivePerPhone} IS NULL OR ${t.maxActivePerPhone} > 0`),
    uniqueIndex('services_slug_uniq').on(t.slug),
    check('services_slug_format',
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
  ],
)

/**
 * The short «قبل از گرفتن نوبت تماس بگیر اگر:» list under a service.
 *
 * This is the whole of what the triage questionnaire became. It asks nothing
 * and records nothing — the patient reads it and decides to call. The clinic
 * writes every row; no medical wording ships in our code.
 */
export const serviceAdvisories = pgTable('service_advisories', {
  id: uuid('id').primaryKey().defaultRandom(),
  serviceId: uuid('service_id').notNull()
    .references(() => services.id, { onDelete: 'cascade' }),
  text: varchar('text', { length: 200 }).notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * A problem in the patient's own words, with a service attached.
 *
 * Rendered anywhere on the site as one line and a link:
 *   «برای از بین بردن چروک، نوبت بگیر ←»  →  /nobat/<service slug>
 *
 * This is idea #2's entry point and idea #10 لینک تک‌خدمتی at once. It does no
 * routing itself — it is copy plus a foreign key.
 */
export const concerns = pgTable('concerns', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 100 }).notNull(),
  ctaText: varchar('cta_text', { length: 100 }).notNull(),
  serviceId: uuid('service_id').notNull()
    .references(() => services.id, { onDelete: 'cascade' }),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
})

/**
 * The bookable resource. A doctor in a clinic, a chair in a barber shop, a room.
 * Deliberately not called `users` — nobody signs in as one of these in Phase 1.
 */
export const staff = pgTable('staff', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 120 }).notNull(),
  title: varchar('title', { length: 120 }),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Which staff can perform which service. Empty set = bookable for nothing. */
export const staffServices = pgTable(
  'staff_services',
  {
    staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id').notNull().references(() => services.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.staffId, t.serviceId] })],
)

/**
 * The weekly template. One row per shift, so a split day (09:00–13:00, 16:00–20:00)
 * is two rows rather than a nullable "afternoon" pair of columns.
 *
 * `weekday` is 0=Sunday … 6=Saturday, matching `Date.getUTCDay()`. Iran's week
 * starts on Saturday, which is a *display* concern — the admin screen orders the
 * rows 6,0,1,2,3,4,5. Renumbering the storage to match would break every
 * comparison against a JS date.
 *
 * Times are minutes since local midnight, not `time` columns: the arithmetic in
 * the Phase 2 slot engine is all minute subtraction, and integers keep it honest.
 */
export const workingHours = pgTable(
  'working_hours',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
    weekday: integer('weekday').notNull(),
    startMinutes: integer('start_minutes').notNull(),
    endMinutes: integer('end_minutes').notNull(),
  },
  (t) => [
    check('working_hours_weekday_range', sql`${t.weekday} BETWEEN 0 AND 6`),
    check('working_hours_bounds', sql`${t.startMinutes} >= 0 AND ${t.endMinutes} <= 1440`),
    check('working_hours_ordered', sql`${t.endMinutes} > ${t.startMinutes}`),
    index('working_hours_staff_weekday_idx').on(t.staffId, t.weekday),
  ],
)

/** Recurring unavailability inside a shift — lunch, prayer, cleaning. */
export const breaks = pgTable(
  'breaks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
    weekday: integer('weekday').notNull(),
    startMinutes: integer('start_minutes').notNull(),
    endMinutes: integer('end_minutes').notNull(),
  },
  (t) => [
    check('breaks_weekday_range', sql`${t.weekday} BETWEEN 0 AND 6`),
    check('breaks_bounds', sql`${t.startMinutes} >= 0 AND ${t.endMinutes} <= 1440`),
    check('breaks_ordered', sql`${t.endMinutes} > ${t.startMinutes}`),
    index('breaks_staff_weekday_idx').on(t.staffId, t.weekday),
  ],
)

/**
 * A dated override: holidays, sickness, "closed this Friday".
 *
 * This is the ONLY way to block a specific date. Editing `working_hours` to close
 * one day would close that weekday for every future week — the bug this table
 * exists to make impossible.
 *
 * Instants, not local times, because a half-day off has a real start and end and
 * the range is compared against appointment instants in Phase 2.
 */
export const timeOff = pgTable(
  'time_off',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    /** Bounded per the project's text-column rule; a reason is a short note, not a log. */
    reason: varchar('reason', { length: 200 }),
  },
  (t) => [
    check('time_off_ordered', sql`${t.endsAt} > ${t.startsAt}`),
    index('time_off_staff_range_idx').on(t.staffId, t.startsAt, t.endsAt),
  ],
)

/**
 * The module's state machine, in full, so phase 3 turns the gateway on without
 * an enum migration. Phase 2 writes only `confirmed`; `held` and
 * `pending_payment` are phase 3; `draft` is not here because a draft is
 * localStorage on the patient's phone, never a row.
 */
export const appointmentStatus = pgEnum('appointment_status', [
  'held', 'pending_payment', 'confirmed', 'completed', 'no_show', 'cancelled', 'released', 'refunded',
])

/** The statuses that occupy the calendar. Everything else is history. */
export const ACTIVE_STATUSES = ['held', 'pending_payment', 'confirmed'] as const

/**
 * One booked slot.
 *
 * `starts_at`/`ends_at` is what the patient sees. `blocks_from`/`blocks_until`
 * is what the calendar treats as taken — the same range widened by the
 * service's buffers *as they were when this was booked*. Both are stored:
 * editing a service's buffer later must not silently move appointments that
 * already exist, the same rule `services.duration_minutes` states.
 *
 * Double-booking is refused by the database, not by this module: an EXCLUDE
 * constraint on `(staff_id, tstzrange(blocks_from, blocks_until))` over the
 * active statuses, added by hand in migration 0010 because Drizzle does not
 * model EXCLUDE. `if (isAvailable) book()` loses the race under real traffic;
 * the constraint cannot.
 *
 * `price_toman` is the price at booking time. Prices change; a quote does not.
 *
 * No `onDelete: cascade` on the three foreign keys: a service or a doctor is
 * archived, never deleted, and an appointment must outlive both.
 */
export const appointments = pgTable(
  'appointments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contactId: uuid('contact_id').notNull().references(() => contacts.id),
    serviceId: uuid('service_id').notNull().references(() => services.id),
    staffId: uuid('staff_id').notNull().references(() => staff.id),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    blocksFrom: timestamp('blocks_from', { withTimezone: true }).notNull(),
    blocksUntil: timestamp('blocks_until', { withTimezone: true }).notNull(),
    status: appointmentStatus('status').notNull(),
    /** `site` for the public flow; Spec B's console writes `staff`. */
    source: varchar('source', { length: 20 }).notNull().default('site'),
    priceToman: integer('price_toman').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('appointments_ordered', sql`${t.endsAt} > ${t.startsAt}`),
    check('appointments_blocks_cover',
      sql`${t.blocksFrom} <= ${t.startsAt} AND ${t.blocksUntil} >= ${t.endsAt}`),
    check('appointments_price_non_negative', sql`${t.priceToman} >= 0`),
    index('appointments_staff_blocks_idx').on(t.staffId, t.blocksFrom, t.blocksUntil),
    index('appointments_contact_starts_idx').on(t.contactId, t.startsAt),
  ],
)

/**
 * One OTP sent. The only row an unverified visitor can cause to exist — so
 * it is small, expires in minutes, and is rate-limited per phone and per day.
 *
 * `code_hash` + `salt`, never the code. `attempts` is bumped by a conditional
 * UPDATE inside the verify transaction, so two guesses at once cannot both
 * see `attempts < max`. `consumed_at` is set by the same kind of write; the
 * second consumer finds no row and reports the code expired.
 *
 * `created_at` is set by the caller (frozen in tests), not `now()`.
 */
export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** E.164, normalised by `normalizePhone` before insert. */
    phone: varchar('phone', { length: 20 }).notNull(),
    /** `booking` or `admin_login` (the CHECK below, migration 0014). Each has its own cooldown, ceiling and lock. */
    purpose: varchar('purpose', { length: 20 }).notNull().default('booking'),
    /**
     * The staff member's known browser that asked (admin login only, spec 4b §4.6); null for every
     * other browser and every booking code. Its challenges are a count of their own: cooldown, daily
     * cap, failed guesses and the lock.
     */
    deviceId: uuid('device_id').references(() => adminDevices.id),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    salt: varchar('salt', { length: 32 }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('otp_challenges_phone_created_idx').on(t.phone, t.createdAt),
    index('otp_challenges_created_idx').on(t.createdAt),
    check('otp_challenges_purpose', sql`${t.purpose} IN ('booking', 'admin_login')`),
  ],
)

/**
 * Who may log into the panel (spec 4b §3.1). Only `npm run admin:add` / `admin:remove`, run on
 * the server by Iliya, write here; no screen in the panel can. Rows are never deleted:
 * `removed_at` keeps a departed منشی's name on the logins history, and `admin:add` on a removed
 * number clears it again.
 */
export const adminUsers = pgTable('admin_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** E.164, normalised by `normalizePhone` before insert. */
  phone: varchar('phone', { length: 16 }).notNull().unique('admin_users_phone_unique'),
  name: varchar('name', { length: 120 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp('removed_at', { withTimezone: true }),
})

/**
 * A browser a staff member has logged in on (spec 4b §4.2, §4.6; OWASP "Slow Down Online Guessing
 * Attacks with Device Cookies"). The token is only ever in the device cookie; this row holds
 * `hmac('device', token)`. A known browser's code requests, guesses, lock and daily cap count apart
 * from every other browser's, so a stranger who knows a staff number cannot lock her out of the
 * browsers she already uses. Never deleted: `admin:remove` sets `revoked_at` on every row of the
 * user, and a row unused for 180 days is no longer known (auth/devices.ts).
 */
export const adminDevices = pgTable(
  'admin_devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminUserId: uuid('admin_user_id').notNull().references(() => adminUsers.id),
    tokenHash: char('token_hash', { length: 64 }).notNull().unique('admin_devices_token_hash_unique'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [index('admin_devices_user_idx').on(t.adminUserId)],
)

/**
 * One login. The token itself is only ever in the cookie; this row holds `hmac('session', token)`
 * (auth/secret.ts). Never deleted: logout and removal set `ended_at` with `end_reason`, which is
 * what makes «ورودها» a plain query. An expired row keeps `end_reason` null; "expired" is derived
 * from `expires_at` when the history is read.
 */
export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminUserId: uuid('admin_user_id').notNull().references(() => adminUsers.id),
    tokenHash: char('token_hash', { length: 64 }).notNull().unique('admin_sessions_token_hash_unique'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    endReason: varchar('end_reason', { length: 10 }),
  },
  (t) => [
    check('admin_sessions_end_reason', sql`${t.endReason} IN ('logout', 'removed')`),
    check('admin_sessions_ended_together', sql`(${t.endedAt} IS NULL) = (${t.endReason} IS NULL)`),
    index('admin_sessions_user_created_idx').on(t.adminUserId, t.createdAt),
    index('admin_sessions_created_idx').on(t.createdAt),
  ],
)

/**
 * Append-only: nothing in this codebase updates or deletes a row (a sweep test holds that). It
 * never holds a code, a token, a کد ملی or a search term (Spec B §2). `ip` comes from the one
 * header the deploy names (`TRUSTED_IP_HEADER`, spec 4b §3.3), null until then; read only, never
 * decided on (CGNAT). `device_id` is the known browser a login row belongs to, null for any other
 * browser: the lock and the failure count are per browser count (auth/login.ts).
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull(),
    actorAdminId: uuid('actor_admin_id').references(() => adminUsers.id),
    action: varchar('action', { length: 40 }).notNull(),
    subjectType: varchar('subject_type', { length: 30 }),
    subjectId: varchar('subject_id', { length: 64 }),
    ip: varchar('ip', { length: 45 }),
    deviceId: uuid('device_id').references(() => adminDevices.id),
  },
  (t) => [
    index('audit_log_actor_action_at_idx').on(t.actorAdminId, t.action, t.at),
    index('audit_log_at_idx').on(t.at),
  ],
)

/**
 * «خطاها» (spec 4b §6). One row per (hour, source, kind); a repeat increments `count`, so a flood
 * is one row an hour. `source` is a route pattern or a module source, never a requested path
 * (a query string can carry anything); there is no message column on purpose.
 */
export const errorLog = pgTable(
  'error_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    hour: timestamp('hour', { withTimezone: true }).notNull(),
    source: varchar('source', { length: 120 }).notNull(),
    kind: varchar('kind', { length: 60 }).notNull(),
    count: integer('count').notNull().default(1),
    firstAt: timestamp('first_at', { withTimezone: true }).notNull(),
    lastAt: timestamp('last_at', { withTimezone: true }).notNull(),
    lastDigest: varchar('last_digest', { length: 64 }),
  },
  (t) => [uniqueIndex('error_log_hour_source_kind_idx').on(t.hour, t.source, t.kind)],
)

/**
 * Every admin code request from a browser the panel does not know (spec 4b §3.1, §5; Iliya,
 * 2026-10-03): the number tried, the IP, how many times that day, strangers' numbers included. A
 * request from a staff member's known browser is not written here; her sessions already are. One
 * row per (Tehran business day, number, IP) with a count. Past 500 rows a day, the rest of that
 * day is only counted, in the one row with no number and no IP; rows older than 30 days are
 * deleted when a new row is written (auth/code-log.ts). `phone` is always a normalised mobile.
 * `ip` is read only, never decided on (CGNAT), and null until the deploy names a trusted header.
 * NULLS NOT DISTINCT makes a null IP, and the counted-only row, one key each.
 */
export const adminCodeRequests = pgTable(
  'admin_code_requests',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    day: timestamp('day', { withTimezone: true }).notNull(),
    phone: varchar('phone', { length: 16 }),
    ip: varchar('ip', { length: 45 }),
    adminUserId: uuid('admin_user_id').references(() => adminUsers.id),
    count: integer('count').notNull().default(1),
    firstAt: timestamp('first_at', { withTimezone: true }).notNull(),
    lastAt: timestamp('last_at', { withTimezone: true }).notNull(),
  },
  (t) => [unique('admin_code_requests_day_phone_ip').on(t.day, t.phone, t.ip).nullsNotDistinct()],
)
