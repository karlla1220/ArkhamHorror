// The ways a seat is played: a desktop with a mouse, a phone held upright with a finger,
// and a tablet, the desktop's layout with a finger. Every scenario runs the same steps on either; a step that has to
// act differently asks `c.touch` inside a helper (steps.mjs), never in the scenario.
export const DEVICES = {
  desktop: { viewport: { width: 1600, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  // A foldable opened (Galaxy Z Fold inner screen, ~700 CSS px wide): still the phone layout, wider.
  fold: { viewport: { width: 700, height: 840 }, deviceScaleFactor: 2.5, hasTouch: true, isMobile: true },
  // The fold opened in Chrome with its tab strip and address bar showing (a player's screenshot,
  // 2026-12-13: 1800×1573 device px of page): the height a focus screen really gets there.
  foldChrome: { viewport: { width: 800, height: 700 }, deviceScaleFactor: 2.25, hasTouch: true, isMobile: true },
  // The same opened sideways (~1000px): the board's phone layout reaches it (--layout-compact-max 1100).
  foldWide: { viewport: { width: 1000, height: 840 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  // A small Android phone (360×640): the least height a focus screen and the hand must share.
  phoneSmall: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
  // A tablet held sideways (iPad 11", ~720px left under the browser's bars): the PC layout, a finger.
  tablet: { viewport: { width: 1180, height: 720 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  // Not here: a phone held sideways (844×390). Not supported (decided 2026-12-13): the board
  // leaves the map 57px of height there and focus screens fall under the hand.
}
export const isTouch = (device) => Boolean(DEVICES[device]?.hasTouch)
// The phone layout (--layout-compact-max). A tablet is touch without it.
export const isPhone = (device) => isTouch(device) && DEVICES[device].viewport.width <= 1100
