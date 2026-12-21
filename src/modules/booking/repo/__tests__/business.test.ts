import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { createTestDb } from '@/db/__tests__/testDb'
import { businesses } from '../../schema'
import { BUSINESS_ID, DEFAULT_SETTINGS } from '../../config'
import { getBusiness, updateSettings, updateBusinessInfo } from '../business'
import { RepoError } from '../pg-error'

let ctx: Awaited<ReturnType<typeof createTestDb>>

beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

describe('business settings', () => {
  it('creates the singleton on first read, with Tehran defaults', async () => {
    const b = await getBusiness(ctx.db)
    expect(b.timezone).toBe('Asia/Tehran')
    expect(b.settings.slotStepMinutes).toBe(15)
    expect(b.settings.minNoticeMinutes).toBe(120)
    expect(b.settings.maxHorizonDays).toBe(60)
    expect(b.settings.reminders).toEqual([1440, 120])
    expect(b.settings.depositPercent).toBe(100)
  })

  it('returns the same row on a second read', async () => {
    const a = await getBusiness(ctx.db)
    const b = await getBusiness(ctx.db)
    expect(b.id).toBe(a.id)
  })

  it('patches one setting and leaves the rest alone', async () => {
    await getBusiness(ctx.db)
    const b = await updateSettings(ctx.db, { minNoticeMinutes: 30 })
    expect(b.settings.minNoticeMinutes).toBe(30)
    expect(b.settings.slotStepMinutes).toBe(15)
  })

  it('defaults paymentMode to none — this clinic has no gateway for months', async () => {
    const b = await getBusiness(ctx.db)
    expect(b.settings.paymentMode).toBe('none')
  })

  it('accepts deposit so phase 3 can flip it without a migration', async () => {
    await updateSettings(ctx.db, { paymentMode: 'deposit' })
    const b = await getBusiness(ctx.db)
    expect(b.settings.paymentMode).toBe('deposit')
  })

  it('rejects a name past 120 characters at the database, not just in TypeScript', async () => {
    await getBusiness(ctx.db)
    await expect(
      ctx.db.update(businesses).set({ name: 'ا'.repeat(121) }).where(eq(businesses.id, BUSINESS_ID))
    ).rejects.toThrow()
  })

  it('fills defaults under a row written before the OTP keys existed', async () => {
    await getBusiness(ctx.db)
    // Simulate the phase 1 row: the old key set only.
    await ctx.db.execute(sql`
      UPDATE businesses
      SET settings = '{"slotStepMinutes":10,"minNoticeMinutes":120,"maxHorizonDays":60,"reminders":[1440,120],"depositPercent":100,"currency":"IRT","paymentMode":"none"}'::jsonb
      WHERE id = ${BUSINESS_ID}
    `)

    const b = await getBusiness(ctx.db)
    expect(b.settings.slotStepMinutes).toBe(10)          // stored value wins
    expect(b.settings.otpTtlMinutes).toBe(DEFAULT_SETTINGS.otpTtlMinutes)
    expect(b.settings.maxActivePerPhone).toBe(DEFAULT_SETTINGS.maxActivePerPhone)
  })

  it('ships the OTP and booking-limit defaults', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      otpTtlMinutes: 5,
      otpMaxAttempts: 5,
      otpCooldownSeconds: 60,
      otpDailyCeiling: 500,
      bookingCooldownMinutes: 30,
      maxActivePerPhone: 3,
    })
  })
})

describe('business contact details', () => {
  const info = { name: 'ارکیده', phone: '021 1234 5678', instagram: 'orkideh.clinic', address: 'تهران، خیابان ولیعصر' }

  it('writes all four fields and reads them back through getBusiness', async () => {
    await updateBusinessInfo(ctx.db, info)
    const b = await getBusiness(ctx.db)
    expect(b).toMatchObject(info)
  })

  it('creates the singleton row when none exists yet, in one statement', async () => {
    // reset() truncated businesses; no getBusiness() call precedes this write.
    const row = await updateBusinessInfo(ctx.db, info)
    expect(row.id).toBe(BUSINESS_ID)
    expect(row.settings).toEqual(DEFAULT_SETTINGS)
  })

  it('stores null for an empty optional field and clears a previous value', async () => {
    await updateBusinessInfo(ctx.db, info)
    await updateBusinessInfo(ctx.db, { ...info, phone: null, instagram: null, address: null })
    const b = await getBusiness(ctx.db)
    expect(b.phone).toBeNull()
    expect(b.instagram).toBeNull()
    expect(b.address).toBeNull()
  })

  it('turns a column overflow into a RepoError that does not carry the value', async () => {
    const tooLong = '1'.repeat(21) // varchar(20)
    const err = await updateBusinessInfo(ctx.db, { ...info, phone: tooLong }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(RepoError)
    expect((err as Error).message).toBe('ذخیره‌ی اطلاعات کلینیک انجام نشد')
    expect((err as Error).message).not.toContain('111')
  })
})
