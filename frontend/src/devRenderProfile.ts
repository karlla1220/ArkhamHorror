import type { App } from 'vue'

/* Dev-only render profiler, opt in with `localStorage.vuePerf = '1'` and a reload
 * (the e2e harness sets it under VUE_PERF=1). Turns on app.config.performance, so
 * Chrome's Performance panel shows each component's init/render/patch in the
 * Timings track, and tallies them in `window.__vuePerf` with what triggered each
 * re-render (onRenderTriggered for every component) and how often each updated. `__vuePerf.take()` returns
 * the tallies since the last take and resets them. */
type Tally = Record<string, { n: number; ms: number }>

export function installRenderProfile(app: App) {
  app.config.performance = true
  let renders: Tally = {}
  let triggers: Record<string, number> = {}
  let updates: Record<string, number> = {}
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (!e.name.startsWith('<')) continue
      const t = (renders[e.name] ??= { n: 0, ms: 0 })
      t.n++
      t.ms += e.duration
    }
    performance.clearMeasures()
  }).observe({ entryTypes: ['measure'] })
  // A built-in (TransitionGroup…) is named after the component that draws it.
  const nameOf = (vm: any) => {
    const own = vm.$options.name ?? vm.$options.__name ?? '?'
    return own === 'TransitionGroup' || own === 'BaseTransition' ? `${own} in ${vm.$parent?.$options.__name ?? '?'}` : own
  }
  app.mixin({
    renderTriggered(e: { key: unknown; type: string }) {
      const k = `${nameOf(this)} ← ${String(e.key)} (${e.type})`
      triggers[k] = (triggers[k] ?? 0) + 1
    },
    updated() {
      const k = nameOf(this)
      updates[k] = (updates[k] ?? 0) + 1
    },
  })
  ;(window as any).__vuePerf = {
    take() {
      const out = { renders, triggers, updates }
      renders = {}
      triggers = {}
      updates = {}
      return out
    },
  }
}
