'use client'

import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ProgressBar } from './ProgressBar'
import { STEPS } from './steps'
import { JalaliMonth } from './JalaliMonth'
import { ServicePoster } from './ServicePoster'
import { AdvisoryNote } from './AdvisoryNote'
import { book, loadDays, loadSlots, sendCode } from './actions'
import { clearDraft, readDraft, safeStorage, writeDraft } from './draft'
import { groupSlots } from './slot-groups'
import { columnOf } from './week'
import { echoPhone, editPhone } from './phone-group'
import type { ServiceCardData } from './ServiceCard'
import {
  BAR, BAR_BUTTON, BAR_ROW, DOCTOR, FIELD_LINK, FIELD_PILL, GROUP_LABEL, LINE_INPUT, LINE_INPUT_LTR, LINK, TIME,
} from './styles'
import { Alert, ChevronNext, Message, Tick } from './icons'
import { OtpInput } from './OtpInput'
import { Field } from '../Field'
import { Header } from '../Header'
import { settle } from '@/lib/settle'
import { formatHm } from '@/modules/booking/time/clock'
import {
  JALALI_MONTHS, WEEKDAY_NAMES_FA, addJalaliDays, formatJalali, monthLength, parseJalaliInput, sameDay, type JalaliDay,
} from '@/modules/booking/lib/jalali'
import type { DayAvailability } from '@/modules/booking/availability'

/** Only `import type` from `availability` — a value import would drag the repos into the browser bundle. */

type Doctor = { id: string; name: string; title: string | null }

const SLOT_GONE_ON_RESTORE = 'این زمان در این فاصله رزرو شد؛ لطفاً زمان دیگری انتخاب کنید'
const SLOT_TAKEN = 'این زمان هم‌اکنون رزرو شد؛ لطفاً زمان دیگری انتخاب کنید'

/** Step ۳'s two forms; their pills sit on the full-bleed bar, outside them, and submit through `form=`. */
const PHONE_FORM = 'booking-phone-form'
const CODE_FORM = 'booking-code-form'

/** `1405-06-22` for the draft; the actions take `1405/06/22`. Both parse. */
const draftDate = (d: JalaliDay) => formatJalali(d).replace(/\//g, '-')

/** The draft is what the screen shows: index 2 is the human step 3. */
function draftOf(slug: string, s: { staffId: string | null; day: JalaliDay | null; slot: number | null; stepIndex: number }) {
  return {
    serviceSlug: slug,
    staffId: s.staffId,
    dateJalali: s.day ? draftDate(s.day) : null,
    startMinutes: s.slot,
    step: s.stepIndex === 2 ? 3 as const : 2 as const,
  }
}

/** The deep bar of steps ۲–۳: the chosen day small, the time large, and the step's one button. */
function Bar({ day, slot, children }: { day: JalaliDay; slot: number; children: ReactNode }) {
  return (
    <div role="region" aria-label="زمان انتخاب‌شده" className={BAR}>
      <div className={BAR_ROW}>
        <p className="min-w-0">
          <span className="block text-[13px] text-on-field">
            {WEEKDAY_NAMES_FA[columnOf(day.jy, day.jm, day.jd)]} <span dir="ltr">{day.jd}</span> {JALALI_MONTHS[day.jm - 1]}
          </span>
          <span dir="ltr" className="block text-right text-[30px] font-bold leading-[1.1] tracking-[-0.02em]">{formatHm(slot)}</span>
        </p>
        {children}
      </div>
    </div>
  )
}

/** A refusal or a failure, under what caused it: the danger colour and the alert mark — never a boxed banner. */
function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-4 flex items-start gap-2 text-[15px] font-medium text-danger">
      <span className="mt-1 shrink-0"><Alert /></span>
      <span className="min-w-0">{children}</span>
    </p>
  )
}

/**
 * Steps ۲ and ۳. Step ۱ was completed by arriving here with a service.
 *
 * Index 0 = خدمت (done), 1 = زمان, 2 = تأیید شماره. The draft's `step` is
 * the human number (2 or 3).
 *
 * Nothing the browser holds is trusted: the day's slots come from the
 * server every time the day changes, and a restored slot is kept only if it
 * is still in that list. The phone is sent once to get a code; the booking
 * carries the challenge id and the code, never the phone.
 */
