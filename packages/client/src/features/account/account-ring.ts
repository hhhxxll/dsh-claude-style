import { ACCOUNT_RING_ATTR, ACCOUNT_RING_PRESS_ATTR } from '../../constants'
import { SIDEBAR_COLLAPSED_ATTRIBUTE } from '@dsh-claude-style/contracts/dom'
import { ACCOUNT_RING_ALL, ACCOUNT_RING_OFF } from '@dsh-claude-style/contracts/prefs'
import type { Prefs } from '@dsh-claude-style/contracts/prefs'
import { hostSessions, hostUiSession, hostUiWorkspace } from '@dsh-claude-style/engine/host'
import type { HostContext } from '@dsh-claude-style/engine/host'
import type { HostSessionEvent, HostSnapshotSource } from '@dsh-claude-style/contracts/services'

/** What the ring reports, quietest first: the loudest state in force is the one painted. */
export const RING_STATES = ['running', 'done', 'waiting', 'failed'] as const

export type RingState = typeof RING_STATES[number]

/** One session the ring speaks for. */
interface RingSession {
  id: string
  /** The name the reader knows it by; the ring's tooltip quotes it. */
  title: string
  /**
   * The turn that went wrong, held until a later turn of this session ends any
   * other way. The number is what keeps a failure alive: an agent that reads its
   * own tool error and carries on ends the *same* turn well a few seconds later,
   * and that end is not the success that answers the failure — the next turn is.
   * A host that reports no turn number says `UNKNOWN_TURN`.
   */
  failedTurn: number | null
  /**
   * The highest turn whose failure has already been answered — read by the
   * reader, or closed by a later turn that ended well. A feed replay carries the
   * old failure again, and this is what keeps it from coming back.
   */
  spentTurn: number | null
  /** A turn of it finished unread, cleared when a turn of it starts again. */
  done: boolean
  /** What the host's status snapshot says of it, without the failure above. */
  held: RingState | null
}

/** A failure the host did not say which turn it belonged to. */
const UNKNOWN_TURN = -1

/** What the ring reads, and what a press on it would do. */
export interface RingReading {
  state: RingState | null
  /** The session a press opens, when the reading came from one the reader can act on. */
  targetId: string | null
  /** The name of that session, for the tooltip. */
  title: string | null
}

interface RingOptions {
  /** Called when the reading changes and the row may want a repaint of its own. */
  onChange(): void
}

export interface AccountRing {
  /** Mount the ring into the account row, or take it away when the setting is off. */
  sync(row: HTMLElement | null, prefs: Prefs): void
  /** What the ring currently reports. */
  reading(): RingReading
  /** Send the reader to the session the ring speaks for; false when nothing is owed. */
  jump(): boolean
  /** Let go of the host's sessions. */
  stop(): void
}

/** The rank a state holds when several sessions speak at once. */
function rank(state: RingState): number {
  return RING_STATES.indexOf(state)
}

/** Whether a turn's end is a failure, and which turn it belongs to. */
function failedTurnOf(event: HostSessionEvent): number | null {
  if (event.type === 'turn/end') {
    const kind = event.data?.reason?.kind
    if (kind !== 'error' && kind !== 'blocked') return null
    return typeof event.data?.turn === 'number' ? event.data.turn : UNKNOWN_TURN
  }
  if (event.type === 'tool/result') {
    // A tool the reader aborted says nothing about the session: the turn
    // reports its own end, and an AbortError is that end arriving early.
    if (event.data?.message?.isError !== true || event.data?.error?.name === 'AbortError') return null
    return typeof event.data?.turn === 'number' ? event.data.turn : UNKNOWN_TURN
  }
  return null
}

/** The turn a turn's end closed, when the host numbered it. */
function turnOf(event: HostSessionEvent): number | null {
  if (event.type !== 'turn/end') return null
  return typeof event.data?.turn === 'number' ? event.data.turn : null
}

/**
 * The ring around the account's face: one look at it says whether anything in
 * the open conversation wants the reader, or another session has finished or is
 * waiting. The states and what clears them live here; the paint is
 * features/account/account-footer.css and the press is bindHostRowHover in
 * account-footer.ts.
 *
 * The host offers two signals, and the ring needs both. `uiSession.sessionStatus`
 * carries one entry per session (running, waiting on the reader, finished
 * unread) and costs nothing to follow. It cannot say whether a turn *failed* —
 * that lives only in a session's own event feed, so the ring follows the feed of
 * every session that is running, and of one whose failure is still unanswered.
 */
