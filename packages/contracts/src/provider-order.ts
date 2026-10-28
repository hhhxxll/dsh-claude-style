/**
 * The provider order another plugin keeps, as both halves read it (D75).
 *
 * The reader's provider order lives in the Jet Hub account plugin, not in DSH:
 * it is written by that plugin's settings page and read back by its own menus.
 * DSH's model menu has no notion of it — `orderModelProviders` puts the official
 * and account providers first and keeps every other provider in catalog order,
 * the order the adapters registered in — so the skin carries the order over.
 *
 * The document belongs to another plugin and its shape is that plugin's to
 * decide: this module is the one place that reads it, and it answers an empty
 * list for anything it cannot use, which both halves read as "nothing to say,
 * leave the host's own order alone". Nothing here writes the document.
 */

/** The ids in the reader's order, and the field of the document they stand under. */
export const PROVIDER_ORDER_FIELD = 'providerOrder'

/** The most ids accepted: a reader's list is dozens of providers, and this only stops a wild document. */
export const PROVIDER_ORDER_MAX = 256

/** The longest provider id accepted: far past any adapter's own name, short enough to draw. */
export const PROVIDER_ID_MAX = 128

/** One answer of the order route: the ids and nothing else about the document. */
export interface ProviderOrderAnswer {
  ok: true
  order: string[]
}

/**
 * Read one order out of the document's own `providerOrder` field.
 *
 * Each entry is trimmed, the empty ones and the ones past the ceiling are
 * dropped, and an id the list names twice is one entry: the list is an order,
 * not a claim about how many times a provider was listed.
 *
 * @param document - the parsed JSON document, whatever shape the plugin left.
 * @returns the ids in the reader's order, empty when the document says nothing
 *     usable.
 */
export function orderOfDocument(document: unknown): string[] {
  if (document === null || typeof document !== 'object') return []
  const order = (document as Record<string, unknown>)[PROVIDER_ORDER_FIELD]
  if (!Array.isArray(order)) return []
  const ids: string[] = []
  for (const entry of order.slice(0, PROVIDER_ORDER_MAX)) {
    if (typeof entry !== 'string') continue
    const id = entry.trim()
    if (id === '' || id.length > PROVIDER_ID_MAX) continue
    if (!ids.includes(id)) ids.push(id)
  }
  return ids
}

/**
 * The order in the text of one document.
 *
 * A half-written document is the other plugin's own window — it is writing the
 * file this side is reading — so unreadable text is no order rather than a
 * reason to stop asking: the next read asks again.
 *
 * @param text - the document's bytes as text, or null where there was no file.
 * @returns the ids in the reader's order, empty when there is nothing to read.
 */
export function orderOfText(text: string | null): string[] {
  if (text === null) return []
  try {
    return orderOfDocument(JSON.parse(text))
  } catch {
    return []
  }
}
