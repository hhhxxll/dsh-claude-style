/**
 * The ring around the account's face (packages/client/src/features/account/
 * account-ring.ts): what it reports, where it stands, and what its press is for.
 * The ring is drawn around the host's own account row, and it is the whole of
 * the report — a waiting turn, an unread finish and a failure each leave a
 * still ring whose colour says which; a running session breathes only when the
 * setting asks for it.
 *
 * @capability account-ring
 * @features account
 * @risk An error in the open conversation goes unnoticed, a failure elsewhere distracts from the conversation on screen, or the ring takes the account menu away from its own row.
 */
import { spec } from '../../fixtures/behaviour.mjs'

/** The four states the ring reports: the order the feature ranks them by, least urgent first. */
const REPORTS = ['running', 'done', 'waiting', 'failed']

/**
 * The ring as the page draws it: the state it carries, its box against the face
 * it surrounds, the band the paint is made of, and whether the row is a press
 * away from a session.
 *
 * The band is cut out of the span by a radial mask and painted by a conic
 * gradient, so the reading takes the mask and the gradient rather than a border
 * colour: the state lives in `--account-ring-ink`, which is what a colour
 * assertion has to compare.
 */
function reading(t) {
  return t.page.evaluate(([ringSelector, stateAttribute, pressAttribute]) => {
    const rings = [...document.querySelectorAll(ringSelector)]
    const ring = rings[0] ?? null
    const row = document.getElementById('host-account')
    const photo = row === null ? null : row.querySelector('img')
    const box = ring === null ? null : ring.getBoundingClientRect()
    const pic = photo === null ? null : photo.getBoundingClientRect()
    const style = ring === null ? null : getComputedStyle(ring)
    const sweep = ring === null ? null : getComputedStyle(ring, '::before')
    return {
      rings: rings.length,
      state: ring === null ? null : ring.getAttribute(stateAttribute),
      pressed: row !== null && row.hasAttribute(pressAttribute),
      title: row === null ? null : row.getAttribute('title'),
      width: box === null ? 0 : box.width,
      photo: pic === null ? 0 : pic.width,
      radius: style === null ? null : style.borderTopLeftRadius,
      border: style === null ? null : style.borderTopWidth,
      masked: style === null ? false : style.maskImage !== 'none' && style.maskImage !== '',
      track: style === null ? null : style.backgroundColor,
      sweep: sweep === null ? null : sweep.backgroundImage,
      ink: style === null ? null : style.getPropertyValue('--account-ring-ink').trim(),
      offsetX: box === null || pic === null ? null : box.left + box.width / 2 - (pic.left + pic.width / 2),
      offsetY: box === null || pic === null ? null : box.top + box.height / 2 - (pic.top + pic.height / 2),
      runs: ring === null
        ? []
        : document.getAnimations()
          .filter((animation) => animation.effect !== null && animation.effect.target === ring)
          .map((animation) => ({
            playState: animation.playState,
            duration: Number(animation.effect.getComputedTiming().duration),
            on: animation.effect.pseudoElement ?? null,
          })),
    }
  }, [t.surface('account.ring-face'), t.surface.attribute('account.ring'), t.surface.attribute('account.ring-press')])
}

/**
 * Publish one piece of news the way the host does, then take the reading back.
 * The stand-in carries the host's own session status map and every session's
 * event feed, so the state is written into the host's services rather than
 * assumed on the skin.
 */
async function news(t, script) {
  await t.page.evaluate(script)
  await t.settle()
  return reading(t)
}

/**
 * The reader pressing the account row, and what the page did with it. The
 * pointer arriving also starts the hover that opens the card, so the press is
 * read with that hover switched off: what is left is the press itself.
 */
async function pressRow(t) {
  await t.prefs({ autoPopover: 'off' })
  const before = await t.read.count('[role="menu"]')
  await t.page.locator('#host-account').click()
  await t.settle()
  return {
    opened: await t.page.evaluate(() => window.__ring.opened()),
    menus: (await t.read.count('[role="menu"]')) - before,
  }
}

