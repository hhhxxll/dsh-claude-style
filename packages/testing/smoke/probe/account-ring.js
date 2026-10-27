/**
 * The account-ring case: the ring around the host's own account row, walked
 * through every state it reports — the running turn the default setting keeps
 * quiet, the unread finish, the turn that failed and stays failed until that
 * session works again, the waiting turn, and the press that takes the reader to
 * the session that wants them instead of opening the account menu.
 */
(function () {
  var probe = window.__dshSmokeProbe
  var sleep = probe.sleep
  var r = probe.report
  var RING = '.' + 'dsh-' + 'claude-account-ring'
  var PRESS = 'data-dsh-' + 'claude-account-ring-press'
  var STATE = 'data-dsh-' + 'claude-account-ring'
  var MARK = 'data-dsh-' + 'claude-account-host-row'
  // The host's own collapse marker on the layout frame: present while the
  // sidebar is closed, and the fact the ring reads to decide it has a seat.
  var COLLAPSED = 'data-sidebar-collapsed'

  probe.step(async function () {
    await probe.onlyFor(['account-ring'], async function () {
      var row = document.getElementById('host-account')
      var faces = function () { return document.querySelectorAll(RING) }
      var state = function () {
        var face = faces()[0]
        return face === undefined || face === null ? null : face.getAttribute(STATE)
      }
      // What one look at the row shows: the ring's state, whether it claims the
      // press, and the words it puts on the row while it does.
      var settle = async function (label) {
        await probe.settle()
        await sleep(40)
        return { at: label, state: state(), rings: faces().length, pressed: row.hasAttribute(PRESS), title: row.getAttribute('title') }
      }
      // The ring's own animations, read the way the behaviour fixtures read
      // them: what plays on the ring's element, and for how long. The sweep
      // turns on the ::before, whose animation still reports the ring as its
      // target — the pseudo-element is named so a reading can tell the two
      // apart.
      var animations = function () {
        return document.getAnimations()
          .filter(function (animation) {
            return animation.effect !== null && animation.effect.target instanceof Element && animation.effect.target.matches(RING)
          })
          .map(function (animation) {
            return {
              playState: animation.playState,
              duration: Number(animation.effect.getComputedTiming().duration),
              on: animation.effect.pseudoElement || 'self',
            }
          })
      }
      // Where the ring stands against the face it surrounds: the same centre,
      // and a box wider than the image so the band shows outside it. The band is
      // cut out of the box rather than stroked, so the reading carries the mask
      // and the gradient the paint is made of.
      var geometry = function () {
        var face = faces()[0]
        var photo = row.querySelector('img')
        if (!face || !photo) return null
        var box = face.getBoundingClientRect()
        var pic = photo.getBoundingClientRect()
        var style = getComputedStyle(face)
        var sweep = getComputedStyle(face, '::before')
        return {
          width: Math.round(box.width),
          height: Math.round(box.height),
          photoWidth: Math.round(pic.width),
          radius: style.borderTopLeftRadius,
          border: style.borderTopWidth,
          masked: style.maskImage !== 'none' && style.maskImage !== '',
          track: style.backgroundColor,
          sweep: sweep.backgroundImage,
          colour: style.getPropertyValue('--account-ring-ink').trim(),
          offsetX: Math.round(box.left + box.width / 2 - (pic.left + pic.width / 2)),
          offsetY: Math.round(box.top + box.height / 2 - (pic.top + pic.height / 2)),
        }
      }
      // One press, with the row's own handlers in place: the state afterwards and
      // whether the account menu came up behind it. The press carries `detail: 1`
      // the way a pointer's does — the feature reads that number to tell the
      // reader's press from the click the hover preference presses with.
      var press = async function () {
        var before = window.__ring.opened().length
        var menus = document.querySelectorAll('[role="menu"]').length
        row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
        await sleep(150)
        await probe.settle()
        return {
          opened: window.__ring.opened().slice(before),
          menu: document.querySelectorAll('[role="menu"]').length - menus,
          state: state(),
        }
      }
      // The hover path is the one that must NOT go anywhere: the skin opens the
      // menu by pressing the row from script, and that press has no pointer of
      // its own. The pointer is taken off again and the card it opened folded,
      // so the press reading below counts a card of its own and no hover intent
      // is still waiting on a timer when the page settles.
      var hover = async function () {
        var before = window.__ring.opened().length
        row.dispatchEvent(new MouseEvent('mouseenter'))
        await sleep(250)
        await probe.settle()
        var menu = document.querySelectorAll('[role="menu"]').length
        row.dispatchEvent(new MouseEvent('mouseleave'))
        for (var shut = 0; shut < menu + 1; shut++) {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        }
        await sleep(150)
        await probe.settle()
        return { opened: window.__ring.opened().slice(before), menu: menu, state: state() }
      }
      r.ring = {}
      r.ring.rest = await settle('rest')
      r.ring.marked = row.hasAttribute(MARK)
      // The setting ships as `alerts`: a session working is not news, so no ring.
      window.__ring.setCurrent('study-session')
      window.__ring.setStatus('side-quest', { running: true })
      r.ring.running = await settle('running')
      // The setting's widest value asks for it, and the ring then breathes.
      window.__pushForm({ accountRing: 'all' })
      r.ring.runningAll = await settle('running-all')
      r.ring.runningAnimations = animations()
      r.ring.geometry = geometry()
      // The turn ends unread: the ring holds a still mark for it, and the press
      // is the answer — it opens that session and no menu comes up.
      window.__ring.setStatus('side-quest', { running: false, completionUnread: true })
      r.ring.done = await settle('done')
      r.ring.doneAnimations = animations()
      r.ring.doneGeometry = geometry()
      // The hover the ring must not answer: an arrival at the row opens the menu
      // and leaves the reader where they were.
      r.ring.hoverDone = await hover()
      r.ring.pressDone = await press()
      // The same failure belongs to the conversation on screen: elsewhere it
      // stays quiet, and opening that conversation is what shows it.
      window.__ring.setCurrent('study-session')
      window.__ring.fail('side-quest')
      r.ring.failedElsewhere = await settle('failed-elsewhere')
      window.__ring.setCurrent('side-quest')
      r.ring.failed = await settle('failed')
      r.ring.failedAnimations = animations()
      r.ring.failedGeometry = geometry()
      // Leave this failure unread for the lifetime checks below: the separate
      // press case above already proves where a real press takes the reader.
      r.ring.failedPressTarget = window.__ring.current()
      // The agent reads the error and carries on: the turn it is in ends well a
      // moment later. That end is not the session working again, so the ring
      // must still be up — a failure that vanished because its own turn closed
      // is the one thing the ring exists to prevent.
      window.__ring.setStatus('side-quest', { running: true })
      await settle('failed-running')
      window.__ring.endTurn('side-quest', 'completed')
      r.ring.failedHeld = await settle('failed-held')
      // The next turn of that session ends well: now it has worked again, and the
      // ring stands down without the reader touching it.
      window.__ring.nextTurn('side-quest')
      await settle('failed-next')
      window.__ring.endTurn('side-quest', 'completed')
      r.ring.answered = await settle('answered')
      // A turn waiting on the reader asks in its own colour.
      window.__ring.setStatus('side-quest', { running: true, pendingInteraction: { kind: 'approval' } })
      r.ring.waiting = await settle('waiting')
      r.ring.waitingAnimations = animations()
      r.ring.waitingColour = faces()[0] ? getComputedStyle(faces()[0]).getPropertyValue('--account-ring-ink').trim() : null
      // The setting off hands the row back bare, whatever the sessions say.
      window.__pushForm({ accountRing: 'off' })
      r.ring.off = await settle('off')
      window.__pushForm({ accountRing: 'alerts' })
      r.ring.back = await settle('back')
      // The rail is the ring's only seat: the frame carries the host's collapse
      // marker while the sidebar is closed, and the page starts closed. Opening
      // the sidebar hands the row back to the host whole — no mark, no words on
      // it, and a press that goes to the account card again.
      var frame = document.querySelector('[' + COLLAPSED + ']')
      var openRail = async function (closed) {
        if (closed) frame.setAttribute(COLLAPSED, '')
        else frame.removeAttribute(COLLAPSED)
        await sleep(80)
      }
      r.ring.rail = await settle('rail')
      await openRail(false)
      r.ring.expanded = await settle('expanded')
      r.ring.pressExpanded = await press()
      for (var shutExpanded = 0; shutExpanded < document.querySelectorAll('[role="menu"]').length + 1; shutExpanded++) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      }
      await probe.settle()
      await openRail(true)
      r.ring.railBack = await settle('rail-back')
      // Reduced motion holds every state still: the ring is a static border.
      window.__pushForm({ motion: 'reduced' })
      r.ring.reduced = { attr: document.body.getAttribute('data-dsh-' + 'claude-motion'), animations: animations() }
      window.__pushForm({ motion: 'full' })
      // With nothing asking, the row is the host's own again: a press opens the
      // account menu, so the ring never makes the menu unreachable.
      window.__ring.setStatus('side-quest', { running: false })
      r.ring.quiet = await settle('quiet')
      r.ring.pressQuiet = await press()
      r.ring.rowsLeft = document.querySelectorAll(RING).length
      // The host's card is up now, and its own placement runs a frame whenever the
      // box resizes; leave the page the way the other cases leave it, with no card
      // standing open behind the teardown.
      for (var open = 0; open < document.querySelectorAll('[role="menu"]').length + 1; open++) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      }
      await probe.settle()
    })
  })
})()
