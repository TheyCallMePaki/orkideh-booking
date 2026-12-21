import { GROUP_LABEL, LINE_INPUT_LTR, LINK } from '@/app/(site)/nobat/styles'

const FOCUS = 'outline-offset-2 focus-visible:outline focus-visible:outline-2'

/**
 * The login, as Iliya picked it (docs/admin-comps.html l1b–l3b, «B», 2026-10-03): a slim lapis
 * strip with the mark, the title and its subline on white, the booking flow's +98 line field and
 * six code cells, one filled lapis pill under them. The field, the cells and the pill stop at
 * 420px so the clinic PC does not stretch them across the column.
 */
export const S = {
  page: 'flex min-h-screen w-full min-w-0 flex-col bg-ground text-ink',
  strip: 'w-full bg-accent text-on-accent',
  stripInner: 'mx-auto flex h-16 w-full min-w-0 max-w-3xl items-center gap-2 px-5 text-lg font-bold',
  body: 'mx-auto w-full min-w-0 max-w-3xl px-5 pt-10 pb-8',
  title: 'text-[30px] font-bold leading-[1.2]',
  sub: 'mt-1.5 mb-[30px] text-[15px] text-soft',
  form: 'flex w-full min-w-0 flex-col',
  label: GROUP_LABEL,
  phoneWrap: 'relative w-full max-w-[420px]',
  prefix: 'pointer-events-none absolute inset-y-0 left-0 flex items-center text-[30px] font-medium text-soft',
  phone: `${LINE_INPUT_LTR} h-16 pl-[2.1em] text-[30px] font-medium`,
  reply: 'mb-[22px] max-w-[420px] text-sm leading-[1.8] text-soft',
  replyNumber: 'font-medium text-ink',
  code: 'w-full max-w-[420px]',
  hint: 'mt-3 text-[13px] leading-[1.8] text-soft',
  error: 'mt-4 flex items-start gap-2 text-[15px] font-medium text-danger',
  errorIcon: 'mt-1 shrink-0',
  primary: `mt-7 flex h-[52px] w-full max-w-[420px] items-center justify-center gap-1.5 rounded-full bg-accent text-[17px] font-bold text-on-accent ${FOCUS} focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-70`,
  link: `mt-3 ${LINK}`,
} as const
