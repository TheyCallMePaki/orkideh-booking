import { eq, sql } from 'drizzle-orm'
import { contacts } from '../schema'
import { normalizePhone } from '../lib/phone'
import { isValidNationalId, normalizeNationalId } from '../lib/national-id'
import type { Db } from '../types'
import { sanitisePgError, RepoError, type PgErrorRule } from './pg-error'

/**
 * Every error out of the insert below is replaced with a clean Persian
 * `Error`, via the shared `sanitisePgError` dispatch (see `pg-error.ts`) —
 * the raw driver error's `.message` bakes in the full query text and must
 * never reach a caller or a log.
 */
const CONTACT_ERROR_RULES: PgErrorRule[] = [
  { code: '23505', constraint: 'contacts_national_id_uniq', message: 'این کد ملی قبلاً برای پرونده‌ی دیگری ثبت شده است' },
  // Should be unreachable through this upsert (phone is the ON CONFLICT
  // target, not a plain insert that can collide) — sanitised anyway,
  // since "every error is sanitised" has no carve-out for "shouldn't
  // happen".
  { code: '23505', constraint: 'contacts_phone_unique', message: 'این شماره قبلاً ثبت شده است' },
]

/**
 * Finds or creates the person behind a phone number.
 *
 * A booking form is filled in by hand, so the same patient arrives as
 * `0912…`, `+98912…` and `۰۹۱۲…` across three visits. Normalising before the
 * unique index is what keeps that one row instead of three.
 *
 * A later booking that omits the name must not erase the one already stored,
 * hence `COALESCE(excluded.name, contacts.name)` rather than a plain overwrite.
 *
 * کد ملی, when given, is validated by checksum before it ever reaches the
 * query — never echoed in an error, per the project's security rules.
 *
 * On an existing contact, a national id may be added or repeated, never
 * changed to a different one. Overwriting would attach one person's health
 * record to another person's identity, silently. That guard has to be a
 * conditional write, not a read-then-write: `upsertContact` runs as one
 * `INSERT … ON CONFLICT DO UPDATE`, and two concurrent calls would both read
 * the same pre-write `null` and the last writer would win. So the `DO UPDATE`
 * itself carries a `WHERE` — the update only lands when the existing id is
 * null, the incoming id is null, or the two already match — and Postgres
 * evaluates that per-row, atomically, under the row's own lock. When the
 * `WHERE` excludes the row, `RETURNING` yields nothing and that absence is
 * the signal to raise the Persian mismatch error.
 *
 * A second contact claiming a کد ملی already on file trips the partial
 * unique index (`contacts_national_id_uniq`) and Postgres raises `23505`;
 * that is caught by constraint name, not by parsing the English message, and
 * rethrown in Persian with the id omitted.
 */
export async function upsertContact(
  db: Db,
  input: { phone: string; name?: string; nationalId?: string },
) {
  const phone = normalizePhone(input.phone)
  if (!phone) throw new RepoError('شماره موبایل معتبر نیست')

  let nationalId: string | null = null
  if (input.nationalId != null && input.nationalId !== '') {
    if (!isValidNationalId(input.nationalId)) {
      // Deliberately does not include the value. See the test above.
      throw new RepoError('کد ملی نامعتبر است')
    }
    nationalId = normalizeNationalId(input.nationalId)
  }

  // Declared outside the try so the "no row returned" mismatch check below
  // runs after the catch, not inside it — that throw is a plain Error with
  // no `.code`/`.constraint`, and must reach the caller as its own Persian
  // message, not fall into the generic "ذخیره‌ی پرونده انجام نشد" sanitiser
  // meant for driver errors.
  let row: typeof contacts.$inferSelect | undefined
  try {
    // A blank/whitespace name is "no name given", not "erase the stored
    // one" — trimmed to null so COALESCE(excluded.name, contacts.name) below
    // keeps whatever is already on file instead of overwriting it with ''.
    ;[row] = await db
      .insert(contacts)
      .values({ phone, name: input.name?.trim() || null, nationalId })
      .onConflictDoUpdate({
        target: contacts.phone,
        set: {
          name: sql`COALESCE(excluded.name, ${contacts.name})`,
          nationalId: sql`COALESCE(${contacts.nationalId}, excluded.national_id)`,
        },
        setWhere: sql`${contacts.nationalId} is null or excluded.national_id is null or ${contacts.nationalId} = excluded.national_id`,
      })
      .returning()
  } catch (err: unknown) {
    // Every error out of this statement is replaced with a clean Persian
    // Error, never rethrown or rewrapped — the caught `err` (a
    // DrizzleQueryError whose `.message` bakes in the full query text and
    // every bound param) must never escape this catch, whichever rule below
    // fires. Only `code` and `constraint` survive, via sanitisePgError.
    sanitisePgError(err, CONTACT_ERROR_RULES, 'ذخیره‌ی پرونده انجام نشد')
  }

  if (!row) {
    // The WHERE excluded the row: the contact already has a different
    // national id on file. Never interpolate either value.
    throw new RepoError('کد ملی این پرونده با کد ملی واردشده فرق دارد')
  }
  return row
}

/** The person behind a phone number, if one exists. Never creates. A phone that does not normalise is simply nobody. */
export async function findContactByPhone(db: Db, rawPhone: string) {
  const phone = normalizePhone(rawPhone)
  if (!phone) return null
  const [row] = await db.select().from(contacts).where(eq(contacts.phone, phone)).limit(1)
  return row ?? null
}
