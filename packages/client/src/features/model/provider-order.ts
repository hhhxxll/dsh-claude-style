import { PROVIDER_ORDER_ROUTE } from '../../constants'
import { createHostResource } from '@dsh-claude-style/engine/resource'
import { hostModelDirectories, hostUiSession } from '@dsh-claude-style/engine/host'
import { orderedByWritten } from './ordering'
import type { HostContext } from '@dsh-claude-style/engine/host'
import type { HostAnswer } from '@dsh-claude-style/engine/resource'
import type { HostModelCatalogSnapshot, HostModelDirectory, HostModelGroup } from '@dsh-claude-style/contracts/services'

/**
 * The provider order the reader keeps in another plugin (features/model/).
 *
 * DSH's own model menu puts the official and account providers first and keeps
 * every other provider in catalog order — the order the adapters registered in,
 * which is none of the reader's business. The order they DO keep is written in
 * the Jet Hub plugin's settings page, and this is the copy of it the browser
 * half holds.
 *
 * The order is written where the host itself reads the catalog: the directory's
 * snapshot store (`directory.store`, the very object the host hands its own
 * menu as `directory`). Reordering the groups the host renders is the only way
 * to move the menu and keep the arrow keys honest with it — the host numbers the
 * rows off the same array, so a menu reordered after the render would be walked
 * in the order it no longer stands in.
 *
 * The answer is read once per apply and again whenever a menu opens: the file is
 * small and a reorder is not a thing that happens under the reader's hand. An
 * empty list means "nothing to say" — the document is absent, unusable, or the
 * plugin is not installed — and every reader then leaves the host's own order
 * alone.
 */

/** The most ids a menu reorder will act on: far past any reader's provider list. */
const ORDER_MAX = 256

/** The ids in the reader's order, empty until the host half answers. */
let order: readonly string[] = []

/** Bumped every time the order above is replaced: the patched stores cache on it. */
let orderVersion = 0

/** True once an answer has been adopted, so a later failure keeps what is on screen. */
let loaded = false

/** Bumped when the feature is torn down: the resource is re-armed from scratch. */
let epoch = 0

/** The order listeners: the patched stores' own subscribers, told when the order moves. */
const listeners = new Set<() => void>()

/** The stores already handed the order, and how to give each one back. */
const patched = new Map<object, () => void>()

/**
 * The store as the host's own directory writes it: the snapshot source the
 * contract names, plus the two writers that move it. `set` and `update` are the
 * host's, not the contract's, so they stay optional here and are only wrapped
 * when they are there.
 */
interface DirectoryStore extends HostModelCatalogSnapshotSource {
  set?(next: HostModelCatalogSnapshot): void
  update?(mutate: (draft: HostModelCatalogSnapshot) => void): void
}

/** The contract's snapshot source, named apart so the store above can extend it. */
type HostModelCatalogSnapshotSource = NonNullable<HostModelDirectory['store']>

/**
 * Read one host answer into the held order; `undefined` when the answer is
 * unusable, which the resource reads as "nothing was adopted".
 */
function adopt(answer: HostAnswer): string[] | undefined {
  if (answer === null || answer.ok !== true) return undefined
  const list = answer.order
  if (!Array.isArray(list)) return undefined
  const accepted: string[] = []
  for (const entry of list.slice(0, ORDER_MAX)) {
    if (typeof entry !== 'string') continue
    const id = entry.trim()
    if (id === '') continue
    if (!accepted.includes(id)) accepted.push(id)
  }
  return accepted
}

/** The host half's answer, adopted into the order held here. */
const resource = createHostResource<string[]>(PROVIDER_ORDER_ROUTE, adopt)

resource.onLoaded((accepted) => {
  order = accepted
  orderVersion += 1
  loaded = true
  for (const listener of [...listeners]) listener()
})

/**
 * Ask the host half for the order. One request at a time — the resource holds
 * the request — and a request that failed is retried by the next ask: the order
 * is a hint, never a load the menu waits on.
 *
 * An answer already adopted is not asked for again unless `again` says so: a
 * menu opening is the moment a reorder in the other plugin's settings page
 * should show, and the host half reads the document per request for exactly
 * that reason.
 *
 * @param again - whether to ask a second time after an order was already read.
 */
export function loadProviderOrder(again = false): void {
  if (again) resource.reset()
  resource.load()
}

/** Whether an order has been read; the menu asks once, and asks again only after a failure. */
export function providerOrderLoaded(): boolean {
  return loaded
}

/** The order in force, empty when nothing has been read or nothing was written. */
export function providerOrder(): readonly string[] {
  return order
}

