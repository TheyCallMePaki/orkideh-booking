import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { DRAFT_KEY } from '../draft'
import { UNEXPECTED_MESSAGE } from '@/lib/admin-forms'

const push = vi.fn()
// The real module behind the router: settle (src/lib/settle.ts) calls its unstable_rethrow.
vi.mock('next/navigation', async (real) => ({ ...await real<object>(), useRouter: () => ({ push, replace: vi.fn() }) }))

const actions = { loadDays: vi.fn(), loadSlots: vi.fn(), sendCode: vi.fn(), book: vi.fn(), serviceExists: vi.fn() }
vi.mock('../actions', () => ({
  loadDays: (...a: unknown[]) => actions.loadDays(...a),
  loadSlots: (...a: unknown[]) => actions.loadSlots(...a),
  sendCode: (...a: unknown[]) => actions.sendCode(...a),
  book: (...a: unknown[]) => actions.book(...a),
  serviceExists: (...a: unknown[]) => actions.serviceExists(...a),
}))

import { BookingFlow } from '../BookingFlow'

const service = { slug: 'endolift', name: 'اندولیفت', priceToman: 12_000_000, priceBasis: 'per_session' as const, durationMinutes: 90, notFor: null }
const alef = { id: '11111111-1111-1111-1111-111111111111', name: 'دکتر الف', title: null }
const be = { id: '22222222-2222-2222-2222-222222222222', name: 'دکتر ب', title: null }
const today = { jy: 1405, jm: 6, jd: 21 }
const month = Array.from({ length: 31 }, (_, i) => ({ day: { jy: 1405, jm: 6, jd: i + 1 }, free: i + 1 >= 21 ? 4 : 0 }))

function flow(over: Partial<Parameters<typeof BookingFlow>[0]> = {}) {
  return render(
    <BookingFlow service={service} doctors={[alef]} advisories={['بارداری']} today={today} maxHorizonDays={60} initialDays={month} {...over} />,
  )
}

const current = () => document.querySelector('[aria-current="step"]')?.textContent ?? ''

/**
 * A real tap, not `fireEvent.click`. A browser runs React's commit in the microtask checkpoint
 * between the click listeners and the button's default action, so a button React retypes
 * mid-click acts as what it has become; jsdom runs the default action first and never shows it
 * (whole-branch review C1). This holds the default action, lets React commit, then runs it on
 * the node as it now is.
 */
async function tap(el: HTMLElement) {
  el.addEventListener('click', (e) => e.preventDefault(), { once: true })
  fireEvent.click(el)
  await act(async () => {})
  if (el instanceof HTMLButtonElement && el.isConnected && el.type === 'submit' && !el.disabled) {
    await act(async () => { el.form?.requestSubmit(el) })
  }
}
const SENT = { ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } }

beforeEach(() => {
  localStorage.clear()
  push.mockReset()
  for (const f of Object.values(actions)) f.mockReset()
  actions.loadDays.mockResolvedValue({ ok: true, data: month })
  actions.loadSlots.mockResolvedValue({ ok: true, data: [540, 600, 660] })
})

