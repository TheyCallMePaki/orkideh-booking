import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { createStaff } from '../staff'
import {
  setWeeklyHours, getWeeklyHours, setBreaks, getBreaks,
  addTimeOff, listTimeOff, removeTimeOff,
} from '../hours'
import { RepoError } from '../pg-error'

let ctx: Awaited<ReturnType<typeof createTestDb>>
let staffId: string

beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => {
  await ctx.reset()
  staffId = (await createStaff(ctx.db, { name: 'دکتر رضایی' })).id
})

describe('weekly hours', () => {
  it('stores one row per shift', async () => {
    await setWeeklyHours(ctx.db, staffId, [
      { weekday: 6, start: '09:00', end: '13:00' },
      { weekday: 6, start: '16:00', end: '20:00' },
    ])
    const rows = await getWeeklyHours(ctx.db, staffId)
    expect(rows).toHaveLength(2)
    expect(rows[0].startMinutes).toBe(540)
    expect(rows[1].startMinutes).toBe(960)
  })

  it('replaces the whole week rather than appending', async () => {
    await setWeeklyHours(ctx.db, staffId, [{ weekday: 6, start: '09:00', end: '17:00' }])
    await setWeeklyHours(ctx.db, staffId, [{ weekday: 0, start: '10:00', end: '14:00' }])
    const rows = await getWeeklyHours(ctx.db, staffId)
    expect(rows).toHaveLength(1)
    expect(rows[0].weekday).toBe(0)
  })

  it('rejects an end that is not after the start, via the database CHECK, sanitised', async () => {
    await expect(
      setWeeklyHours(ctx.db, staffId, [{ weekday: 6, start: '17:00', end: '09:00' }]),
    ).rejects.toThrow('پایان شیفت باید بعد از شروع آن باشد')
    await expect(
      setWeeklyHours(ctx.db, staffId, [{ weekday: 6, start: '17:00', end: '09:00' }]),
    ).rejects.toThrow(RepoError)
  })

  it('rejects a weekday outside 0..6, sanitised the same as any other CHECK on this table', async () => {
    await expect(
      setWeeklyHours(ctx.db, staffId, [{ weekday: 7, start: '09:00', end: '17:00' }]),
    ).rejects.toThrow('پایان شیفت باید بعد از شروع آن باشد')
  })

  it('rejects a staff id that does not exist', async () => {
    await expect(
      setWeeklyHours(ctx.db, '00000000-0000-0000-0000-000000000000', [
        { weekday: 6, start: '09:00', end: '17:00' },
      ]),
    ).rejects.toThrow('پرسنل پیدا نشد')
  })

  it('rejects two overlapping shifts on the same day, naming the day by label not number', async () => {
    const overlapping = [
      { weekday: 6, start: '09:00', end: '13:00' },
      { weekday: 6, start: '12:00', end: '18:00' },
    ]
    await expect(setWeeklyHours(ctx.db, staffId, overlapping))
      .rejects.toThrow(/تداخل/) // brief said /overlap/; error text is Persian per house style
    await expect(setWeeklyHours(ctx.db, staffId, overlapping)).rejects.toThrow('شیفت‌های روز شنبه')
    // A RepoError, so the admin action can show the line instead of a generic one.
    await expect(setWeeklyHours(ctx.db, staffId, overlapping)).rejects.toThrow(RepoError)
  })

  it('allows the same clock times on different days', async () => {
    await setWeeklyHours(ctx.db, staffId, [
      { weekday: 6, start: '09:00', end: '13:00' },
      { weekday: 0, start: '09:00', end: '13:00' },
    ])
    expect(await getWeeklyHours(ctx.db, staffId)).toHaveLength(2)
  })
})

describe('breaks', () => {
  it('stores a lunch break inside working hours', async () => {
    await setWeeklyHours(ctx.db, staffId, [{ weekday: 6, start: '09:00', end: '17:00' }])
    await setBreaks(ctx.db, staffId, [{ weekday: 6, start: '13:00', end: '14:00' }])
    const rows = await getBreaks(ctx.db, staffId)
    expect(rows).toHaveLength(1)
    expect(rows[0].startMinutes).toBe(780)
  })
})

describe('time off', () => {
  it('stores a dated override', async () => {
    const t = await addTimeOff(ctx.db, {
      staffId,
      startsAt: new Date('2026-09-20T00:00:00Z'),
      endsAt: new Date('2026-09-22T00:00:00Z'),
      reason: 'سفر',
    })
    expect(t.reason).toBe('سفر')
  })

  it('rejects an end that is not after the start, sanitised', async () => {
    await expect(
      addTimeOff(ctx.db, {
        staffId,
        startsAt: new Date('2026-09-22T00:00:00Z'),
        endsAt: new Date('2026-09-20T00:00:00Z'),
      }),
    ).rejects.toThrow('پایان شیفت باید بعد از شروع آن باشد')
    await expect(
      addTimeOff(ctx.db, {
        staffId,
        startsAt: new Date('2026-09-22T00:00:00Z'),
        endsAt: new Date('2026-09-20T00:00:00Z'),
      }),
    ).rejects.toThrow(RepoError)
  })

  it('rejects a staff id that does not exist', async () => {
    await expect(
      addTimeOff(ctx.db, {
        staffId: '00000000-0000-0000-0000-000000000000',
        startsAt: new Date('2026-09-20T00:00:00Z'),
        endsAt: new Date('2026-09-22T00:00:00Z'),
      }),
    ).rejects.toThrow('پرسنل پیدا نشد')
  })

  it('lists only entries overlapping the queried range', async () => {
    await addTimeOff(ctx.db, {
      staffId,
      startsAt: new Date('2026-09-20T00:00:00Z'),
      endsAt: new Date('2026-09-22T00:00:00Z'),
    })
    await addTimeOff(ctx.db, {
      staffId,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-02T00:00:00Z'),
    })
    const inSeptember = await listTimeOff(ctx.db, staffId, {
      from: new Date('2026-09-01T00:00:00Z'),
      to: new Date('2026-10-01T00:00:00Z'),
    })
    expect(inSeptember).toHaveLength(1)
  })

  it('removing time off leaves the weekly template untouched', async () => {
    await setWeeklyHours(ctx.db, staffId, [{ weekday: 6, start: '09:00', end: '17:00' }])
    const t = await addTimeOff(ctx.db, {
      staffId,
      startsAt: new Date('2026-09-20T00:00:00Z'),
      endsAt: new Date('2026-09-21T00:00:00Z'),
    })
    await removeTimeOff(ctx.db, t.id)
    expect(await listTimeOff(ctx.db, staffId)).toHaveLength(0)
    expect(await getWeeklyHours(ctx.db, staffId)).toHaveLength(1)
  })
})
