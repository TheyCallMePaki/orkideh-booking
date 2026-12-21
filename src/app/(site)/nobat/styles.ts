/* ── The «درشت‌نویس» world (2026-09-24) — docs/booking-directions.html, phone 2 and the second sheet.
   An accent field on top, hairlines instead of boxes, one deep bar or band per page. ── */

const FOCUS = 'outline-offset-2 focus-visible:outline focus-visible:outline-2'

/** «رزرو نوبت» in the header where a page asks for it: a white outline pill on the accent field. */
export const FIELD_CTA = `inline-flex min-h-11 items-center rounded-full border-[1.5px] border-on-accent/60 px-4 text-sm font-bold text-on-accent ${FOCUS} focus-visible:outline-on-accent`

/** A quiet text control on the field — «انصراف», «خیر». */
export const FIELD_LINK = `inline-flex min-h-11 items-center text-sm text-on-field underline decoration-on-accent/35 underline-offset-[5px] ${FOCUS} focus-visible:outline-on-accent`

/** The one filled control on the field — «بله» when cancelling. 36px pill, 44px hit area. */
export const FIELD_PILL = `relative inline-flex h-9 items-center rounded-full bg-on-accent px-3.5 text-sm font-bold text-accent before:absolute before:-inset-1 before:content-[''] ${FOCUS} focus-visible:outline-on-accent`

/** The deep bar pinned to the bottom of steps ۲–۳: the chosen day small, the time large, the step's pill. Full-bleed at every width like BAND; BAR_ROW keeps its content in the page column. */
export const BAR = 'sticky bottom-0 z-10 mt-8 w-full bg-accent-deep text-on-accent'
export const BAR_ROW = 'mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-5 pt-4 pb-6'

/** The white pill on the bar: «ادامه», «ارسال کد», «تأیید و ثبت نوبت». */
export const BAR_BUTTON = `flex h-[52px] shrink-0 items-center gap-1.5 rounded-full bg-on-accent px-6 text-[17px] font-bold text-accent ${FOCUS} focus-visible:outline-on-accent disabled:cursor-not-allowed disabled:opacity-70`

/** A page's one action as a full-bleed deep band (service page, 404, error). BAND is the link or button; BAND_ROW keeps its content in the page column; BAND_ICON is the white circle. */
export const BAND = 'block w-full bg-accent-deep text-on-accent outline-offset-[-4px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-accent'
export const BAND_ROW = 'mx-auto flex h-[74px] w-full max-w-3xl items-center justify-between px-5 text-[20px] font-bold'
export const BAND_ICON = 'grid h-[46px] w-[46px] place-items-center rounded-full bg-on-accent text-accent'

/** A text link in the white body: accent, underlined, 44px tall for the thumb. */
export const LINK = `inline-flex min-h-11 items-center self-start text-[15px] text-accent underline decoration-link-line underline-offset-[6px] ${FOCUS} focus-visible:outline-accent`

/** The small bold label over a field or a group of times. */
export const GROUP_LABEL = 'text-[13px] font-bold text-soft'

/** An input drawn as a line: 1.5px underline, 2px accent when focused, danger when refused. Height and type size per field. */
const LINE = 'block w-full min-w-0 rounded-none border-0 border-b-[1.5px] border-line-strong bg-transparent px-0 text-ink caret-accent outline-none placeholder:text-placeholder focus:border-b-2 focus:border-accent aria-invalid:border-danger'
export const LINE_INPUT = `${LINE} text-right`
/** The same line for the phone, an ltr number that starts at the left edge after its fixed +98. */
export const LINE_INPUT_LTR = `${LINE} text-left`

/** A free time in the typeset table: a hairline above, 19px; the chosen one filled. */
export const TIME = 'h-[50px] border-t border-line text-[19px] font-medium text-ink outline-offset-[-2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent aria-pressed:rounded-xl aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-on-accent'

/** A doctor in the step ۲ picker: a hairline row; the chosen one bold accent with a tick. */
export const DOCTOR = 'flex min-h-12 w-full items-center justify-between gap-3 border-t border-line text-right text-[17px] font-medium text-ink last-of-type:border-b outline-offset-[-2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent aria-pressed:font-bold aria-pressed:text-accent'
