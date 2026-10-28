/**
 * The provider order another plugin keeps (D75): the host half's read of the
 * Jet Hub account plugin's own state document.
 *
 * What the document is and what an unusable one answers is the contract's
 * (packages/contracts/src/provider-order.ts): the reading rule is shared, so the
 * browser half and this half cannot disagree about the shape. This file is the
 * part only the host can do — reach the file.
 *
 * Reading per request (rather than once at boot) is what makes a reorder in the
 * other plugin's settings page visible without restarting this host: the
 * document is small, the ask happens when a menu opens, and nothing here caches
 * a copy that could go stale. Nothing here writes the document.
 */
import { readFileSync } from 'node:fs'
import { orderOfText } from '@dsh-claude-style/contracts/provider-order'
import { harnessPath } from '@dsh-claude-style/engine/node/harness-home'
import type { ProviderOrderAnswer } from '@dsh-claude-style/contracts/provider-order'

/** The plugin whose state carries the order, and the document beneath the harness home. */
const ORDER_PLUGIN = 'jet-hub'
const ORDER_FILE = 'state.json'

/**
 * The order in force, read from disk on every ask.
 *
 * An absent document is no other plugin holding an order, which is not a
 * failure: the browser half keeps the host's own order.
 *
 * @param resolvePath - how a path inside the harness home is spelled out; the
 *     route passes the host's own resolver, tests pass their own.
 * @returns the ids in the reader's order, empty when there is nothing to read.
 */
export function readProviderOrder(resolvePath: (...segments: string[]) => string): string[] {
  let text: string | null
  try {
    text = readFileSync(resolvePath(ORDER_PLUGIN, ORDER_FILE), 'utf8')
  } catch {
    // No document: no other plugin holds an order, which is not a failure.
    return []
  }
  return orderOfText(text)
}

/**
 * The order route's answer: the ids, and nothing else about the document.
 *
 * @param resolvePath - the host's harness-home resolver.
 * @returns the answer body.
 */
export function providerOrderAnswer(resolvePath: (...segments: string[]) => string): ProviderOrderAnswer {
  return { ok: true, order: readProviderOrder(resolvePath) }
}

/** The harness-home resolver the route reads through. */
export function harnessResolver(ctx: Parameters<typeof harnessPath>[0]) {
  return (...segments: string[]) => harnessPath(ctx, ...segments)
}
