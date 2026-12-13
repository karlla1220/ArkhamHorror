// The two ways a seat is played: a desktop with a mouse, and a phone held upright
// with a finger. Every scenario runs the same steps on either; a step that has to
// act differently asks `c.touch` inside a helper (steps.mjs), never in the scenario.
export const DEVICES = {
  desktop: { viewport: { width: 1600, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  // A foldable opened (Galaxy Z Fold inner screen, ~700 CSS px wide): still the phone layout, wider.
  fold: { viewport: { width: 700, height: 840 }, deviceScaleFactor: 2.5, hasTouch: true, isMobile: true },
  // The same opened sideways (~1000px): the board's phone layout reaches it (--layout-compact-max 1100).
  foldWide: { viewport: { width: 1000, height: 840 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
}
export const isTouch = (device) => Boolean(DEVICES[device]?.hasTouch)
