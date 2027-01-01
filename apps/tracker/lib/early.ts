// The first answers a page needs, asked for by a script in the page's head
// while the app itself is still downloading. On a slow phone that saves the
// time of two trips to the server. The app takes each answer over once.
type Early = { asked: Record<string, Promise<Response>>; at: number; ready: Promise<unknown> }

// Runs before anything else, so it stands alone and uses nothing from here.
function ask(teamKey: string) {
  if (location.pathname !== '/' && location.pathname !== '/index.html') return
  const asked: Record<string, Promise<Response>> = {}
  const get = (path: string) => {
    asked[path] = fetch(path, { credentials: 'same-origin', cache: 'no-store' })
    // The app reports a failure if it needs the answer.
    asked[path].catch(() => {})
    return asked[path]
  }
  get('/api/auth/get-session')
  const ready = get('/api/v2/workspaces?limit=100')
    .then((response) => (response.ok ? response.clone().json() : { entries: [] }))
    .then(({ entries }: { entries: { id: string; kind: string }[] }) => {
      const teams = entries.filter((x) => x.kind === 'organization')
      const chosen = localStorage.getItem(teamKey)
      for (const space of [
        entries.find((x) => x.kind === 'personal'),
        teams.find((x) => x.id === chosen) ?? teams[0],
      ])
        if (space) get('/api/v2/workspaces/' + space.id + '/snapshot')
    })
    .catch(() => {})
  ;(window as { ttEarly?: Early }).ttEarly = { asked, at: Date.now(), ready }
}
// Where the browser keeps the team that was open last, for someone who
// belongs to several.
export const TEAM = 'tt03-team'
export const earlyScript = '(' + ask.toString() + ')(' + JSON.stringify(TEAM) + ')'

// Like fetch, but takes an answer that is already on its way.
export const fetchEarly: typeof fetch = async (input, init = {}) => {
  const early = typeof window === 'undefined' ? undefined : (window as { ttEarly?: Early }).ttEarly
  if (early) {
    // After a change, or some time, an early answer may be out of date.
    if ((init.method ?? 'GET') !== 'GET' || Date.now() - early.at > 10_000)
      delete (window as { ttEarly?: Early }).ttEarly
    else if (typeof input === 'string' && !new Headers(init.headers).has('if-none-match')) {
      if (input.endsWith('/snapshot')) await early.ready
      const answer = early.asked[input]
      delete early.asked[input]
      if (answer) return answer
    }
  }
  return fetch(input, init)
}