describe('BookingFlow — arriving', () => {
  it('shows three steps with خدمت complete and زمان current on a deep link', () => {
    flow()
    expect(within(screen.getByRole('navigation', { name: 'مراحل نوبت‌گیری' })).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByRole('button', { name: /خدمت/ })).toBeInTheDocument()
    expect(current()).toContain('زمان')
    expect(screen.queryByRole('button', { name: /تأیید شماره/ })).toBeNull()
  })

  it('hides the doctor picker for one doctor and shows it for two', () => {
    const one = flow()
    expect(screen.queryByText('پزشک')).toBeNull()
    expect(screen.getByRole('grid')).toBeInTheDocument()
    one.unmount()
    flow({ doctors: [alef, be], initialDays: [] })
    expect(screen.getByText('پزشک')).toBeInTheDocument()
    expect(screen.getByText('ابتدا پزشک را انتخاب کنید')).toBeInTheDocument()
    expect(screen.queryByRole('grid')).toBeNull()
  })

  it('says no doctor is registered, not «pick a doctor», when there is none to pick', () => {
    flow({ doctors: [], initialDays: [] })
    expect(screen.getByText('در حال حاضر پزشکی برای این خدمت ثبت نشده است؛ لطفاً با کلینیک تماس بگیرید')).toBeInTheDocument()
    expect(screen.queryByText('ابتدا پزشک را انتخاب کنید')).toBeNull()
    expect(screen.queryByRole('grid')).toBeNull()
  })

  it('renders the advisory note at the bottom for someone who never saw the service page', () => {
    flow()
    expect(screen.getByText(/پیش از رزرو نوبت با کلینیک تماس بگیرید/)).toBeInTheDocument()
  })

  it('asks for a day under the week until one is picked, and picks none itself', async () => {
    flow()
    expect(screen.getByText('روز مورد نظر خود را انتخاب کنید')).toBeInTheDocument()
    expect(actions.loadSlots).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    await screen.findByRole('button', { name: '10:00' })
    expect(screen.queryByText('روز مورد نظر خود را انتخاب کنید')).toBeNull()
  })
})

describe('BookingFlow — picking a time', () => {
  it('loads the day\'s slots, holds a pick on the bar, moves to step ۳ on «ادامه», and saves the draft', async () => {
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    await waitFor(() => expect(actions.loadSlots).toHaveBeenCalledWith({ slug: 'endolift', staffId: alef.id, day: '1405/06/22' }))
    const chip = await screen.findByRole('button', { name: '10:00' })
    fireEvent.click(chip)
    const bar = screen.getByRole('region', { name: 'زمان انتخاب‌شده' })
    expect(bar).toHaveTextContent('یکشنبه 22 شهریور')
    expect(bar).toHaveTextContent('10:00')
    expect(current()).toContain('زمان')
    fireEvent.click(within(bar).getByRole('button', { name: 'ادامه' }))
    await waitFor(() => expect(current()).toContain('تأیید شماره'))
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')
    expect(draft).toMatchObject({ serviceSlug: 'endolift', staffId: alef.id, dateJalali: '1405-06-22', startMinutes: 600, step: 3 })
  })

  it('detaches «ادامه» on a tap instead of retyping it into step ۳\'s submit, so the tap cannot submit the phone form', async () => {
    const invalid = vi.fn()
    document.addEventListener('invalid', invalid, true)
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    fireEvent.click(await screen.findByRole('button', { name: '10:00' }))
    const go = screen.getByRole('button', { name: 'ادامه' })
    await tap(go)
    expect(await screen.findByRole('button', { name: 'ارسال کد' })).not.toBe(go)
    expect(go.isConnected).toBe(false)
    expect(invalid).not.toHaveBeenCalled()
    expect(actions.sendCode).not.toHaveBeenCalled()
    document.removeEventListener('invalid', invalid, true)
  })

  it('moves focus to the phone field on «ادامه», so the step change is announced', async () => {
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    fireEvent.click(await screen.findByRole('button', { name: '10:00' }))
    await tap(screen.getByRole('button', { name: 'ادامه' }))
    await waitFor(() => expect(screen.getByLabelText('شماره موبایل')).toHaveFocus())
  })

  it('says so when a day has nothing free', async () => {
    actions.loadSlots.mockResolvedValue({ ok: true, data: [] })
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    expect(await screen.findByText('برای این روز زمان خالی وجود ندارد')).toBeInTheDocument()
  })

  it('draws loading times as the table\'s own hairline rows, never boxes', async () => {
    // Released at the end: React 19 entangles async transitions, so a promise left pending keeps
    // `isPending` true for every later test in this file.
    let release!: (r: unknown) => void
    actions.loadSlots.mockReturnValue(new Promise((r) => { release = r }))
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    const loading = await screen.findByRole('status', { busy: true })
    expect(loading.querySelectorAll('.border-t.border-line')).toHaveLength(3)
    expect(loading.innerHTML).not.toMatch(/rounded-xl|bg-panel/)
    await act(async () => release({ ok: true, data: [] }))
  })

  it('draws the bar full-bleed, outside the page column, with its content in the column', async () => {
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    fireEvent.click(await screen.findByRole('button', { name: '10:00' }))
    const bar = screen.getByRole('region', { name: 'زمان انتخاب‌شده' })
    expect(bar.closest('.max-w-3xl')).toBeNull()
    expect(bar.firstElementChild?.className).toMatch(/\bmax-w-3xl\b/)
  })

  it('draws no bar until a time is chosen', async () => {
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    expect(await screen.findByRole('button', { name: '10:00' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'زمان انتخاب‌شده' })).toBeNull()
  })

  it('groups the free times into صبح / ظهر / عصر with a count each', async () => {
    actions.loadSlots.mockResolvedValue({ ok: true, data: [540, 600, 750, 900] })
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    await screen.findByRole('button', { name: '09:00' })
    const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(heads).toEqual(['صبح2 زمان آزاد', 'ظهر1 زمان آزاد', 'عصر1 زمان آزاد'])
  })
})

