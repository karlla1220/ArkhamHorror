// The two ways a seat is played: a desktop with a mouse, and a phone held upright
// with a finger. Every scenario runs the same steps on either; a step that has to
// act differently asks `c.touch` inside a helper (steps.mjs), never in the scenario.
export const DEVICES = {
  desktop: { viewport: { width: 1600, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
}
export const isTouch = (device) => Boolean(DEVICES[device]?.hasTouch)
