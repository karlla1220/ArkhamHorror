// Three harness users, one per seat. Authenticate-or-register, like flows/login.mjs,
// but per seat so three browser contexts can hold three different tokens.
import { api } from '../lib/api.mjs'

export const SEATS = [
  { name: 'roland', investigator: '01001', deck: '20344.json' },
  { name: 'daisy', investigator: '01002', deck: '20817.json' },
  { name: 'wendy', investigator: '01005', deck: '20379.json' },
]

const creds = (name) => ({
  username: `e2e-${name}`,
  email: `e2e-${name}@example.com`,
  password: 'harness-e2e-pw-12345',
})

// One login per seat per run: each costs ~0.7 s, and a run imports a game per scenario.
const tokens = {}
export const loginSeat = (name) => (tokens[name] ??= login(name))

async function login(name) {
  const c = creds(name)
  try {
    return (await api.authenticate(c)).token
  } catch (e) {
    if (e.status !== 401 && e.status !== 400 && e.status !== 404) throw e
    return (await api.register(c)).token
  }
}
