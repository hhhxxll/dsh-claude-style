import { check, basicChecks, commonChecks } from './_shared.mjs'

export default {
  /**
   * The ring around the account's face (packages/client/src/features/account/
   * account-ring.ts): it stands around the host's own account row, says which
   * of four states the sessions are in, holds a failure until that session
   * works again, and — while it is up — its press takes the reader to the
   * session that wants them instead of opening the account menu.
   */
  'account-ring'(r) {
    basicChecks(r)
    const ring = r.ring || {}
    const state = (look) => (look === undefined || look === null ? null : look.state)
    check('the row starts bare: the setting ships as `alerts`, so nothing is drawn until a session has news',
      ring.rest !== undefined && ring.rest.state === null && ring.rest.rings === 0 && ring.marked === true,
      JSON.stringify(ring.rest))
    check('a session working is not news under the shipped setting, and the widest value draws it breathing',
      state(ring.running) === null && state(ring.runningAll) === 'running',
      JSON.stringify({ running: ring.running, all: ring.runningAll }))
    check('the running ring breathes, and the breath is the whole loop rather than three and out',
      Array.isArray(ring.runningAnimations) && ring.runningAnimations.some((one) => one.playState === 'running' && one.on === 'self'),
      JSON.stringify(ring.runningAnimations))
    check('the ring stands around the face, not beside it: the same centre and a box wider than the image',
      ring.geometry !== null && ring.geometry.width > ring.geometry.photoWidth &&
        ring.geometry.radius === '50%' && Math.abs(ring.geometry.offsetX) <= 1 && Math.abs(ring.geometry.offsetY) <= 1,
      JSON.stringify(ring.geometry))
    check('the band is cut out of the box, not stroked inside it: a masked ring with no border and a lit sweep over a dim track',
      ring.geometry !== null && ring.geometry.masked === true && Number.parseFloat(ring.geometry.border) === 0 &&
        ring.geometry.sweep !== '' && ring.geometry.sweep !== 'none' && ring.geometry.track !== 'rgba(0, 0, 0, 0)',
      JSON.stringify(ring.geometry))
    check('the band and the sweep both move while a turn runs: the light breathes and the head travels',
      Array.isArray(ring.runningAnimations) &&
        ring.runningAnimations.some((one) => one.on === '::before' && one.playState === 'running') &&
        ring.runningAnimations.some((one) => one.on === 'self' && one.playState === 'running'),
      JSON.stringify(ring.runningAnimations))
    check('an unread finish leaves the ring up, still after its three breaths rather than looping',
      state(ring.done) === 'done' && ring.done.pressed === true && ring.done.title !== null &&
        (!Array.isArray(ring.doneAnimations) || ring.doneAnimations.every((one) => one.playState !== 'running')),
      JSON.stringify({ done: ring.done, animations: ring.doneAnimations }))
    check('a hover over the row opens the menu and goes nowhere: only a real press answers the ring',
      ring.hoverDone !== undefined && ring.hoverDone.opened.length === 0 && state(ring.hoverDone) === 'done',
      JSON.stringify(ring.hoverDone))
    check('a press on an unread finish opens that session, and the account menu stays shut',
      ring.pressDone !== undefined && ring.pressDone.opened.length === 1 && ring.pressDone.menu === 0,
      JSON.stringify(ring.pressDone))
    check('a failure is reported only for the conversation on screen, and names that conversation',
      state(ring.failedElsewhere) === null && state(ring.failed) === 'failed' &&
        ring.failed.pressed === true && typeof ring.failed.title === 'string' && ring.failed.title.length > 0,
      JSON.stringify({ elsewhere: ring.failedElsewhere, current: ring.failed }))
    check('a failure on screen is the conversation the reader is looking at, so its press goes there',
      ring.failedPressTarget === 'side-quest',
      JSON.stringify(ring.failedPressTarget))
    check('the failure outlives the very turn it happened in: the agent reading its own tool error and carrying on does not clear it',
      state(ring.failedHeld) === 'failed', JSON.stringify(ring.failedHeld))
    check('the failure stands down on its own once that session finishes a turn again',
      state(ring.answered) === null, JSON.stringify(ring.answered))
    check('a turn waiting on the reader asks in its own state, and its press answers it too',
      state(ring.waiting) === 'waiting' && ring.waiting.pressed === true &&
        ring.waitingColour !== null && ring.failedGeometry !== null && ring.waitingColour !== ring.failedGeometry.colour,
      JSON.stringify({ waiting: ring.waiting, colour: ring.waitingColour, failed: ring.failedGeometry && ring.failedGeometry.colour }))
    check('the setting off hands the row back bare, and back on it reports again',
      state(ring.off) === null && ring.off.rings === 0 && state(ring.back) === 'waiting',
      JSON.stringify({ off: ring.off, back: ring.back }))
    check('the ring is drawn in the collapsed rail alone: opening the sidebar takes the mark, the words and the press off the row together',
      state(ring.rail) === 'waiting' && state(ring.expanded) === null && ring.expanded.rings === 0 &&
        ring.expanded.pressed === false && ring.expanded.title === null,
      JSON.stringify({ rail: ring.rail, expanded: ring.expanded }))
    check('with the sidebar open the press is the host\'s again: no session is opened, the account menu comes up',
      ring.pressExpanded !== undefined && ring.pressExpanded.opened.length === 0 && ring.pressExpanded.menu > 0,
      JSON.stringify(ring.pressExpanded))
    check('closing the sidebar again brings the ring back for the news that was waiting',
      state(ring.railBack) === 'waiting' && ring.railBack.pressed === true,
      JSON.stringify(ring.railBack))
    check('reduced motion holds the ring still: the state stays, its animation does not run',
      ring.reduced !== undefined && ring.reduced.animations.every((one) => one.playState !== 'running'),
      JSON.stringify(ring.reduced))
    check('with nothing asking, the press is the host\'s again: the account menu opens over the row',
      state(ring.quiet) === null && ring.pressQuiet !== undefined && ring.pressQuiet.menu > 0 &&
        ring.pressQuiet.opened.length === 0 && ring.rowsLeft === 0,
      JSON.stringify({ quiet: ring.quiet, press: ring.pressQuiet, left: ring.rowsLeft }))
    commonChecks(r)
  },
}