export function createAccountRing(ctx: HostContext, options: RingOptions): AccountRing {
  let row: HTMLElement | null = null
  let ring: HTMLElement | null = null
  let setting: string = ACCOUNT_RING_OFF
  const sessions = new Map<string, RingSession>()
  const followed = new Map<string, {
    stop: () => void
    feed: HostSnapshotSource<{ entries: unknown[], change?: { kind?: string, entries?: unknown[] } }>
  }>()
  let statusSeen: unknown = null
  let stopStatus: (() => void) | null = null
  let current: RingReading = { state: null, targetId: null, title: null }

  /**
   * Whether the sidebar stands collapsed into its rail, which is the only place
   * the ring is drawn: expanded, the session list above the row says everything
   * the ring would, and a mark on a row the reader reads as a name and a menu is
   * noise. The frame carries the collapse marker only while the sidebar is
   * closed, and the row sits under it on both sides of the toggle.
   */
  function inRail(): boolean {
    return row !== null && row.closest(`[${SIDEBAR_COLLAPSED_ATTRIBUTE}]`) !== null
  }

  /** The session the reader is looking at: they can see it, so it asks for nothing. */
  function currentId(): string | null {
    const key = hostUiSession(ctx)?.current?.value?.key
    return typeof key === 'string' ? key : null
  }

  function sessionFor(id: string): RingSession {
    let held = sessions.get(id)
    if (held === undefined) {
      held = { id, title: id, failedTurn: null, spentTurn: null, done: false, held: null }
      sessions.set(id, held)
    }
    return held
  }

  /** The names the host lists, so a tooltip can speak for a session that stopped. */
  function titles(): Map<string, string> {
    const known = new Map<string, string>()
    const snapshot = hostSessions(ctx)?.list?.getSnapshot()
    const byId = snapshot?.byId ?? {}
    for (const id of Object.keys(byId)) known.set(id, byId[id]?.displayTitle ?? id)
    return known
  }

  /** Take the status snapshot the host publishes for every session. */
  function readStatus(): void {
    const source = hostUiSession(ctx)?.sessionStatus
    if (source === undefined || source === null) return
    if (source !== statusSeen) {
      stopStatus?.()
      statusSeen = source
      stopStatus = typeof source.subscribe === 'function' ? source.subscribe(() => { readStatus(); notify() }) : null
    }
    if (typeof source.getSnapshot !== 'function') return
    const names = titles()
    const me = currentId()
    const seen = new Set<string>()
    for (const [id, entry] of source.getSnapshot()) {
      const held = sessionFor(id)
      const status = entry as { running?: boolean, pendingInteraction?: unknown, completionUnread?: boolean }
      held.title = names.get(id) ?? held.title
      seen.add(id)
      // The two soft states are the host's answer alone: a session's feed says
      // what happened inside it, the status says whether the turn is over.
      held.done = id !== me && status.completionUnread === true
      held.held = status.pendingInteraction ? 'waiting' : status.running === true ? 'running' : null
      // A session that is still running is watched for what happens in it, and
      // so is one whose failure is unanswered: the next turn's end is the word
      // that answers it. The open conversation is watched even after it stops,
      // because a status update can otherwise drop its last event from sight.
      const watching = id === me || status.running === true || held.failedTurn !== null
      if (watching) follow(id)
      else unfollow(id)
    }
    // A session the host stopped listing is gone: its ring is spent.
    for (const id of [...sessions.keys()]) if (!seen.has(id)) sessions.delete(id)
  }

  /**
   * Read what a session's feed says about it. A failure is kept until a turn
   * that is not the one it belongs to ends any other way — an agent that reads
   * its own tool error and carries on ends the same turn well a moment later,
   * and that is not the success that answers the failure.
   */
  function take(held: RingSession, entries: unknown): void {
    if (!Array.isArray(entries)) return
    for (const item of entries) {
      const event = (item as { event?: HostSessionEvent } | null)?.event
      if (event === undefined || event === null || typeof event.type !== 'string') continue
      const failed = failedTurnOf(event)
      if (failed !== null) {
        // Reading the feed again replays the failure, which was already answered:
        // only a turn past the one that spent it can raise the ring anew.
        if (held.spentTurn === null || failed === UNKNOWN_TURN || failed > held.spentTurn) held.failedTurn = failed
        continue
      }
      const ended = turnOf(event)
      if (ended === null) continue
      // A later turn ending well is the session working again: the failure it
      // carried is answered and the ring lets it go. Unnumbered turns cannot be
      // told apart, so there any end that is not a failure answers it.
      if (held.failedTurn === null) continue
      if (held.failedTurn === UNKNOWN_TURN || ended === UNKNOWN_TURN || ended > held.failedTurn) {
        held.failedTurn = null
        held.spentTurn = ended === UNKNOWN_TURN ? held.spentTurn : ended
      }
    }
  }

  function follow(id: string): void {
    if (followed.has(id)) return
    const feed: HostSnapshotSource<{ entries: unknown[], change?: { kind?: string, entries?: unknown[] } }> | undefined =
      hostSessions(ctx)?.binding(id)?.eventSource
    if (feed === undefined || feed === null || typeof feed.subscribe !== 'function') return
    const held = sessionFor(id)
    // Whatever the feed already holds was written before the ring attached and
    // is still the session's state: a failure in it is not history.
    take(held, feed.getSnapshot()?.entries)
    const stop = feed.subscribe(() => {
      const latest = feed.getSnapshot()
      const change = latest?.change
      if (change?.kind === 'append') take(held, change.entries)
      else if (change?.kind === 'replace') take(held, latest?.entries)
      notify()
      settle(id)
    })
    followed.set(id, { stop, feed })
    settle(id)
  }

  /**
   * Let a feed go once there is nothing left in it to wait for: the session is
   * not running, no failure is standing, and it is not the conversation on
   * screen. Until the failure is answered the feed stays, because its end is
   * the word that answers it.
   */
  function settle(id: string): void {
    const held = sessions.get(id)
    if (held === undefined || held.failedTurn !== null || held.held === 'running' || held.id === currentId()) return
    unfollow(id)
  }

  /**
   * Let go of a session's feed. The feed holds the last word on what happened in
   * it, and the status that said the session stopped can arrive before that word
   * does, so the window is read once more on the way out.
   */
  function unfollow(id: string): void {
    const held = followed.get(id)
    if (held === undefined) return
    followed.delete(id)
    held.stop()
    take(sessionFor(id), held.feed.getSnapshot()?.entries)
  }

  /** The state one session holds, as the reader would see it. */
  function stateOf(held: RingSession, me: string | null): RingState | null {
    // An error is reported only for the conversation the reader is looking at:
    // the same alert in another session stays quiet. It is still remembered
    // there, so opening that session shows it instead of losing it.
    if (held.failedTurn !== null) return held.id === me ? 'failed' : null
    if (held.held === 'waiting') return 'waiting'
    // The reader's own session is not news: only its running turn can matter,
    // and only the widest setting asks for that either.
    if (held.id === me) return null
    if (held.held === 'running') return setting === ACCOUNT_RING_ALL ? 'running' : null
    return held.done ? 'done' : null
  }

  /** Read every session into one reading: the loudest state, and the session behind it. */
  function read(): RingReading {
    if (setting === ACCOUNT_RING_OFF) return { state: null, targetId: null, title: null }
    // The rail is the ring's only seat: expanded, the row is the host's own
    // again — no mark, no tooltip, and its press opens the account card.
    if (!inRail()) return { state: null, targetId: null, title: null }
    const me = currentId()
    let state: RingState | null = null
    let target: RingSession | null = null
    for (const held of sessions.values()) {
      const held_state = stateOf(held, me)
      if (held_state === null) continue
      if (state === null || rank(held_state) > rank(state)) {
        state = held_state
        target = held
      }
    }
    // A running turn asks for no press: there is nothing to go and read yet, so
    // the press keeps opening the account card.
    const pressable = state !== null && state !== 'running' ? target : null
    return { state, targetId: pressable?.id ?? null, title: pressable?.title ?? null }
  }

  function unmount(): void {
    ring?.remove()
    ring = null
    row?.removeAttribute(ACCOUNT_RING_PRESS_ATTR)
    row?.removeAttribute('title')
  }

  function paint(): void {
    if (row === null) return
    if (current.state === null) {
      unmount()
      return
    }
    // The host repaints its own row, which drops whatever stood in it: a ring
    // that left the row is built again rather than written to off the page.
    if (ring !== null && !ring.isConnected) ring = null
    if (ring === null) {
      ring = document.createElement('span')
      ring.className = 'dsh-claude-account-ring'
      ring.setAttribute('aria-hidden', 'true')
      row.appendChild(ring)
    }
    ring.setAttribute(ACCOUNT_RING_ATTR, current.state)
    // The title is the one way a ring the reader cannot see the reason for says
    // what it wants: a press takes them there, so the words offer that.
    if (current.title !== null) {
      ring.setAttribute('title', current.title)
      row.setAttribute('title', current.title)
      row.setAttribute(ACCOUNT_RING_PRESS_ATTR, '')
    } else {
      ring.removeAttribute('title')
      row.removeAttribute('title')
      row.removeAttribute(ACCOUNT_RING_PRESS_ATTR)
    }
  }

  function notify(): void {
    const next = read()
    const changed = next.state !== current.state || next.targetId !== current.targetId || next.title !== current.title
    current = next
    paint()
    if (changed) options.onChange()
  }

  return {
    sync(nextRow: HTMLElement | null, prefs: Prefs) {
      setting = prefs.accountRing
      if (nextRow !== row) {
        unmount()
        row = nextRow
      }
      if (row === null || setting === ACCOUNT_RING_OFF) {
        unmount()
        return
      }
      readStatus()
      notify()
    },
    reading(): RingReading {
      return current
    },
    jump(): boolean {
      const id = current.targetId
      if (id === null) return false
      const workspace = hostUiWorkspace(ctx) as { openSession?: (id: string) => void } | null | undefined
      if (typeof workspace?.openSession !== 'function') return false
      workspace.openSession(id)
      // Reading is answering: the session stops asking the ring for attention.
      const held = sessions.get(id)
      if (held !== undefined) {
        if (held.failedTurn !== null && held.failedTurn !== UNKNOWN_TURN) held.spentTurn = held.failedTurn
        held.failedTurn = null
        held.done = false
        held.held = null
      }
      notify()
      settle(id)
      return true
    },
    stop() {
      for (const id of [...followed.keys()]) unfollow(id)
      stopStatus?.()
      stopStatus = null
      statusSeen = null
      unmount()
      row = null
      sessions.clear()
    },
  }
}
