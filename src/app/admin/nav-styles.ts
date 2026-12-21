const FOCUS = 'outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent'
const LINK = 'relative inline-flex min-h-11 items-center gap-1.5 text-sm min-[900px]:min-h-[60px]'

/**
 * The panel's bar (docs/admin-comps.html n1, the top of d-g1b): on a phone the mark and «خروج» on
 * one row and the links wrapping under a hairline; from 900px all three on one row. In RTL grid
 * column 1 is the right edge, so the mark sits right and «خروج» left.
 */
export const N = {
  bar: 'w-full border-b border-line bg-panel px-4 min-[900px]:px-8',
  inner: 'mx-auto grid w-full min-w-0 max-w-[1216px] grid-cols-[1fr_auto] items-center min-[900px]:grid-cols-[auto_1fr_auto] min-[900px]:gap-x-11',
  brand: 'col-start-1 row-start-1 flex min-h-[52px] items-center gap-2 text-[15px] font-bold',
  links: 'col-span-2 row-start-2 flex min-w-0 flex-wrap gap-x-[18px] border-t border-line min-[900px]:col-span-1 min-[900px]:col-start-2 min-[900px]:row-start-1 min-[900px]:gap-x-[26px] min-[900px]:border-t-0',
  link: `${LINK} font-medium text-ink ${FOCUS}`,
  current: `${LINK} font-bold text-accent after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t-[3px] after:bg-accent after:content-[''] ${FOCUS}`,
  badge: 'inline-grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1.5 text-xs font-bold leading-none text-on-accent',
  outForm: 'col-start-2 row-start-1 justify-self-end min-[900px]:col-start-3',
  out: `inline-flex min-h-11 items-center gap-1.5 text-sm text-soft min-[900px]:border-s min-[900px]:border-line min-[900px]:ps-5 ${FOCUS}`,
} as const
