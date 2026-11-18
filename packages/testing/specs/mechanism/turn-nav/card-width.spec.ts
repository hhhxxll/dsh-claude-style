/**
 * The turn navigator's card width, held below the host preview's ceiling: a
 * turn's title is one ellipsised line, so the card stops where the longest
 * title runs out instead of standing over the conversation it covers.
 *
 * @capability turn-nav
 * @features turn-nav
 * @risk The card widens past the host preview's 300px ceiling or loses its single ellipsised line, so it stands over the conversation being read and a long title wraps the rows instead of ending in an ellipsis.
 */
import { expect, test } from 'vitest'
import { page } from 'vitest/browser'
import { TURN_NAV_SHEET } from '@dsh-claude-style/client/pure'
import { surfaceAttribute, surfaceClass } from '../../fixtures/surface'

/** The page every rule of the sheet is scoped under. */
const ROOT = surfaceAttribute('skin.root')
/** The width the host preview caps a card at, in pixels (the host's own ceiling). */
const HOST_CEILING = 300
/** The card, one row of it, and the row's title: the skin's own names, from the surface table. */
const CARD = surfaceClass('turn-nav.card')
const ROW = surfaceClass('turn-nav.row')
const TITLE = surfaceClass('turn-nav.title')

/** The width the card itself takes, from the rules that reach a card. */
function cardWidth() {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(TURN_NAV_SHEET)
  // A card built from the surface table is what the sheet's selectors are asked
  // about: the row, the title and the list carry widths of their own, so a name
  // prefix would read one of theirs.
  document.body.setAttribute(ROOT, '')
  const probe = document.createElement('div')
  probe.className = CARD
  document.body.append(probe)
  const widths: number[] = []
  for (const rule of sheet.cssRules) {
    if (rule.type !== CSSRule.STYLE_RULE) continue
    const style = rule as CSSStyleRule
    if (style.style.width === '' || !probe.matches(style.selectorText)) continue
    widths.push(Number.parseFloat(style.style.width))
  }
  probe.remove()
  document.body.removeAttribute(ROOT)
  expect(widths.length).toBeGreaterThan(0)
  // The narrowest declared width is the one the card stands at: every other rule
  // on it either repeats that width or caps it against the page.
  return Math.min(...widths)
}

test('the card stops short of the host preview ceiling, and its titles end in one ellipsised line', async () => {
  expect(cardWidth()).toBeLessThan(HOST_CEILING)
  await page.viewport(1280, 800)
  // The title is the row's flexible part and ends in an ellipsis: a title longer
  // than the card is cut, never wrapped onto a second line.
  const card = document.createElement('div')
  card.className = CARD
  const row = document.createElement('div')
  row.className = ROW
  const title = document.createElement('span')
  title.className = TITLE
  title.textContent = 'a turn title long enough to run past the card twice over, twice over, twice over'
  row.append(title)
  card.append(row)
  document.body.setAttribute(ROOT, '')
  document.body.append(card)
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(TURN_NAV_SHEET)
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  const style = getComputedStyle(title)
  expect(style.textOverflow).toBe('ellipsis')
  expect(style.whiteSpace).toBe('nowrap')
  expect(title.scrollWidth).toBeGreaterThan(title.clientWidth)
  expect(Math.round(card.getBoundingClientRect().width)).toBeLessThanOrEqual(cardWidth())
  card.remove()
  document.body.removeAttribute(ROOT)
})