export function BookingFlow({
  service, doctors, advisories, today, maxHorizonDays, initialDays,
}: {
  service: ServiceCardData
  doctors: Doctor[]
  advisories: string[]
  today: JalaliDay
  maxHorizonDays: number
  initialDays: DayAvailability[]
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  const [stepIndex, setStepIndex] = useState(1)
  const [staffId, setStaffId] = useState<string | null>(doctors.length === 1 ? doctors[0].id : null)
  const [month, setMonth] = useState({ jy: today.jy, jm: today.jm })
  const [days, setDays] = useState<DayAvailability[]>(initialDays)
  const [day, setDay] = useState<JalaliDay | null>(null)
  const [slots, setSlots] = useState<number[] | null>(null)
  const [slot, setSlot] = useState<number | null>(null)
  const [slotsVersion, setSlotsVersion] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [challenge, setChallenge] = useState<{ id: string } | null>(null)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  /** What was actually booked — captured when the reply lands, not read off the live state. */
  const [booked, setBooked] = useState<{ staffId: string; day: JalaliDay; slot: number } | null>(null)

  /** A saved time under re-check: held on the bar either way, and step ۳ only if it was saved there. */
  const restoreSlot = useRef<{ minutes: number; step: 2 | 3 } | null>(null)
  /**
   * Where focus goes after a step change the person asked for. The control they pressed is
   * gone (or became something else), and focus left on <body> throws a screen reader to the top
   * of the page. Set by the handler, spent by the effect below; a restore on load never sets it.
   * A refusal sets it too: the pill is disabled while its request runs, and Chrome drops a
   * disabled element's focus to <body> (the focus fixup rule), so it goes to the field instead.
   */
  const focusNext = useRef<'phone' | 'code' | 'notice' | 'slot' | null>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const noticeRef = useRef<HTMLParagraphElement>(null)
  const slotRef = useRef<HTMLButtonElement>(null)
  /** Tickets: a reply is applied only if its request is still the latest for that effect. */
  const daysRequest = useRef(0)
  const slotsRequest = useRef(0)
  const mounted = useRef(false)
  const skipInitialDays = useRef(initialDays.length > 0)

  const doctor = doctors.find((d) => d.id === staffId) ?? null
  const lastDay = addJalaliDays(today, maxHorizonDays)
  const canPrev = month.jy > today.jy || (month.jy === today.jy && month.jm > today.jm)
  const canNext = month.jy < lastDay.jy || (month.jy === lastDay.jy && month.jm < lastDay.jm)

  // 1. Restore the draft once, before anything is written.
  useEffect(() => {
    const store = safeStorage()
    if (!store) return
    const d = readDraft(store, Date.now())
    if (!d || d.serviceSlug !== service.slug) return
    // Sync from an external system, not derived state: localStorage cannot be read during
    // the SSR render, so a `useState` initialiser would hydrate differently from the server.
    if (d.staffId) {
      // A doctor who no longer performs the service: nothing below may land on the default one.
      if (!doctors.some((x) => x.id === d.staffId)) return
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStaffId(d.staffId)
    }
    if (d.dateJalali) {
      const restored = parseJalaliInput(d.dateJalali)
      // A draft lives 24h, so last evening's is read this morning: a day that has passed is
      // dropped with its time, never shown as a past week with «رزرو شد» for a day that only ended.
      const ord = (x: JalaliDay) => x.jy * 10_000 + x.jm * 100 + x.jd
      if (restored && ord(restored) >= ord(today)) {
        setMonth({ jy: restored.jy, jm: restored.jm })
        setDay(restored)
        // A time picked but not continued is saved too (step 2): it comes back on the bar, not as step ۳.
        if (d.startMinutes !== null) restoreSlot.current = { minutes: d.startMinutes, step: d.step === 3 ? 3 : 2 }
      }
    }
    // Runs once; the values it reads are the props at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 2. The month's availability, whenever the doctor or the month changes.
  useEffect(() => {
    const ticket = ++daysRequest.current
    if (!staffId) return
    if (skipInitialDays.current) { skipInitialDays.current = false; return }
    startTransition(async () => {
      const r = await settle(() => loadDays({
        slug: service.slug, staffId,
        from: formatJalali({ jy: month.jy, jm: month.jm, jd: 1 }),
        days: monthLength(month.jy, month.jm),
      }))
      if (ticket !== daysRequest.current) return
      if (r.ok) setDays(r.data)
      else setError(r.error)
    })
  }, [service.slug, staffId, month.jy, month.jm])

  // 3. The day's slots, whenever the day changes — and the one place a restored slot is re-checked.
  // A reply for a day or a doctor the person has since left is dropped before it touches anything;
  // a refusal or a transport failure retires the restore hint so it cannot attach to another day.
  useEffect(() => {
    const ticket = ++slotsRequest.current
    if (!staffId || !day) return
    startTransition(async () => {
      const r = await settle(() => loadSlots({ slug: service.slug, staffId, day: formatJalali(day) }))
      if (ticket !== slotsRequest.current) return
      if (!r.ok) { restoreSlot.current = null; setError(r.error); return }
      setSlots(r.data)
      const wanted = restoreSlot.current
      if (wanted === null) return
      restoreSlot.current = null
      if (r.data.includes(wanted.minutes)) {
        setSlot(wanted.minutes)
        if (wanted.step === 3) setStepIndex(2)
      } else {
        setNotice(SLOT_GONE_ON_RESTORE)
        setStepIndex(1)
        // Nothing effect 4 watches changes here, so the dead hint is dropped from the draft now.
        const store = safeStorage()
        if (store) writeDraft(store, draftOf(service.slug, { staffId, day, slot: null, stepIndex: 1 }), Date.now())
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service.slug, staffId, day?.jy, day?.jm, day?.jd, slotsVersion])

  // 4. Save progress after every change, but not on the mount that reads it.
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return }
    const store = safeStorage()
    // A restored slot is a hint under re-check; writing before the answer would downgrade it.
    if (!store || booked || restoreSlot.current !== null) return
    writeDraft(store, draftOf(service.slug, { staffId, day, slot, stepIndex }), Date.now())
  }, [service.slug, staffId, day, slot, stepIndex, booked])

  // 5. Focus follows a step change the person made (see `focusNext`).
  useEffect(() => {
    const target = focusNext.current
    if (!target) return
    focusNext.current = null
    const el = { phone: phoneRef, code: codeRef, notice: noticeRef, slot: slotRef }[target].current
    el?.focus()
  }, [stepIndex, challenge, notice, error])

  function pickDoctor(id: string) {
    restoreSlot.current = null
    setStaffId(id); setDay(null); setSlot(null); setSlots(null); setNotice(null); setError(null)
  }
  function pickDay(d: JalaliDay) {
    // Re-tapping the selected day keeps the chosen chip; only a different day clears it, shows
    // «در حال بارگذاری…» in place of the old day's chips, and retires the old day's restore hint.
    setDay(d)
    if (!day || !sameDay(day, d)) { restoreSlot.current = null; setSlot(null); setSlots(null) }
    setNotice(null); setError(null)
  }
  function pickSlot(m: number) {
    setSlot(m); setNotice(null); setError(null)
  }
  /** «ادامه» on the bar: step ۳ only once a time is held (the approved comp — pick, then continue). */
  function proceed() {
    if (slot === null) return
    // A live challenge (kept through slot_taken) brings step ۳ back on the code, not the phone.
    focusNext.current = challenge ? 'code' : 'phone'
    setStepIndex(2); setError(null)
  }
  function back(index: number) {
    if (index === 0) {
      // Step ۱ is the service list; a kept draft would bounce straight back here.
      const store = safeStorage()
      if (store) clearDraft(store)
      router.push('/nobat')
      return
    }
    if (index === 1) focusNext.current = 'slot'
    setStepIndex(index); setError(null)
  }
  function cancel() {
    const store = safeStorage()
    if (store) clearDraft(store)
    router.push('/nobat')
  }

  function onSendCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const r = await settle(() => sendCode({ phone }))
      if (r.ok) { focusNext.current = 'code'; setChallenge({ id: r.data.challengeId }) }
      else { focusNext.current = 'phone'; setError(r.error) }
    })
  }

  function onBook(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!staffId || !day || slot === null || !challenge) return
    setError(null)
    startTransition(async () => {
      const r = await settle(() => book({
        slug: service.slug, staffId, day: formatJalali(day), startMinutes: slot,
        challengeId: challenge.id, code, name: name || undefined,
      }))
      if (!r.ok) { focusNext.current = 'code'; setError(r.error); return }
      switch (r.data.kind) {
        case 'booked': {
          const store = safeStorage()
          if (store) clearDraft(store)
          // The closure's doctor/day/slot are what was sent; the live state may have moved
          // on while the request was in flight (the stepper's back buttons stay enabled).
          setBooked({ staffId, day, slot })
          return
        }
        case 'wrong_code':
          focusNext.current = 'code'
          setError('کد واردشده صحیح نیست'); return
        case 'code_expired':
          focusNext.current = 'phone'
          setChallenge(null); setCode(''); setError('کد منقضی شده است؛ لطفاً کد جدید درخواست کنید'); return
        case 'slot_taken':
          focusNext.current = 'notice'
          setNotice(SLOT_TAKEN); setStepIndex(1); setSlot(null); setSlotsVersion((v) => v + 1); return
        case 'refused':
          focusNext.current = 'code'
          setError(r.data.message); return
      }
    })
  }

  if (booked) {
    const doctorName = doctors.find((d) => d.id === booked.staffId)?.name
    const row = 'flex min-h-[50px] items-center border-b border-on-accent/22'
    return (
      <>
        <Field className="pb-2">
          <Header />
          <ProgressBar steps={STEPS} current={STEPS.length} />
          <section role="status" className="flex w-full min-w-0 flex-col">
            <span className="mt-8 grid h-[60px] w-[60px] place-items-center rounded-full border-2 border-on-accent/50">
              <Tick size={28} />
            </span>
            <h1 className="mt-[18px] text-[30px] font-bold leading-[1.3]">نوبت شما ثبت شد</h1>
            <p className="mt-[22px]">
              <span className="block text-[20px] font-bold">
                {WEEKDAY_NAMES_FA[columnOf(booked.day.jy, booked.day.jm, booked.day.jd)]}{' '}
                <span dir="ltr">{booked.day.jd}</span> {JALALI_MONTHS[booked.day.jm - 1]} <span dir="ltr">{booked.day.jy}</span>
              </span>
              <span dir="ltr" className="mt-0.5 block text-right text-[84px] font-bold leading-none tracking-[-0.04em]">
                {formatHm(booked.slot)}
              </span>
            </p>
            <dl className="mt-6 grid grid-cols-[auto_1fr] border-t border-on-accent/22">
              <dt className={`${row} pe-7 text-[13px] text-on-field`}>خدمت</dt>
              <dd className={`${row} min-w-0 text-[17px] font-bold`}>{service.name}</dd>
              {doctorName && (
                <>
                  <dt className={`${row} pe-7 text-[13px] text-on-field`}>پزشک</dt>
                  <dd className={`${row} min-w-0 text-[17px] font-bold`}>{doctorName}</dd>
                </>
              )}
            </dl>
            <p className="mt-[18px] flex items-center gap-2 text-sm text-on-field">
              <Message />
              پیامک تأیید برای شما ارسال می‌شود.
            </p>
          </section>
        </Field>
        <div className="mx-auto w-full min-w-0 max-w-3xl px-5 pt-2 pb-3">
          <Link href="/nobat" prefetch={false} className={`mt-3.5 ${LINK}`}>بازگشت به فهرست خدمات</Link>
        </div>
      </>
    )
  }

  const cancelControl = confirmingCancel ? (
    <span className="flex items-center gap-2.5 text-sm">
      <span>مطمئن هستید؟</span>
      <button type="button" className={FIELD_PILL} onClick={cancel}>بله</button>
      <button type="button" className={FIELD_LINK} onClick={() => setConfirmingCancel(false)}>خیر</button>
    </span>
  ) : (
    <button type="button" className={FIELD_LINK} onClick={() => setConfirmingCancel(true)}>انصراف</button>
  )

  /**
   * The one deep bar, for whichever step holds a time: «ادامه» on step ۲, the form's pill on step ۳.
   * The two buttons carry different keys, so «ادامه» is removed rather than retyped. Without them
   * React reuses the one <button>: a real tap commits the step change in the microtask checkpoint
   * before the browser's default action, and the default action then runs on what the node has
   * become — the step-۳ submit (whole-branch review C1). `fireEvent` and a scripted `.click()`
   * never show this; the tests' `tap` and the walk's CDP taps do.
   */
  let bar: ReactNode = null
  if (day && slot !== null && stepIndex === 1) {
    bar = (
      <Bar day={day} slot={slot}>
        <button key="proceed" type="button" className={BAR_BUTTON} onClick={proceed}>
          ادامه
          <ChevronNext />
        </button>
      </Bar>
    )
  } else if (day && slot !== null && stepIndex === 2) {
    bar = (
      <Bar day={day} slot={slot}>
        <button key="submit" type="submit" form={challenge ? CODE_FORM : PHONE_FORM} className={BAR_BUTTON} disabled={pending} aria-busy={pending}>
          {pending ? 'در حال ارسال…' : challenge ? 'تأیید و ثبت نوبت' : 'ارسال کد'}
          <ChevronNext />
        </button>
      </Bar>
    )
  }

  return (
    <>
      <Field>
        <Header trailing={cancelControl} />
        <ProgressBar steps={STEPS} current={stepIndex} onBack={back} />
        <ServicePoster service={service} doctor={doctor?.name ?? null} />
      </Field>
      {/* The column and the full-bleed bar are siblings in one wrapper, so the sticky bar keeps the whole step as its range. */}
      <div className="flex w-full min-w-0 flex-1 flex-col">
        <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col px-5 pt-[22px]">
          {stepIndex === 1 && (
            <section aria-label="انتخاب زمان" className="flex w-full min-w-0 flex-col">
              {doctors.length > 1 && (
                <fieldset className="mb-5 min-w-0">
                  <legend className={`pb-2 ${GROUP_LABEL}`}>پزشک</legend>
                  {doctors.map((d) => (
                    <button key={d.id} type="button" className={DOCTOR} aria-pressed={staffId === d.id} onClick={() => pickDoctor(d.id)}>
                      <span className="min-w-0">{d.name}</span>
                      {staffId === d.id && <Tick />}
                    </button>
                  ))}
                </fieldset>
              )}
              {doctors.length === 0 ? (
                <p className="text-[15px] text-soft">در حال حاضر پزشکی برای این خدمت ثبت نشده است؛ لطفاً با کلینیک تماس بگیرید</p>
              ) : !staffId ? (
                <p className="text-[15px] text-soft">ابتدا پزشک را انتخاب کنید</p>
              ) : (
                <JalaliMonth
                  jy={month.jy} jm={month.jm} days={days} selected={day}
                  canPrev={canPrev} canNext={canNext}
                  onPrev={() => setMonth(addMonths(month, -1))}
                  onNext={() => setMonth(addMonths(month, 1))}
                  onSelect={pickDay}
                />
              )}
              {staffId && !day && <p className="mt-1 text-[15px] text-soft">روز مورد نظر خود را انتخاب کنید</p>}
              {staffId && day && (
                <section aria-label={`ساعت‌های ${formatJalali(day)}`} className="flex w-full min-w-0 flex-col">
                  {slots === null ? (
                    // The table's own geometry while it loads: a label line, then hairline rows of four cells.
                    <div role="status" aria-busy="true" className="mt-3.5 flex flex-col">
                      <span aria-hidden="true" className="flex h-[26px] items-start pt-1.5">
                        <span className="h-1.5 w-9 rounded-full bg-line" />
                      </span>
                      {[0, 1, 2].map((i) => (
                        <div key={i} aria-hidden="true" className="grid h-[50px] grid-cols-4 border-t border-line">
                          {[0, 1, 2, 3].map((c) => (
                            <span key={c} className="grid place-items-center">
                              <span className="h-1.5 w-10 rounded-full bg-line motion-safe:animate-pulse" />
                            </span>
                          ))}
                        </div>
                      ))}
                      <span className="sr-only">در حال بارگذاری…</span>
                    </div>
                  ) : slots.length === 0 ? (
                    <p className="mt-3.5 text-[15px] text-soft">برای این روز زمان خالی وجود ندارد</p>
                  ) : (
                    groupSlots(slots).map((g) => (
                      <div key={g.key} className="mt-3.5">
                        <h3 className="flex justify-between pb-1.5 text-[13px] font-bold text-soft">
                          {g.label}
                          <span className="font-normal"><span dir="ltr">{g.slots.length}</span> زمان آزاد</span>
                        </h3>
                        <div className="grid grid-cols-4">
                          {g.slots.map((m) => (
                            <button key={m} ref={slot === m ? slotRef : undefined} type="button" className={TIME} aria-pressed={slot === m} onClick={() => pickSlot(m)} dir="ltr">
                              {formatHm(m)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </section>
              )}
              {notice && <p ref={noticeRef} tabIndex={-1} role="status" className="mt-4 text-[15px] text-ink">{notice}</p>}
              {error && <ErrorLine>{error}</ErrorLine>}
            </section>
          )}

          {stepIndex === 2 && day && slot !== null && (
            <section aria-label="تأیید شماره" className="flex w-full min-w-0 flex-col">
              {!challenge ? (
                // noValidate: an empty field is refused by the server's formal Persian line, never by
                // the browser's own bubble in the device's language. `required` stays for screen readers.
                <form id={PHONE_FORM} onSubmit={onSendCode} noValidate className="flex w-full min-w-0 flex-col">
                  <label htmlFor="booking-phone" className={GROUP_LABEL}>شماره موبایل</label>
                  <div dir="ltr" className="relative">
                    {/* Drawn, not typed: the field holds 912 345 6789 and the server takes it as +98. */}
                    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 flex items-center text-[30px] font-medium text-soft">+98</span>
                    <input
                      id="booking-phone"
                      ref={phoneRef}
                      className={`${LINE_INPUT_LTR} h-16 pl-[2.1em] text-[30px] font-medium`}
                      type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="9** *** ****" maxLength={30}
                      value={phone}
                      onChange={(e) => {
                        // Grouped as it is typed. The DOM value is set here, with the caret, so React's
                        // re-render finds nothing to change and leaves the caret where the person typed.
                        const input = e.target
                        const forward = (e.nativeEvent as InputEvent).inputType === 'deleteContentForward'
                        const next = editPhone(phone, input.value, input.selectionStart ?? input.value.length, forward)
                        if (next.value !== input.value) {
                          input.value = next.value
                          input.setSelectionRange(next.caret, next.caret)
                        }
                        setPhone(next.value)
                      }}
                      required
                      aria-describedby="booking-phone-hint" aria-invalid={error ? true : undefined}
                    />
                  </div>
                  <p id="booking-phone-hint" className="mt-2.5 text-[13px] text-soft">کد تأیید به این شماره پیامک می‌شود.</p>
                  <label htmlFor="booking-name" className={`mt-7 ${GROUP_LABEL}`}>نام (اختیاری)</label>
                  <input
                    id="booking-name"
                    className={`${LINE_INPUT} h-[52px] text-[20px]`}
                    type="text" autoComplete="name" maxLength={120}
                    value={name} onChange={(e) => setName(e.target.value)}
                  />
                  {notice && <p role="status" className="mt-4 text-[15px] text-ink">{notice}</p>}
                  {error && <ErrorLine>{error}</ErrorLine>}
                </form>
              ) : (
                <form id={CODE_FORM} onSubmit={onBook} noValidate className="flex w-full min-w-0 flex-col">
                  <p className="mb-5 text-sm text-soft">
                    کد به <span dir="ltr" className="font-medium text-ink">{echoPhone(phone)}</span> ارسال شد
                  </p>
                  <label htmlFor="booking-code" className={GROUP_LABEL}>کد پیامکی</label>
                  <OtpInput id="booking-code" ref={codeRef} value={code} onChange={setCode} invalid={Boolean(error)} />
                  {notice && <p role="status" className="mt-4 text-[15px] text-ink">{notice}</p>}
                  {error && <ErrorLine>{error}</ErrorLine>}
                  <button type="button" className={`mt-3.5 ${LINK}`} onClick={() => { focusNext.current = 'phone'; setChallenge(null) }}>درخواست کد جدید</button>
                </form>
              )}
            </section>
          )}
        </div>
        {bar}
        <div className="mx-auto w-full min-w-0 max-w-3xl px-5">
          <AdvisoryNote items={advisories} />
        </div>
      </div>
    </>
  )
}

function addMonths(m: { jy: number; jm: number }, delta: number) {
  const idx = m.jy * 12 + (m.jm - 1) + delta
  return { jy: Math.floor(idx / 12), jm: (idx % 12) + 1 }
}
