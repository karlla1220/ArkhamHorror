// Serves any checkout for an e2e run without touching the shared dependency
// cache: worktrees symlink node_modules to the main checkout, and vite's default
// cache (node_modules/.vite) would then be re-optimised under the review server.
//   (cd <checkout>/frontend && npx vite --config <this file> --port 8301)
// VITE_E2E_CACHE puts the cache elsewhere, to serve a checkout read-only.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { default: config } = await import(pathToFileURL(resolve(process.cwd(), 'vite.config.js')).href)
export default { ...config, cacheDir: process.env.VITE_E2E_CACHE ?? resolve(process.cwd(), '.vite-e2e') }
