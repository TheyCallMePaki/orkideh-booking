/**
 * Wall-clock times, and the one safe bridge between them and instants.
 *
 * Working hours are wall-clock facts — "the clinic opens at nine" is true in
 * every season regardless of what the offset happens to be that week. So hours
 * are stored as `HH:MM` plus the business's IANA zone, and only ever become an
 * instant here, for one concrete date.
 *
 * Storing an offset (`+03:30`) instead of a zone name is the failure this file
 * exists to prevent: an offset is correct until the government changes it, and
 * then every future appointment is silently an hour out. Iran dropped DST in
 * 2022; the code must not assume it stays dropped.
 */

const HM = /^([01]\d|2[0-3]):([0-5]\d)$/

/** `"09:30"` → minutes since midnight. Throws rather than returning NaN. */
export function parseHm(s: string): number {
  const m = HM.exec(s)
  if (!m) throw new Error(`زمان نامعتبر است: ${JSON.stringify(s)}`)
  return Number(m[1]) * 60 + Number(m[2])
}

/** Minutes since midnight → `"09:30"`. */
export function formatHm(minutes: number): string {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1439) {
    throw new Error(`دقیقه نامعتبر است: ${minutes}`)
  }
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** The parts of an instant as seen in one timezone. */
function partsIn(at: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  })
  const p = Object.fromEntries(fmt.formatToParts(at).map((x) => [x.type, x.value]))
  return {
    dateISO: `${p.year}-${p.month}-${p.day}`,
    // Intl renders midnight as "24" in some engines; normalise it.
    minutes: (Number(p.hour) % 24) * 60 + Number(p.minute),
  }
}

/**
 * A wall-clock time on a given date in a given zone → the UTC instant.
 *
 * Two passes, not one. The first guesses the offset by treating the wall-clock
 * time as if it were UTC; the second corrects using the offset that actually
 * applies at that guessed instant. One pass is wrong near a DST boundary, where
 * the offset before and after differ.
 */
export function zonedTimeToUtc(dateISO: string, minutes: number, tz: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
    throw new Error(`تاریخ نامعتبر است: ${JSON.stringify(dateISO)}`)
  }
  const naive = new Date(`${dateISO}T${formatHm(minutes)}:00Z`)
  let guess = naive
  for (let i = 0; i < 2; i++) {
    const seen = partsIn(guess, tz)
    const seenNaive = new Date(`${seen.dateISO}T${formatHm(seen.minutes)}:00Z`)
    guess = new Date(guess.getTime() + (naive.getTime() - seenNaive.getTime()))
  }
  return guess
}

/** The inverse: an instant → the date and wall-clock minutes seen in `tz`. */
export function utcToZonedMinutes(at: Date, tz: string) {
  return partsIn(at, tz)
}
