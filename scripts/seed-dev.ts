/**
 * Re-creates the dev database's working data on an empty `.pglite/`.
 *
 * PGlite does not survive a hard stop: on 2026-09-27 a reboot killed `npm run dev:db`
 * mid-flight and the next start PANICked on an invalid checkpoint record (PGlite's
 * WASM build shows that only as a bare `Aborted()`). There is no `pg_resetwal` for its
 * Postgres 18 cluster, so the only repair is a fresh data dir, and a fresh data dir is
 * only cheap if its contents are a script rather than an afternoon in the admin panel.
 *
 *   mv .pglite .tmp/pglite-broken-<date>      # keep the old one until you're sure
 *   npm run dev:db                             # own terminal: creates .pglite/, applies migrations
 *   DB_POOL_MAX=1 npx tsx --env-file=.env.local scripts/seed-dev.ts
 *
 * Idempotent: it seeds only when the `moshavere` service is missing, and its advisories
 * only when it has none. Past-dated rows (the old time-off, the one booked appointment,
 * OTP challenges) are not recreated.
 *
 * It refuses any database that is not on this machine. Run with the wrong env file against
 * a real one that has no `moshavere` yet (production before the clinic adds a service), it
 * would write the test phone and handle over the clinic's contact row and add a fake doctor.
 */
import { eq } from 'drizzle-orm'
import { getDb } from '../src/db'
import type { Db } from '../src/modules/booking/types'
import { services } from '../src/modules/booking/schema'
import { createService } from '../src/modules/booking/repo/services'
import { createStaff, setStaffServices } from '../src/modules/booking/repo/staff'
import { setWeeklyHours } from '../src/modules/booking/repo/hours'
import { updateBusinessInfo } from '../src/modules/booking/repo/business'
import { createConcern } from '../src/modules/booking/repo/concerns'
import { createAdvisory, listAdvisories } from '../src/modules/booking/repo/advisories'
import { activeAdminByPhone, addAdminUser } from '../src/modules/booking/auth/admin-users'

// Weekday numbers follow Date#getDay: 6 = شنبه, 0 = یکشنبه … 4 = پنجشنبه.
const SUN_TO_THU = [0, 1, 2, 3, 4]

// The three the service-page comp draws (docs/booking-directions.html, phone s6), so a walk of
// /khadamat/moshavere can be held against the drawing. Added 2026-09-28 for phase 2b T5.
const ADVISORIES = ['بارداری یا شیردهی', 'مصرف داروی رقیق‌کننده‌ی خون', 'سابقه‌ی حساسیت به بی‌حسی موضعی']

/** Adds the advisories when the service has none; true when it added them. */
async function seedAdvisories(db: Db, serviceId: string) {
  if ((await listAdvisories(db, serviceId)).length > 0) return false
  for (const [sortOrder, text] of ADVISORIES.entries()) await createAdvisory(db, { serviceId, text, sortOrder })
  return true
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** The url, if it points at this machine; otherwise a throw that never echoes the url (it may carry a password). */
export function assertLocalDatabase(env: Record<string, string | undefined>): string {
  const url = env.DATABASE_URL
  if (!url) throw new Error('seed-dev: DATABASE_URL is not set')
  let host: string
  try {
    host = new URL(url).hostname
  } catch {
    throw new Error('seed-dev: DATABASE_URL is not a url; it seeds only a local database')
  }
  if (!LOCAL_HOSTS.has(host)) throw new Error(`seed-dev: refusing ${host}; it seeds only a local database (127.0.0.1, localhost)`)
  return url
}

// The made-up staff number the admin walk logs in with (phase 4b). Never a real number.
const TEST_STAFF = { phone: '+989120000001', name: 'منشی آزمایشی' }

async function seedStaff(db: Db) {
  if (await activeAdminByPhone(db, TEST_STAFF.phone)) return
  await addAdminUser(db, TEST_STAFF, new Date())
  console.log('seed-dev: added the test staff number')
}

// Wrapped in an async function: `tsx` compiles `scripts/` as CJS, which has no top-level await.
async function main() {
  assertLocalDatabase(process.env)
  const db = getDb()
  await seedStaff(db)
  const [existing] = await db.select({ id: services.id }).from(services).where(eq(services.slug, 'moshavere'))
  if (existing) {
    const added = await seedAdvisories(db, existing.id)
    console.log(added ? 'seed-dev: moshavere exists; added its three advisories' : 'seed-dev: moshavere already exists, nothing to do')
    return
  }

  await updateBusinessInfo(db, {
    name: 'ارکیده',
    phone: '021 8888 8888',
    instagram: 'orkideh.clinic',
    address: 'تهران، خیابان ولیعصر، پلاک 12',
  })

  const service = await createService(db, {
    name: 'مشاوره',
    slug: 'moshavere',
    durationMinutes: 30,
    priceToman: 500_000,
    priceBasis: 'fixed',
    notFor: 'بارداری و شیردهی',
  })

  const doctor = await createStaff(db, { name: 'دکتر سارا محمدی', title: 'متخصص پوست و مو' })
  await setStaffServices(db, doctor.id, [service.id])
  await setWeeklyHours(db, doctor.id, [
    { weekday: 6, start: '09:00', end: '13:00' },
    { weekday: 6, start: '16:00', end: '20:00' },
    ...SUN_TO_THU.map((weekday) => ({ weekday, start: '09:00', end: '17:00' })),
  ])

  await createConcern(db, {
    title: 'راهنمایی',
    ctaText: 'نمی‌دانم کدام خدمت برای من مناسب است',
    serviceId: service.id,
  })

  await seedAdvisories(db, service.id)

  console.log('seed-dev: clinic, moshavere with three advisories, one doctor with hours, one concern')
}

if (process.argv[1]?.endsWith('seed-dev.ts')) main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