/** Subscribe to the order moving; the returned call removes the listener. */
export function subscribeProviderOrder(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The written order applied to a list of ids lives beside this file in
 * `ordering.ts`: it is a pure function of its two arguments, and the specs reach
 * it through the browser half's declared surface (D92), which the fetch and the
 * store patch below are not.
 */

/**
 * One store's own view of the order: its snapshot with the groups written in it.
 *
 * The memo is what makes this safe under React. The host reads this store
 * through `useSyncExternalStore`, which refuses a snapshot that changes on every
 * read, so the same answer must come back for the same state — the memo is keyed
 * by the raw snapshot the host itself just built, the count of writes the host's
 * own `set`/`update` have made through this wrapper (they mutate the draft in
 * place, so the raw object can be the same object twice), and the order version.
 *
 * @param store - the directory's own snapshot store.
 * @returns the call that gives the store its own methods back.
 */
function patchedStore(store: DirectoryStore): () => void {
  const readRaw = store.getSnapshot.bind(store)
  const subscribeRaw = store.subscribe.bind(store)
  const setRaw = store.set?.bind(store)
  const updateRaw = store.update?.bind(store)
  /** How many writes went through the wrappers: an in-place `update` is a new state. */
  let writes = 0
  let lastRaw: HostModelCatalogSnapshot | null = null
  let lastWrites = -1
  let lastOrderVersion = -1
  let lastOut: HostModelCatalogSnapshot | null = null
  const own = new Set<() => void>()

  store.getSnapshot = () => {
    const raw = readRaw()
    if (raw === null || raw === undefined) return raw
    const groups = raw.groups
    if (!Array.isArray(groups) || groups.length < 2 || order.length === 0) return raw
    if (raw === lastRaw && writes === lastWrites && orderVersion === lastOrderVersion) return lastOut ?? raw
    const ordered = orderedByWritten<HostModelGroup>(groups, order)
    lastRaw = raw
    lastWrites = writes
    lastOrderVersion = orderVersion
    if (ordered === groups) {
      lastOut = raw
      return raw
    }
    lastOut = { ...raw, groups: ordered as HostModelGroup[] }
    return lastOut
  }

  store.subscribe = (listener: () => void) => {
    const off = subscribeRaw(listener)
    own.add(listener)
    return () => {
      own.delete(listener)
      off()
    }
  }

  if (setRaw !== undefined) {
    store.set = (next: HostModelCatalogSnapshot) => {
      writes += 1
      setRaw(next)
    }
  }
  if (updateRaw !== undefined) {
    store.update = (mutate: (draft: HostModelCatalogSnapshot) => void) => {
      writes += 1
      updateRaw(mutate)
    }
  }

  const stopOrder = subscribeProviderOrder(() => {
    for (const listener of [...own]) listener()
  })

  return () => {
    stopOrder()
    own.clear()
    store.getSnapshot = readRaw
    store.subscribe = subscribeRaw
    if (setRaw !== undefined) store.set = setRaw
    if (updateRaw !== undefined) store.update = updateRaw
  }
}

/**
 * Hand the order to the directory of the session in force.
 *
 * The directory is the host's own instance for that session (the resolver caches
 * one per binding), so its store is the very object both menus read. A session
 * whose directory has not materialized yet throws from the resolver — the next
 * pass asks again, and until then the host's own order stands.
 *
 * The patch is installed once per store: a pass over a directory already handed
 * the order costs one identity test.
 *
 * @param ctx - the host context.
 */
export function orderProvidersHere(ctx: HostContext): void {
  if (order.length === 0) return
  const key = hostUiSession(ctx)?.current?.value?.key
  if (typeof key !== 'string' || key === '') return
  const directories = hostModelDirectories(ctx)
  if (typeof directories?.directoryFor !== 'function') return
  let directory: HostModelDirectory | null = null
  try {
    directory = directories.directoryFor(key)
  } catch {
    // The host throws for a session id that has not materialized its scope yet.
    return
  }
  const store = directory?.store as DirectoryStore | null | undefined
  if (store === null || store === undefined || typeof store !== 'object') return
  if (typeof store.getSnapshot !== 'function' || typeof store.subscribe !== 'function') return
  if (patched.has(store)) return
  const giveBack = patchedStore(store)
  // A store the host froze refused the write: nothing was handed over, so the
  // host's own order stands and this store is not claimed as patched.
  patched.set(store, giveBack)
}

/** Forget the held order and give every patched store its own methods back. */
export function stopProviderOrder(): void {
  epoch += 1
  for (const giveBack of patched.values()) giveBack()
  patched.clear()
  order = []
  orderVersion += 1
  loaded = false
  resource.reset()
  listeners.clear()
}
