/**
 * The flat lotus, inline so it takes `currentColor` — an imported .svg is a
 * URL and cannot. The same nine paths as src/orkide-mark.svg and the favicon;
 * Mark.test.ts holds the three equal. Three opacity tiers keep the layered
 * petals readable in one colour.
 */
export const LOTUS = [
  { d: 'M600 575C456 570 250 530 112 378C275 326 470 401 600 575Z', opacity: 0.55 },
  { d: 'M600 575C744 570 950 530 1088 378C925 326 730 401 600 575Z', opacity: 0.55 },
  { d: 'M600 575C453 662 232 653 88 570C236 480 442 502 600 575Z', opacity: 0.55 },
  { d: 'M600 575C747 662 968 653 1112 570C964 480 758 502 600 575Z', opacity: 0.55 },
  { d: 'M600 575C450 529 300 419 286 244C451 269 566 409 600 575Z', opacity: 0.78 },
  { d: 'M600 575C750 529 900 419 914 244C749 269 634 409 600 575Z', opacity: 0.78 },
  { d: 'M600 575C493 492 404 323 438 148C550 211 615 390 600 575Z', opacity: 1 },
  { d: 'M600 575C707 492 796 323 762 148C650 211 585 390 600 575Z', opacity: 1 },
  { d: 'M600 575C524 459 515 241 600 68C685 241 676 459 600 575Z', opacity: 1 },
] as const

/** `size` is the height in px; the width follows the lotus' 1024:594 frame. */
export function Mark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="88 68 1024 594"
      height={size}
      width={Math.round((size * 1024) / 594)}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {LOTUS.map((p) => (
        <path key={p.d} d={p.d} fillOpacity={p.opacity} />
      ))}
    </svg>
  )
}