/** A session the reader is not looking at, working; and one that has finished. */
const WORKING = () => {
  window.__ring.setCurrent('study-session')
  window.__ring.setStatus('side-quest', { running: true })
}
const FINISHED = () => {
  window.__ring.setCurrent('study-session')
  window.__ring.setStatus('side-quest', { running: false, completionUnread: true })
}

/**
 * The reader opening or closing the sidebar. The stand-in writes the host's own
 * collapse marker on the frame, which is the fact the ring reads off the row's
 * ancestors to decide it has a seat; the page starts closed, because the rail is
 * where the ring lives.
 */
async function sidebar(t, closed) {
  await t.page.evaluate((isClosed) => window.__ring.setSidebar(isClosed), closed)
  await t.settle()
  return reading(t)
}

export default spec({ page: 'account-ring' }, ({ test }) => {
  test('the row starts bare, and a session working is not news under the setting the host ships with', async (t) => {
    await t.settle()
    const rest = await reading(t)
    t.expectThat.equal(rest.state, null, 'nothing is drawn before a session has anything to say')
    t.expectThat.equal(rest.rings, 0, 'and no ring stands on the page at all')
    const running = await news(t, WORKING)
    t.expectThat.equal(running.state, null, `a session working elsewhere stays quiet (${running.state})`)
  })

  test('the widest setting draws the running turn, and it breathes while it runs', async (t) => {
    await t.prefs({ accountRing: 'all' })
    const running = await news(t, WORKING)
    t.expectThat.equal(running.state, 'running', 'the ring reports the running turn')
    t.expectThat.equal(REPORTS.includes(running.state), true, `the state is one the ring reports (${running.state})`)
    t.expectThat.equal(running.runs.some((one) => one.playState === 'running'), true, 'and the ring plays an animation while it runs')
  })

  test('the ring stands around the face, not beside it', async (t) => {
    await t.prefs({ accountRing: 'all' })
    const ring = await news(t, WORKING)
    t.expectThat.equal(ring.rings, 1, 'one ring, on the account row')
    t.expectThat.equal(ring.width > ring.photo, true, `the ring is wider than the face it holds (${ring.width} > ${ring.photo})`)
    t.expectThat.equal(ring.radius, '50%', 'it is a circle')
    t.expectThat.equal(Math.abs(ring.offsetX) <= 1 && Math.abs(ring.offsetY) <= 1, true, `and its centre is the face's (${ring.offsetX}, ${ring.offsetY})`)
    // The band is cut into the box, so the hole it leaves is the face's own
    // diameter: a border would be rounded per side and read as four widths.
    t.expectThat.equal(ring.masked, true, 'the band is cut out of the box by a mask')
    t.expectThat.equal(Number.parseFloat(ring.border), 0, 'and no border is stroked inside it')
  })

  test('the running sweep travels round the face while the band itself breathes', async (t) => {
    await t.prefs({ accountRing: 'all' })
    const ring = await news(t, WORKING)
    t.expectThat.equal(ring.sweep !== null && ring.sweep !== 'none', true, `the lit sweep is a gradient (${ring.sweep})`)
    t.expectThat.equal(ring.track !== 'rgba(0, 0, 0, 0)', true, 'and the track under it is painted, so the gap shows')
    const spinning = ring.runs.filter((one) => one.playState === 'running')
    t.expectThat.equal(spinning.some((one) => one.on === '::before'), true, `the sweep travels round the ring (${JSON.stringify(spinning)})`)
    // The breath is what makes it a lamp rather than a spinner: the band's own
    // box brightens and dims on a period that is not a whole number of turns of
    // the head, so the two motions never line up.
    t.expectThat.equal(spinning.some((one) => one.on === null), true, `and the band itself breathes (${JSON.stringify(spinning)})`)
    const breath = spinning.find((one) => one.on === null)
    t.expectThat.equal(breath.duration >= 1000, true, `the breath is slow enough to read as one (${breath.duration}ms)`)
  })

  test('a hover over the row goes nowhere, whatever the ring says', async (t) => {
    const done = await news(t, FINISHED)
    t.expectThat.equal(done.state, 'done', 'the finish stands on the ring first')
    // The hover preference opens the account menu by pressing the row from
    // script. That press carries no pointer of its own, so it is not the
    // reader's: it must never carry them to another session.
    await t.prefs({ autoPopover: 'all' })
    await t.page.locator('#host-account').hover()
    await t.settle()
    await t.page.waitForTimeout(300)
    await t.settle()
    const after = await t.page.evaluate(() => ({ opened: window.__ring.opened(), current: window.__ring.current() }))
    t.expectThat.equal(after.opened.length, 0, `a hover opened no session (${JSON.stringify(after.opened)})`)
    t.expectThat.equal(after.current, 'study-session', 'and the reader stayed where they were')
    const still = await reading(t)
    t.expectThat.equal(still.state, 'done', 'the ring still reports the finish it was reporting')
  })

  test('an unread finish leaves a still ring that names the session, and its press opens that session', async (t) => {
    const done = await news(t, FINISHED)
    t.expectThat.equal(done.state, 'done', 'the ring reports the finish')
    t.expectThat.equal(done.pressed, true, 'the row answers a press with that session')
    t.expectThat.equal(typeof done.title === 'string' && done.title.length > 0, true, `the row says where the press goes (${done.title})`)
    t.expectThat.equal(done.runs.every((one) => one.playState !== 'running'), true, 'the finish is a still mark, not a loop')
    const pressed = await pressRow(t)
    t.expectThat.equal(pressed.opened.length, 1, 'the press opened exactly one session')
    t.expectThat.equal(pressed.menus, 0, 'and the account menu did not come up behind it')
  })

  test('a tool error asks only in the conversation on screen', async (t) => {
    const here = await news(t, () => {
      window.__ring.setCurrent('study-session')
      window.__ring.setStatus('study-session', { running: true })
      window.__ring.toolError('study-session')
    })
    t.expectThat.equal(here.state, 'failed', 'the open conversation reports its tool error')
    const elsewhere = await news(t, () => window.__ring.setCurrent('side-quest'))
    t.expectThat.equal(elsewhere.state, null, 'the same error is quiet once that conversation is not on screen')
  })

  test('only the conversation on screen reports its failure, until a later turn of it ends well', async (t) => {
    const hidden = await news(t, () => {
      window.__ring.setCurrent('study-session')
      window.__ring.fail('side-quest')
    })
    t.expectThat.equal(hidden.state, null, 'a failure in another session stays quiet')
    const failed = await news(t, () => window.__ring.setCurrent('side-quest'))
    t.expectThat.equal(failed.state, 'failed', 'opening that conversation shows the failure it carries')
    t.expectThat.equal(failed.pressed, true, 'and its row is a press away from that conversation')
    // The agent reads its own tool error and carries on: the turn it was in ends
    // well a moment later. That end is not the conversation working again.
    const carried = await news(t, () => window.__ring.endTurn('side-quest', 'completed'))
    t.expectThat.equal(carried.state, 'failed', 'the failure outlives the turn it happened in')
    const elsewhere = await news(t, () => window.__ring.setStatus('other-session', { running: false, completionUnread: true }))
    t.expectThat.equal(elsewhere.state, 'failed', 'a failure outranks a finish elsewhere')
    const pressed = await pressRow(t)
    t.expectThat.equal(pressed.opened.length, 1, 'the press went to one conversation')
    t.expectThat.equal(pressed.opened[0], 'side-quest', 'and that conversation is the one that failed')
    t.expectThat.equal(pressed.menus, 0, 'and it did not open the account menu')
    // The next turn ends well: the failure is answered, and the finish that was
    // standing behind it is now the loudest thing left.
    const settled = await news(t, () => {
      window.__ring.nextTurn('side-quest')
      window.__ring.endTurn('side-quest', 'completed')
    })
    t.expectThat.equal(settled.state, 'done', 'with the failure answered, the finish elsewhere is what asks')
    const bare = await news(t, () => {
      window.__ring.setStatus('other-session', { running: false, completionUnread: false })
    })
    t.expectThat.equal(bare.state, null, 'nothing asks any more')
    t.expectThat.equal(bare.rings, 0, 'and the ring is gone from the row')
  })

  test('a turn waiting on the reader asks in its own colour, and the menu is the host\'s again when nothing asks', async (t) => {
    const waiting = await news(t, () => {
      window.__ring.setCurrent('study-session')
      window.__ring.setStatus('side-quest', { running: true, pendingInteraction: { kind: 'approval' } })
    })
    t.expectThat.equal(waiting.state, 'waiting', 'the waiting turn has a state of its own')
    t.expectThat.equal(waiting.pressed, true, 'which also answers a press')
    t.expectThat.equal(waiting.runs.every((one) => one.playState !== 'running'), true, 'and it asks with a still ring, not a loop')
    const quiet = await news(t, () => window.__ring.setStatus('side-quest', { running: false }))
    t.expectThat.equal(quiet.state, null, 'with nothing asking the ring stands down')
    const pressed = await pressRow(t)
    t.expectThat.equal(pressed.opened.length, 0, 'the press opens no session of its own')
    t.expectThat.equal(pressed.menus > 0, true, 'and the account menu opens, as the host draws it')
  })

  test('the setting off hands the row back bare, and reduced motion holds the ring still', async (t) => {
    await t.prefs({ accountRing: 'all' })
    await news(t, () => {
      window.__ring.setCurrent('study-session')
      window.__ring.setStatus('side-quest', { running: true })
    })
    await t.prefs({ accountRing: 'off' })
    t.expectThat.equal((await reading(t)).rings, 0, 'the setting off draws no ring, whatever the sessions say')
    await t.prefs({ accountRing: 'all', motion: 'reduced' })
    await t.settle()
    const still = await reading(t)
    t.expectThat.equal(still.state, 'running', 'the state still reports')
    t.expectThat.equal(still.runs.every((one) => one.playState !== 'running' || one.duration === 0), true, 'and nothing plays under reduced motion')
  })

  test('opening the sidebar hands the row back whole, and closing it brings the ring back', async (t) => {
    const waiting = await news(t, FINISHED)
    t.expectThat.equal(waiting.state, 'done', 'the ring stands in the collapsed rail')
    t.expectThat.equal(waiting.pressed, true, 'and the row answers a press with that session')
    // The reader opens the sidebar: the session list above says everything the
    // ring would, so the row is the host's own again in all three ways — no
    // mark, no words on it, and a press that opens the account card.
    const opened = await sidebar(t, false)
    t.expectThat.equal(opened.state, null, `opening the sidebar takes the mark off the row (${opened.state})`)
    t.expectThat.equal(opened.rings, 0, 'and the ring leaves the page')
    t.expectThat.equal(opened.pressed, false, 'the row no longer promises a press elsewhere')
    t.expectThat.equal(opened.title, null, 'and nothing is written on it')
    const pressed = await pressRow(t)
    t.expectThat.equal(pressed.opened.length, 0, `the press opened no session (${JSON.stringify(pressed.opened)})`)
    t.expectThat.equal(pressed.menus > 0, true, 'and the account menu came up, as the host draws it')
    // Closing it again: the news that was waiting is still waiting.
    const back = await sidebar(t, true)
    t.expectThat.equal(back.state, 'done', 'closing the sidebar brings the finish back')
    t.expectThat.equal(back.pressed, true, 'and the row answers a press with it again')
  })
})