describe('BookingFlow — restoring', () => {
  it('restores step ۳ when the saved slot is still free', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'endolift', staffId: alef.id, dateJalali: '1405-06-22', startMinutes: 600, step: 3, savedAt: Date.now() }))
    flow()
    await waitFor(() => expect(current()).toContain('تأیید شماره'))
    const bar = screen.getByRole('region', { name: 'زمان انتخاب‌شده' })
    expect(bar).toHaveTextContent('22 شهریور')
    expect(bar).toHaveTextContent('10:00')
    // A page load is not a step change: nothing pulls focus (or the keyboard) up unasked.
    expect(document.activeElement).toBe(document.body)
  })

  it('restores a time picked but not continued: held on the bar, still on step ۲', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'endolift', staffId: alef.id, dateJalali: '1405-06-22', startMinutes: 600, step: 2, savedAt: Date.now() }))
    flow()
    const bar = await screen.findByRole('region', { name: 'زمان انتخاب‌شده' })
    expect(bar).toHaveTextContent('10:00')
    expect(screen.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'true')
    expect(current()).toContain('زمان')
    expect(within(bar).getByRole('button', { name: 'ادامه' })).toBeInTheDocument()
  })

  it('drops a draft\'s day once it has passed: no past week, no past day, no «رزرو شد» for a day that only ended', async () => {
    // A draft lives 24h, so one saved last evening is read the next morning.
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'endolift', staffId: alef.id, dateJalali: '1405-06-20', startMinutes: 600, step: 3, savedAt: Date.now() }))
    flow()
    await act(async () => {})
    expect(screen.getByText('روز مورد نظر خود را انتخاب کنید')).toBeInTheDocument()
    expect(screen.queryByRole('button', { pressed: true })).toBeNull()
    expect(screen.queryByText('این زمان در این فاصله رزرو شد؛ لطفاً زمان دیگری انتخاب کنید')).toBeNull()
    expect(actions.loadSlots).not.toHaveBeenCalled()
    expect(current()).toContain('زمان')
  })

  it('says so when a time picked but not continued was taken while away', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'endolift', staffId: alef.id, dateJalali: '1405-06-22', startMinutes: 600, step: 2, savedAt: Date.now() }))
    actions.loadSlots.mockResolvedValue({ ok: true, data: [540, 660] })
    flow()
    expect(await screen.findByText('این زمان در این فاصله رزرو شد؛ لطفاً زمان دیگری انتخاب کنید')).toBeInTheDocument()
    expect(current()).toContain('زمان')
    expect(screen.queryByRole('region', { name: 'زمان انتخاب‌شده' })).toBeNull()
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).toMatchObject({ dateJalali: '1405-06-22', startMinutes: null, step: 2 })
  })

  it('the named failure: slot taken while away → step ۲, date kept, plain message, no throw', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'endolift', staffId: alef.id, dateJalali: '1405-06-22', startMinutes: 600, step: 3, savedAt: Date.now() }))
    actions.loadSlots.mockResolvedValue({ ok: true, data: [540, 660] })
    flow()
    expect(await screen.findByText('این زمان در این فاصله رزرو شد؛ لطفاً زمان دیگری انتخاب کنید')).toBeInTheDocument()
    expect(current()).toContain('زمان')
    expect(screen.getByRole('button', { name: /^22 / })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ignores a draft for another service', () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'laser', staffId: alef.id, dateJalali: '1405-06-22', startMinutes: 600, step: 3, savedAt: Date.now() }))
    flow()
    expect(current()).toContain('زمان')
    expect(actions.loadSlots).not.toHaveBeenCalled()
  })

  it('does not restore the day onto the default doctor when the draft names a doctor who is gone', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'endolift', staffId: be.id, dateJalali: '1405-06-22', startMinutes: 600, step: 3, savedAt: Date.now() }))
    flow()
    await new Promise((r) => setTimeout(r, 0))
    expect(current()).toContain('زمان')
    expect(document.querySelector('[role="grid"] [aria-pressed="true"]')).toBeNull()
    expect(screen.queryByRole('region', { name: /^ساعت‌های/ })).toBeNull()
    expect(actions.loadSlots).not.toHaveBeenCalled()
  })
})

