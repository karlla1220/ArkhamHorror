// A phase starting plays as a 재생 장면 with no card: the heading alone, "단계" over the
// phase's name. The investigation phase is begun again; then the enemy phase, which runs
// on through upkeep into mythos, where the doom fills agenda 1 (set at 2/3) and it advances
// as a scene: the four phase starts and the agenda advance beside them, in every window.
// Upkeep's draws show as reveals first, which hold the rows back until closed (each window
// closes its own). Filmed from a fresh window (<phase>.webm, cut from phases-full.webm).
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'

export const fixture = 'gathering-3p.json'

export async function setup({ debug, engine }) {
  const g = await engine.get()
  await engine.raw(debug.doom(Object.keys(g.agendas)[0], 2))
}

// Every title scene each window plays: [eyebrow, title].
const RECORD = () => {
  window.__titles = []
  let last = ''
  clearInterval(window.__titlesTimer)
  window.__titlesTimer = setInterval(() => {
    const a = document.querySelector('.action-announcer--title')
    const s = a ? [a.querySelector('.fs-eyebrow')?.innerText ?? '', a.querySelector('.fs-title')?.innerText ?? ''] : null
    const key = JSON.stringify(s)
    if (s && key !== last) window.__titles.push(s)
    last = key
  }, 25)
}

const FFMPEG = ['ffmpeg-1013', 'ffmpeg-1011'].map((d) => `${homedir()}/.cache/ms-playwright/${d}/ffmpeg-linux`).find(existsSync)
function cut(src, at, dst, seconds) {
  if (!FFMPEG) return null
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, at - 0.4)), '-t', String(seconds), '-i', src, '-c:v', 'libvpx-vp9', '-b:v', '3M', dst])
  return dst
}

const PHASES = { investigation: '조사', enemy: '적', upkeep: '정리', mythos: '신화' }

export const steps = [
  {
    name: 'The investigation phase begun again, then the enemy phase on through upkeep into mythos → every window plays each start as a title scene; the agenda then advances as a card scene',
    run: async (c) => {
      await c.decides('roland')
      await Promise.all(c.names.map((n) => c.page(n).evaluate(RECORD)))
      const film = await c.window('roland', { video: true })
      await film.page.evaluate(RECORD)
      await film.page.mouse.move(2, 898) // off the board: no hover preview over the scene
      await c.sleep(800)
      // When the film shows each scene: a title scene by its title, the agenda by its card.
      const at = {}
      const watching = film.page.evaluate(() => new Promise((done) => {
        const seen = {}
        const t0 = performance.now()
        const tick = setInterval(() => {
          const title = document.querySelector('.action-announcer--title .fs-title')?.innerText
          if (title && !(title in seen)) seen[title] = performance.now() - t0
          if (document.querySelector('.action-announcer--scene .action-announcer__art') && !('agenda' in seen)) seen.agenda = performance.now() - t0
          if ('agenda' in seen) { clearInterval(tick); done(seen) }
        }, 20)
        setTimeout(() => { clearInterval(tick); done(seen) }, 60000)
      }))
      const since = film.ms()
      await c.engine.raw({ tag: 'Begin', contents: 'InvestigationPhase' })
      await c.until('the investigation title in the film', async () =>
        (await film.page.evaluate(() => window.__titles)).some(([, t]) => t === '조사') || 'not yet', 20000)
      await c.sleep(2500)
      // Upkeep draws a card for each investigator, shown to the drawer as a spotlight that
      // holds the playback until it is closed: close each as it shows.
      let closing = true
      const closer = (async () => {
        while (closing) {
          for (const p of [...c.names.map((n) => c.page(n)), film.page]) await p.locator('.crf-backdrop .crf-continue-btn, .spotlight .spotlight__ok').first().click({ timeout: 200 }).then(() => p.mouse.move(2, 898), () => {})
          await c.sleep(200)
        }
      })()
      await c.engine.raw({ tag: 'Begin', contents: 'EnemyPhase' })
      const seen = await watching
      for (const [k, ms] of Object.entries(seen)) at[k] = (since + ms) / 1000
      await c.until('every window to play the four phase starts', async () => {
        const all = await Promise.all(c.names.map((n) => c.page(n).evaluate(() => window.__titles)))
        const missing = c.names.flatMap((n, k) => Object.values(PHASES).filter((p) => !all[k].some(([e, t]) => e === '단계' && t === p)).map((p) => `${n}:${p}`))
        return missing.length === 0 || `${missing.join(' ')}; ${JSON.stringify(all)}`
      }, 30000)
      closing = false
      await closer
      await c.sleep(2500)
      const raw = await film.stop('phases-full')
      const videos = Object.entries(PHASES).map(([name, title]) => at[title] !== undefined && cut(raw, at[title], `${c.outDir}/phase-${name}.webm`, 2.6))
      if (at.agenda !== undefined) videos.push(cut(raw, at.agenda, `${c.outDir}/agenda-advance.webm`, 2.6))
      return `${JSON.stringify(at)} ${videos.filter(Boolean).join(' ')}`
    },
  },
]
