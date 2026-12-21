/**
 * Resolves `?staff=` against the already-loaded staff list rather than
 * sending the raw query value to Postgres — an arbitrary query string is not
 * an id we trust, and a malformed one must not reach a repo call.
 *
 * A malformed or unknown value falls back to the first person on the list,
 * same as no value at all — there is nothing to refuse here with a message,
 * this only decides which tab is selected.
 */
export function pickStaff<T extends { id: string }>(
  people: T[],
  raw: string | undefined,
): T | undefined {
  const found = raw ? people.find((p) => p.id === raw) : undefined
  return found ?? people[0]
}
