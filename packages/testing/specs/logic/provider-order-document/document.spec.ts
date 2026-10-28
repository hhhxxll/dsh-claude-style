/**
 * The provider order read out of another plugin's state document
 * (packages/contracts/src/provider-order.ts): what one document says, and what
 * an absent or half-written one says — nothing, which the browser half reads as
 * "leave the host's own order alone".
 *
 * The reading rule is the contract's, so this spec reaches it through the
 * contract package. What only the host half can do — reach the file — is read
 * by the page's own lane (packages/testing/specs/behaviour/model-menu-fold/),
 * where the route answers from a document the page serves.
 *
 * @capability provider-order-document
 * @features model
 * @risk A document another plugin owns is read as this plugin's to trust: a wild list of ids reorders every menu, or a missing field blanks the order the reader wrote.
 */
import { expect, test } from 'vitest'
import fc from 'fast-check'
import { orderOfDocument, orderOfText, PROVIDER_ID_MAX, PROVIDER_ORDER_MAX } from '@dsh-claude-style/contracts/provider-order'

test('the order is the document\'s providerOrder, trimmed, in the reader\'s order', () => {
  expect(orderOfDocument({ providerOrder: ['zai', 'deepseek-official'] })).toEqual(['zai', 'deepseek-official'])
  // A field beside it is not this field: accounts and disabled models stay in
  // the host half, and nothing but the order leaves the route.
  expect(orderOfDocument({ accounts: { secret: 'x' }, providerOrder: ['zai'] })).toEqual(['zai'])
  expect(orderOfDocument({ providerOrder: [' zai ', '', 'zai'] })).toEqual(['zai'])
})

test('a document that says nothing usable answers an empty order, never a guess', () => {
  expect(orderOfDocument(null)).toEqual([])
  expect(orderOfDocument('zai')).toEqual([])
  expect(orderOfDocument({})).toEqual([])
  expect(orderOfDocument({ providerOrder: 'zai' })).toEqual([])
  // A list of things that are not ids keeps only the ids it carries.
  expect(orderOfDocument({ providerOrder: [1, true, null, {}, 'zai'] })).toEqual(['zai'])
})

test('text that is not a document, or is a half-written one, is no order at all', () => {
  // The other plugin writes the file this side reads, so half of it is normal:
  // a document that cannot be parsed is no order, and the next ask reads again.
  expect(orderOfText(null)).toEqual([])
  expect(orderOfText('')).toEqual([])
  expect(orderOfText('{ "providerOrder": [')).toEqual([])
  expect(orderOfText('{"providerOrder":["zai"]}')).toEqual(['zai'])
})

test('an id the document spells twice under one spelling is one entry', () => {
  // The list is an order, not a claim about how many times a provider was
  // listed: a repeater takes no second place in the menu.
  expect(orderOfDocument({ providerOrder: ['zai', 'zai', 'deepseek-official'] })).toEqual(['zai', 'deepseek-official'])
  // An id spelled differently is a different spelling of the document, handed on
  // as written: the reader's own document decides how it spells its ids.
  expect(orderOfDocument({ providerOrder: ['zai', 'ZAI'] })).toEqual(['zai', 'ZAI'])
})

test('a wild list is cut to the ceiling, and an id longer than the ceiling is dropped', () => {
  const many = Array.from({ length: 400 }, (_, at) => `provider-${at}`)
  expect(orderOfDocument({ providerOrder: many })).toHaveLength(PROVIDER_ORDER_MAX)
  expect(orderOfDocument({ providerOrder: ['a'.repeat(PROVIDER_ID_MAX + 1), 'zai'] })).toEqual(['zai'])
})

test('every entry answered is a non-empty id within the ceiling', () => {
  // Whatever the document holds, nothing that would break a menu is passed on:
  // no blank id, no id past the ceiling, and no id twice.
  const entry = fc.oneof(fc.string(), fc.constant(''), fc.constant(null), fc.integer(), fc.constant('   '))
  fc.assert(fc.property(fc.array(entry, { maxLength: 40 }), (order) => {
    const ids = orderOfDocument({ providerOrder: order })
    expect(ids.length).toBeLessThanOrEqual(PROVIDER_ORDER_MAX)
    expect(ids.every((id) => id.trim() !== '' && id.length <= PROVIDER_ID_MAX)).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
    // Every id answered is one the document carried, trimmed and never invented.
    expect(ids.every((id) => order.some((entry) => typeof entry === 'string' && entry.trim() === id))).toBe(true)
  }))
})

test('the reader\'s order is exactly the order the document listed', () => {
  // Nothing reorders what the reader wrote: the ids it names come back in the
  // order they were listed, which is what makes the menu stand in it.
  const known = fc.array(fc.constantFrom('zai', 'deepseek-official', 'ocg'), { maxLength: 6 })
  fc.assert(fc.property(known, (order) => {
    const ids = orderOfDocument({ providerOrder: order })
    const expected = order.filter((id, at) => order.indexOf(id) === at)
    expect(ids).toEqual(expected)
  }))
})