describe('BookingFlow — لغو', () => {
  it('asks inline, and on بله clears the draft and leaves to the list', () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'endolift', staffId: alef.id, dateJalali: null, startMinutes: null, step: 2, savedAt: Date.now() }))
    flow()
    fireEvent.click(screen.getByRole('button', { name: 'انصراف' }))
    expect(screen.getByText('مطمئن هستید؟')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'خیر' }))
    expect(screen.queryByText('مطمئن هستید؟')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'انصراف' }))
    fireEvent.click(screen.getByRole('button', { name: 'بله' }))
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
    expect(push).toHaveBeenCalledWith('/nobat')
  })
})

describe('BookingFlow — the phone and the code', () => {
  async function reachStep3() {
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    fireEvent.click(await screen.findByRole('button', { name: '10:00' }))
    await tap(screen.getByRole('button', { name: 'ادامه' }))
    await waitFor(() => expect(current()).toContain('تأیید شماره'))
  }

  it('leaves an empty phone to the server\'s Persian line: the form never asks the browser to validate', async () => {
    actions.sendCode.mockResolvedValue({ ok: false, error: 'شماره موبایل معتبر نیست' })
    await reachStep3()
    await tap(screen.getByRole('button', { name: 'ارسال کد' }))
    await waitFor(() => expect(actions.sendCode).toHaveBeenCalledWith({ phone: '' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('شماره موبایل معتبر نیست')
  })

  it('leaves an empty code to the server\'s Persian line too', async () => {
    actions.sendCode.mockResolvedValue(SENT)
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'wrong_code' } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    await tap(screen.getByRole('button', { name: 'ارسال کد' }))
    await screen.findByLabelText('کد پیامکی')
    await tap(screen.getByRole('button', { name: 'تأیید و ثبت نوبت' }))
    await waitFor(() => expect(actions.book).toHaveBeenCalledWith(expect.objectContaining({ code: '' })))
    expect(await screen.findByRole('alert')).toHaveTextContent('کد واردشده صحیح نیست')
  })

  it('moves focus to the code once it is sent, and back to the phone on «درخواست کد جدید»', async () => {
    actions.sendCode.mockResolvedValue(SENT)
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    await tap(screen.getByRole('button', { name: 'ارسال کد' }))
    await waitFor(() => expect(screen.getByLabelText('کد پیامکی')).toHaveFocus())
    await tap(screen.getByRole('button', { name: 'درخواست کد جدید' }))
    await waitFor(() => expect(screen.getByLabelText('شماره موبایل')).toHaveFocus())
  })

  it('moves focus to the chosen time when stepping back to «زمان»', async () => {
    await reachStep3()
    await tap(screen.getByRole('button', { name: /زمان/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: '10:00' })).toHaveFocus())
  })

  // A real tap focuses the pill, and Chrome drops focus to <body> once the pill is disabled while
  // the request runs (the focus fixup rule; jsdom keeps it on the pill, which is why each test
  // focuses it first). A refusal has to put focus somewhere, or it stays thrown to the top.
  it('puts focus back on the field a refusal is about: the phone, then the code', async () => {
    actions.sendCode.mockResolvedValueOnce({ ok: false, error: 'شماره موبایل معتبر نیست' }).mockResolvedValue(SENT)
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'wrong_code' } })
    await reachStep3()
    const send = screen.getByRole('button', { name: 'ارسال کد' })
    send.focus()
    await tap(send)
    expect(await screen.findByRole('alert')).toHaveTextContent('شماره موبایل معتبر نیست')
    await waitFor(() => expect(screen.getByLabelText('شماره موبایل')).toHaveFocus())
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    await tap(screen.getByRole('button', { name: 'ارسال کد' }))
    await screen.findByLabelText('کد پیامکی')
    const confirm = screen.getByRole('button', { name: 'تأیید و ثبت نوبت' })
    confirm.focus()
    await tap(confirm)
    expect(await screen.findByRole('alert')).toHaveTextContent('کد واردشده صحیح نیست')
    await waitFor(() => expect(screen.getByLabelText('کد پیامکی')).toHaveFocus())
  })

  it('puts focus on the phone field when an expired code sends the person back to it', async () => {
    actions.sendCode.mockResolvedValue(SENT)
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'code_expired' } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    await tap(screen.getByRole('button', { name: 'ارسال کد' }))
    await screen.findByLabelText('کد پیامکی')
    const confirm = screen.getByRole('button', { name: 'تأیید و ثبت نوبت' })
    confirm.focus()
    await tap(confirm)
    expect(await screen.findByRole('alert')).toHaveTextContent('کد منقضی شده است')
    await waitFor(() => expect(screen.getByLabelText('شماره موبایل')).toHaveFocus())
  })

  it('sends the code, then books, then shows the confirmation and clears the draft', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'booked' } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '۰۹۱۲۱۲۳۴۵۶۷' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    await waitFor(() => expect(actions.sendCode).toHaveBeenCalledWith({ phone: '912 123 4567' }))
    fireEvent.change(await screen.findByLabelText('کد پیامکی'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'تأیید و ثبت نوبت' }))
    await waitFor(() => expect(actions.book).toHaveBeenCalledWith(expect.objectContaining({
      slug: 'endolift', staffId: alef.id, day: '1405/06/22', startMinutes: 600,
      challengeId: '33333333-3333-3333-3333-333333333333', code: '123456',
    })))
    expect(await screen.findByText('نوبت شما ثبت شد')).toBeInTheDocument()
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
  })

  it('renders the confirmation: the day and time at poster scale, the service and doctor as a list, at 100%', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'booked' } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    fireEvent.change(await screen.findByLabelText('کد پیامکی'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'تأیید و ثبت نوبت' }))
    expect(await screen.findByText('نوبت شما ثبت شد')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('نوبت شما ثبت شد')
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('یکشنبه 22 شهریور 1405')
    expect(status).toHaveTextContent('10:00')
    const dl = status.querySelector('dl')
    expect(dl).not.toBeNull()
    for (const part of ['خدمت', 'اندولیفت', 'پزشک', 'دکتر الف']) expect(dl!.textContent).toContain(part)
    const back = screen.getByRole('link', { name: 'بازگشت به فهرست خدمات' })
    expect(back).toHaveAttribute('href', '/nobat')
    // the comp's .s-link margin-top:14px
    expect(back.className).toMatch(/\bmt-3\.5\b/)
  })

  it('shows a wrong code as an alert in the danger colour, not as plain text', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'wrong_code' } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    fireEvent.change(await screen.findByLabelText('کد پیامکی'), { target: { value: '000000' } })
    fireEvent.click(screen.getByRole('button', { name: 'تأیید و ثبت نوبت' }))
    const alert = await screen.findByRole('alert')
    expect(alert.className).toMatch(/text-danger/)
    expect(alert).toHaveTextContent('کد واردشده صحیح نیست')
  })

  it('shows a wrong code under the field and stays on step ۳', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'wrong_code' } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    fireEvent.change(await screen.findByLabelText('کد پیامکی'), { target: { value: '000000' } })
    fireEvent.click(screen.getByRole('button', { name: 'تأیید و ثبت نوبت' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('کد واردشده صحیح نیست')
    expect(current()).toContain('تأیید شماره')
  })

  it('drops back to step ۲ with the message when the slot was taken', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'slot_taken' } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    fireEvent.change(await screen.findByLabelText('کد پیامکی'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'تأیید و ثبت نوبت' }))
    expect(await screen.findByText('این زمان هم‌اکنون رزرو شد؛ لطفاً زمان دیگری انتخاب کنید')).toBeInTheDocument()
    expect(current()).toContain('زمان')
    expect(screen.getByRole('button', { name: /^22 / })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(screen.getByText('این زمان هم‌اکنون رزرو شد؛ لطفاً زمان دیگری انتخاب کنید')).toHaveFocus())
  })

  it('shows a refusal from the server as it was written', async () => {
    actions.sendCode.mockResolvedValue({ ok: false, error: 'چند لحظه صبر کن و دوباره کد بخواه' })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('چند لحظه صبر کن')
  })

  it('echoes the phone back as Latin digits only — no Persian digits, no spaces, no letters inside the ltr span', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '۰۹۱۲ ۱۲۳ ۴۵۶۷ خونه' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    await waitFor(() => expect(actions.sendCode).toHaveBeenCalledWith({ phone: '۰۹۱۲ ۱۲۳ ۴۵۶۷ خونه' }))
    const status = await screen.findByText(/ارسال شد/)
    expect(status.querySelector('[dir="ltr"]')?.textContent).toBe('09121234567')
    expect(status.textContent).not.toMatch(/[۰-۹٠-٩]/)
  })

  it('groups the number as it is typed after a fixed +98, 912 345 6789, in Latin digits', async () => {
    await reachStep3()
    const input = screen.getByLabelText('شماره موبایل')
    expect(input).toHaveAttribute('placeholder', '9** *** ****')
    const prefix = screen.getByText('+98')
    expect(prefix).toHaveAttribute('aria-hidden', 'true')
    expect(prefix.parentElement).toContainElement(input)
    fireEvent.change(input, { target: { value: '۰۹۱۲۳۴۵۶۷۸۹' } })
    expect(input).toHaveValue('912 345 6789')
    fireEvent.change(input, { target: { value: '+98 912 345 6789' } })
    expect(input).toHaveValue('912 345 6789')
  })

  it('echoes a clean number back with its +98, grouped', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    await reachStep3()
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    const status = await screen.findByText(/ارسال شد/)
    expect(status.querySelector('[dir="ltr"]')?.textContent).toBe('+98 912 123 4567')
  })

  it('keeps each step-3 pill on the full-bleed bar, outside its form, tied to it by id', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    await reachStep3()
    const send = screen.getByRole('button', { name: 'ارسال کد' })
    expect(send.closest('form')).toBeNull()
    expect(send).toHaveAttribute('form', screen.getByLabelText('شماره موبایل').closest('form')!.id)
    fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    fireEvent.click(send)
    const book = await screen.findByRole('button', { name: 'تأیید و ثبت نوبت' })
    expect(book.closest('form')).toBeNull()
    expect(book).toHaveAttribute('form', screen.getByLabelText('کد پیامکی').closest('form')!.id)
  })

  it('says where the code goes, under the phone field', async () => {
    await reachStep3()
    expect(screen.getByLabelText('شماره موبایل')).toHaveAccessibleDescription('کد تأیید به این شماره پیامک می‌شود.')
  })
})

