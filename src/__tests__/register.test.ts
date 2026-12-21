/**
 * Formal business Persian on every patient-facing surface — Iliya's ruling of
 * 2026-09-20, reversing the earlier خودمونی rule. Enforced the way the digit
 * rule is: refuse the colloquial forms in the source, outside comments.
 *
 * Scope is what the patient can read: the public routes, the root 404/error,
 * the shared action helpers and the booking module (its refusal messages
 * reach the screen through `handlers.ts`). The admin panel is out of scope
 * until Spec B rewrites those screens.
 *
 * `\b` never fires beside Persian letters (they are not `\w`), so the
 * imperative forms use a lookahead: « کن» and « بگیر» match only when no
 * letter follows, so «انتخاب کنید» and «تماس بگیرید» pass while «انتخاب کن»
 * and «تماس بگیر» fail; the leading space keeps «ممکن» out. «باشه» and «باشی»
 * need no space, so «نباشه» fails too while «باشید» passes. The lookahead is
 * on letters (`\p{L}`), not the Arabic block: «؟» sits in that block, and the
 * block once let «انتخاب کن؟» through.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { stripComments, walk } from './sweep'

const ROOTS = [
  join('src', 'app', '(site)'),
  join('src', 'lib'),
  join('src', 'modules', 'booking'),
  join('src', 'app', 'admin', 'login'),
  join('src', 'app', 'admin', 'logins'),
  join('src', 'app', 'admin', 'errors'),
].map((d) => join(process.cwd(), d))
const SINGLE = ['src/app/not-found.tsx', 'src/app/error.tsx', 'src/app/admin/page.admin.tsx'].map((f) => join(process.cwd(), f))

const COLLOQUIAL =
  /چیه|می‌شه|برات|یکی دیگه|همین الان|اشتباهه|می‌خوای|نوبتت| رو |کوتاه‌ترش|(?:بخواه| کن| بگیر|باشه|باشی)(?![\p{L}\p{M}‌])/u

export function colloquialLines(source: string): number[] {
  const out: number[] = []
  stripComments(source).split('\n').forEach((line, i) => { if (COLLOQUIAL.test(line)) out.push(i + 1) })
  return out
}

describe('the colloquial marker', () => {
  it('fires on the old forms and not on the formal ones', () => {
    for (const bad of ['چه خدمتی می‌خوای؟', 'مشکلت چیه؟', 'اول پزشک رو انتخاب کن', 'با کلینیک تماس بگیر', 'کد اشتباهه', 'نوبتت ثبت شد', 'پایان شیفت باید بعد از شروعش باشه', 'مطمئن باشی؟', 'نباشه', 'اول پزشک را انتخاب کن؟']) {
      expect(COLLOQUIAL.test(bad), bad).toBe(true)
    }
    for (const ok of ['خدمت مورد نظر خود را انتخاب کنید', 'لطفاً با کلینیک تماس بگیرید', 'ممکن است', 'کد واردشده صحیح نیست', 'نوبت شما ثبت شد', 'رزرو نوبت', 'پایان شیفت باید بعد از شروع آن باشد', 'باشید']) {
      expect(COLLOQUIAL.test(ok), ok).toBe(false)
    }
  })
})

describe('no colloquial Persian on a patient-facing surface', () => {
  const files = [...ROOTS.flatMap((r) => walk(r)), ...SINGLE.filter((f) => existsSync(f))]
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.split(sep).includes('__tests__'))

  it('sweeps the booking flow', () => {
    expect(files.some((f) => f.endsWith(join('nobat', 'BookingFlow.tsx')))).toBe(true)
  })

  it('sweeps the admin login', () => {
    expect(files.some((f) => f.endsWith(join('admin', 'login', 'copy.ts')))).toBe(true)
    expect(files.some((f) => f.endsWith(join('admin', 'page.admin.tsx')))).toBe(true)
  })

  it('sweeps «ورودها» and «خطاها»', () => {
    expect(files.some((f) => f.endsWith(join('admin', 'logins', 'page.admin.tsx')))).toBe(true)
    expect(files.some((f) => f.endsWith(join('admin', 'errors', 'page.admin.tsx')))).toBe(true)
  })

  for (const file of files) {
    const rel = relative(process.cwd(), file)
    it(`${rel} is formal`, () => {
      expect(colloquialLines(readFileSync(file, 'utf8'))).toEqual([])
    })
  }
})
