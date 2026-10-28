/**
 * The written order, applied to a list of ids (features/model/provider-order.ts).
 *
 * The order itself is read elsewhere — from another plugin's settings page, by
 * the host half, and handed to the browser half as a list of ids. This is what
 * the browser half does with it: nothing, when the list says nothing; otherwise
 * the ids the reader listed, in that order, followed by every other id in the
 * order it arrived in. It is a pure function of its two arguments, which is why
 * it stands apart from the fetch and the store patch beside it.
 */

/**
 * The order a list of ids should stand in: the ids the reader listed, in that
 * order, followed by every other id in the order it arrived in.
 *
 * The comparison is by id and case-insensitive: the other plugin's settings page
 * writes the ids its adapters registered, and an id a document spells
 * differently from the catalog sits at the end rather than being dropped.
 *
 * The rest keep their arrival order, so this is a stable sort and not a
 * shuffle, and an id the list names twice keeps its first place.
 *
 * @param ids - the entries as the catalog lists them.
 * @param written - the reader's order.
 * @returns the entries, reordered; the SAME array when nothing moves, so a
 *     caller can test identity before repainting.
 */
export function orderedByWritten<T extends { id: string }>(ids: readonly T[], written: readonly string[]): readonly T[] {
  if (written.length === 0 || ids.length < 2) return ids
  const rank = new Map<string, number>()
  for (let index = 0; index < written.length; index++) {
    const key = written[index].trim().toLowerCase()
    if (key === '' || rank.has(key)) continue
    rank.set(key, index)
  }
  if (rank.size === 0) return ids
  const sorted = ids.map((entry, index) => ({ entry, index })).sort((left, right) => {
    const leftRank = rank.get(left.entry.id.trim().toLowerCase()) ?? Number.MAX_SAFE_INTEGER
    const rightRank = rank.get(right.entry.id.trim().toLowerCase()) ?? Number.MAX_SAFE_INTEGER
    if (leftRank !== rightRank) return leftRank - rightRank
    return left.index - right.index
  })
  let moved = false
  for (let index = 0; index < sorted.length; index++) {
    if (sorted[index].entry !== ids[index]) { moved = true; break }
  }
  return moved ? sorted.map(one => one.entry) : ids
}
