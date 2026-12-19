import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

/* The per-campaign scopes are no longer in `en.ts` -- they are fetched when a
 * game of that campaign is opened (locales/campaigns.ts). A key under one of
 * them is not missing just because `en.ts` does not carry it, so this mirrors
 * what `loadCampaignMessages` merges: the barrel at `en/<scope>.ts`, the
 * `en/<scope>/index.ts` of a scope split across files, and each homebrew
 * campaign's own locale JSON. Reading them here rather than reimplementing the
 * lookup keeps the test honest about what the running app can resolve. */
const kebabToCamel = (name) =>
  name.split('-').reduce((acc, part, i) => acc + (i ? part.charAt(0).toUpperCase() + part.slice(1) : part), '')

async function lazyScopes(server, locale) {
  const scopes = {}
  const merge = (scope, value) => {
    if (!value || typeof value !== 'object') return
    // `trait` is global; homebrew.ts owns it and campaigns.ts strips it here too.
    const { trait: _trait, ...rest } = value
    scopes[scope] = { ...scopes[scope], ...rest }
  }

  const localeDir = resolve(projectRoot, `src/locales/${locale}`)
  for (const entry of readdirSync(localeDir, { withFileTypes: true })) {
    const module = entry.isDirectory()
      ? `/src/locales/${locale}/${entry.name}/index.ts`
      : entry.name.endsWith('.ts')
        ? `/src/locales/${locale}/${entry.name}`
        : null
    if (!module) continue
    if (entry.isDirectory() && !existsSync(resolve(localeDir, entry.name, 'index.ts'))) continue
    const loaded = await server.ssrLoadModule(module)
    merge(entry.name.replace(/\.ts$/, ''), loaded.default ?? loaded)
  }

  const homebrewDir = resolve(projectRoot, 'homebrew')
  if (existsSync(homebrewDir)) {
    for (const campaign of readdirSync(homebrewDir)) {
      const dir = resolve(homebrewDir, campaign, `locales/${locale}`)
      if (!existsSync(dir)) continue
      for (const file of readdirSync(dir)) {
        if (!file.endsWith('.json')) continue
        merge(kebabToCamel(campaign), JSON.parse(readFileSync(resolve(dir, file), 'utf8')))
      }
    }
  }

  // A Return-to box reuses its parent campaign's prose, as campaigns.ts aliases it.
  if (scopes.theForgottenAge) scopes.returnToTheForgottenAge = scopes.theForgottenAge
  return scopes
}

/** Every message `locale` has, as written in the files: the startup bundle plus each campaign's. */
export async function localeCatalog(server, locale) {
  const eager = (await server.ssrLoadModule(`/src/locales/${locale}.ts`)).default
  const lazy = await lazyScopes(server, locale)
  /* A root can exist on both sides -- `theLabyrinthsOfLunacy` is a campaign-log
   * scope in en.ts and a standalone scenario's prose under `standalone` -- so
   * merge rather than let either side replace the other wholesale. */
  const merged = { ...lazy }
  for (const [root, value] of Object.entries(eager)) {
    const existing = merged[root]
    merged[root] =
      existing && typeof existing === 'object' && value && typeof value === 'object'
        ? { ...existing, ...value }
        : value
  }
  return merged
}