describe('BookingFlow — guards', () => {
  const draft3 = () => localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, serviceSlug: 'endolift', staffId: alef.id, dateJalali: '1405-06-22', startMinutes: 600, step: 3, savedAt: Date.now() }))
  /** A `loadSlots` reply held back until the test releases it. */
  function deferred() {
    let release!: (v: unknown) => void
    const promise = new Promise((r) => { release = r })
    return { promise, release }
  }

  it('shows the generic line, not an error page, when an action rejects on the wire', async () => {
    actions.loadSlots.mockRejectedValue(new Error('fetch failed'))
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    expect(await screen.findByRole('alert')).toHaveTextContent(UNEXPECTED_MESSAGE)
    expect(screen.getByRole('grid')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^22 / })).toHaveAttribute('aria-pressed', 'true')
  })

  it('drops a slot list that arrives for a day no longer selected', async () => {
    const first = deferred()
    actions.loadSlots.mockImplementationOnce(() => first.promise).mockResolvedValueOnce({ ok: true, data: [660] })
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    fireEvent.click(screen.getByRole('button', { name: /^23 / }))
    expect(await screen.findByRole('button', { name: '11:00' })).toBeInTheDocument()
    await act(async () => { first.release({ ok: true, data: [540] }) })
    expect(screen.queryByRole('button', { name: '09:00' })).toBeNull()
    expect(screen.getByRole('button', { name: '11:00' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: /^ساعت‌های/ })).toHaveAccessibleName('ساعت‌های 1405/06/23')
  })

  it('shows «در حال بارگذاری…» for the new day instead of the previous day\'s chips', async () => {
    const second = deferred()
    actions.loadSlots.mockResolvedValueOnce({ ok: true, data: [540] }).mockImplementationOnce(() => second.promise)
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    expect(await screen.findByRole('button', { name: '09:00' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^23 / }))
    expect(screen.queryByRole('button', { name: '09:00' })).toBeNull()
    expect(screen.getByText('در حال بارگذاری…')).toBeInTheDocument()
    await act(async () => { second.release({ ok: true, data: [660] }) })
    expect(screen.getByRole('button', { name: '11:00' })).toBeInTheDocument()
  })

  it('drops a slot list that arrives for a doctor no longer selected, even on the same day', async () => {
    const forAlef = deferred()
    actions.loadSlots.mockImplementationOnce(() => forAlef.promise).mockResolvedValueOnce({ ok: true, data: [660] })
    flow({ doctors: [alef, be], initialDays: [] })
    // Days stay disabled until the doctor's month arrives, so wait for that before tapping.
    fireEvent.click(screen.getByRole('button', { name: 'دکتر الف' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^22 / })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    await waitFor(() => expect(actions.loadSlots).toHaveBeenCalledWith(expect.objectContaining({ staffId: alef.id })))
    fireEvent.click(screen.getByRole('button', { name: 'دکتر ب' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^22 / })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    expect(await screen.findByRole('button', { name: '11:00' })).toBeInTheDocument()
    await act(async () => { forAlef.release({ ok: true, data: [540] }) })
    expect(screen.queryByRole('button', { name: '09:00' })).toBeNull()
    expect(screen.getByRole('button', { name: '11:00' })).toBeInTheDocument()
  })

  it('drops a month that arrives for a month no longer shown', async () => {
    const mehr = deferred()
    actions.loadDays
      .mockImplementationOnce(() => mehr.promise)
      .mockResolvedValueOnce({ ok: true, data: [{ day: { jy: 1405, jm: 8, jd: 5 }, free: 2 }] })
    flow()
    fireEvent.click(screen.getByRole('button', { name: 'نمایش کل ماه' }))
    fireEvent.click(screen.getByRole('button', { name: 'ماه بعد' }))
    fireEvent.click(screen.getByRole('button', { name: 'ماه بعد' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^5 / })).toBeEnabled())
    await act(async () => { mehr.release({ ok: true, data: Array.from({ length: 30 }, (_, i) => ({ day: { jy: 1405, jm: 7, jd: i + 1 }, free: 3 })) }) })
    expect(screen.getByText(/آبان/)).toHaveTextContent('آبان 1405')
    expect(screen.getByRole('button', { name: /^5 / })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^6 / })).toBeDisabled()
  })

  it('never advances to step ۳ on a restored slot for a day the person has since left', async () => {
    draft3()
    const restore = deferred()
    actions.loadSlots.mockImplementationOnce(() => restore.promise).mockResolvedValueOnce({ ok: true, data: [540, 600, 660] })
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^23 / }))
    await waitFor(() => expect(actions.loadSlots).toHaveBeenCalledTimes(2))
    await act(async () => { restore.release({ ok: true, data: [600] }) })
    expect(current()).toContain('زمان')
    expect(screen.queryByRole('button', { name: 'ارسال کد' })).toBeNull()
    expect(screen.getByRole('button', { name: /^23 / })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('keeps the restored slot in the draft while it is being re-checked', async () => {
    draft3()
    const restore = deferred()
    actions.loadSlots.mockImplementationOnce(() => restore.promise)
    flow()
    await waitFor(() => expect(actions.loadSlots).toHaveBeenCalledTimes(1))
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).toMatchObject({ startMinutes: 600, step: 3 })
    await act(async () => { restore.release({ ok: true, data: [540, 600, 660] }) })
    expect(current()).toContain('تأیید شماره')
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).toMatchObject({ startMinutes: 600, step: 3 })
  })

  it('drops the restored slot from the draft once it is known to be gone', async () => {
    draft3()
    actions.loadSlots.mockResolvedValue({ ok: true, data: [540, 660] })
    flow()
    expect(await screen.findByText('این زمان در این فاصله رزرو شد؛ لطفاً زمان دیگری انتخاب کنید')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).toMatchObject({ dateJalali: '1405-06-22', startMinutes: null, step: 2 })
  })

  it('drops the slot-taken notice once another time is picked', async () => {
    actions.sendCode.mockResolvedValue({ ok: true, data: { challengeId: '33333333-3333-3333-3333-333333333333', expiresInSeconds: 300 } })
    actions.book.mockResolvedValue({ ok: true, data: { kind: 'slot_taken' } })
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    fireEvent.click(await screen.findByRole('button', { name: '10:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }))
    fireEvent.change(await screen.findByLabelText('شماره موبایل'), { target: { value: '09121234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }))
    fireEvent.change(await screen.findByLabelText('کد پیامکی'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'تأیید و ثبت نوبت' }))
    expect(await screen.findByText('این زمان هم‌اکنون رزرو شد؛ لطفاً زمان دیگری انتخاب کنید')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: '11:00' }))
    expect(screen.queryByText('این زمان هم‌اکنون رزرو شد؛ لطفاً زمان دیگری انتخاب کنید')).toBeNull()
    // The kept challenge and code must wait for «تأیید و ثبت نوبت»: a tap on «ادامه» books nothing.
    await tap(screen.getByRole('button', { name: 'ادامه' }))
    await waitFor(() => expect(current()).toContain('تأیید شماره'))
    expect(actions.book).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('نوبت شما ثبت شد')).toBeNull()
    // Step ۳ comes back on the code form (the challenge is live), so focus goes to the code.
    await waitFor(() => expect(screen.getByLabelText('کد پیامکی')).toHaveFocus())
  })

  it('keeps the chosen time when the selected day is tapped again', async () => {
    flow()
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    fireEvent.click(await screen.findByRole('button', { name: '10:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }))
    await waitFor(() => expect(current()).toContain('تأیید شماره'))
    fireEvent.click(screen.getByRole('button', { name: /زمان/ }))
    expect(screen.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /^22 / }))
    expect(screen.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'true')
    expect(actions.loadSlots).toHaveBeenCalledTimes(1)
  })
})
