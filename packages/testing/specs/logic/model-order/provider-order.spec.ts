/**
 * The written order, applied to a list of ids (features/model/ordering.ts).
 *
 * The order itself is read elsewhere: the reader writes it in another plugin's
 * settings page, the host half reads that document, and the browser half is
 * handed the ids. This is what it does with them — nothing, when the list says
 * nothing; otherwise the ids the reader listed, in that order, followed by every
 * other id in the order it arrived in.
 *
 * @capability model-order
 * @features model
 * @risk A provider the reader put first stays where the catalog registered it, or a provider the catalog lists but the document does not name drops out of the menu altogether.
 */
import { expect, test } from 'vitest'
import fc from 'fast-check'
import { orderedByWritten } from '@dsh-claude-style/client/pure'

/** Three providers, in the order the adapters registered them. */
const CATALOG = [{ id: 'zai' }, { id: 'deepseek-official' }, { id: 'ocg' }]

/** What the list reads as, one id at a time. */
const ids = (entries: readonly { id: string }[]) => entries.map(entry => entry.id)

test('the ids the reader listed stand first, in the reader\'s order', () => {
  expect(ids(orderedByWritten(CATALOG, ['deepseek-official', 'zai']))).toEqual(['deepseek-official', 'zai', 'ocg'])
  expect(ids(orderedByWritten(CATALOG, ['ocg']))).toEqual(['ocg', 'zai', 'deepseek-official'])
})

test('an id the document does not name keeps its place after the ones it does, in catalog order', () => {
  // Two of three named: the third follows, and the named pair keeps the order
  // the reader wrote rather than the one the catalog registered.
  expect(ids(orderedByWritten(CATALOG, ['ocg', 'zai']))).toEqual(['ocg', 'zai', 'deepseek-official'])
  // An id the catalog does not list at all is not a reason to drop one it does.
  expect(ids(orderedByWritten(CATALOG, ['nobody', 'zai']))).toEqual(['zai', 'deepseek-official', 'ocg'])
})

test('an empty order, a single provider, or an order naming nothing changes nothing', () => {
  // The same array, not a copy: a caller tests identity before repainting.
  expect(orderedByWritten(CATALOG, [])).toBe(CATALOG)
  expect(orderedByWritten([{ id: 'zai' }], ['deepseek-official'])).toEqual([{ id: 'zai' }])
  // Blank ids and ids made of whitespace are no order at all.
  expect(orderedByWritten(CATALOG, ['', '   '])).toBe(CATALOG)
  // An order that happens to match the catalog is the catalog.
  expect(orderedByWritten(CATALOG, ['zai', 'deepseek-official', 'ocg'])).toBe(CATALOG)
})

test('the comparison is case-insensitive and trims what the document spelled', () => {
  // The other plugin's document is the other plugin's to spell: a padded or
  // differently-cased id still puts its provider where the reader put it.
  expect(ids(orderedByWritten(CATALOG, ['  DEEPSEEK-official ']))).toEqual(['deepseek-official', 'zai', 'ocg'])
})

test('an id the order names twice keeps its first place', () => {
  expect(ids(orderedByWritten(CATALOG, ['zai', 'zai', 'ocg']))).toEqual(['zai', 'ocg', 'deepseek-official'])
})

test('every entry survives whatever order the document names', () => {
  // The property that matters: a reorder is a permutation of the same ids, so
  // no provider can be lost by one — a menu that drops a provider takes its
  // models with it.
  const idsArbitrary = fc.array(fc.constantFrom('zai', 'deepseek-official', 'ocg', 'nobody', ' ZAI '), { maxLength: 8 })
  fc.assert(fc.property(idsArbitrary, (written) => {
    const ordered = orderedByWritten(CATALOG, written)
    expect(ordered).toHaveLength(CATALOG.length)
    expect([...ids(ordered)].sort()).toEqual([...ids(CATALOG)].sort())
  }))
})

test('the entries the order names keep the order it named them in', () => {
  // Whatever the document spells, the ids it names stand in the order it named
  // them, in front of every id it did not name.
  const named = fc.array(fc.constantFrom('zai', 'deepseek-official', 'ocg'), { minLength: 1, maxLength: 3 })
  fc.assert(fc.property(named, (written) => {
    const ordered = ids(orderedByWritten(CATALOG, written))
    const known = [...new Set(written.map(entry => entry.trim().toLowerCase()))]
    expect(ordered.slice(0, known.length)).toEqual(known)
  }))
})
