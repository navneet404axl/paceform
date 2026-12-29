import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { parseEnv } from 'node:util'
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { syncGarmin, syncStrava, exchangeStrava } from './providers.js'
import { mergeActivities } from './src/data.js'

const host = '127.0.0.1:4173'
const origin = 'http://' + host
const store = resolve('.data/accounts.json')
const accounts = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {}
const syncing = new Map()
let pendingAuth

function credentials() {
  const file = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {}
  return {
    key: (process.env.GARMIN_API_KEY ?? file.GARMIN_API_KEY)?.trim(),
    clientId: (process.env.STRAVA_CLIENT_ID ?? file.STRAVA_CLIENT_ID)?.trim(),
    secret: (process.env.STRAVA_CLIENT_SECRET ?? file.STRAVA_CLIENT_SECRET)?.trim()
  }
}

function save() {
  const stored = { ...accounts }
  if (stored.garmin && !stored.garmin.key) {
    stored.garmin = { ...stored.garmin }
    delete stored.garmin.token
    delete stored.garmin.expiresAt
  }
  mkdirSync('.data', { recursive: true, mode: 0o700 })
  writeFileSync(store + '.tmp', JSON.stringify(stored), { mode: 0o600 })
  renameSync(store + '.tmp', store)
}

function snapshot() {
  const { garmin, strava } = accounts
  const sources = {}
  for (const [name, account] of Object.entries(accounts)) {
    sources[name] = {
      syncedAt: account.syncedAt,
      error: account.error,
      warnings: account.warnings,
      syncing: syncing.has(name)
    }
  }
  const { key, clientId, secret } = credentials()
  return {
    configured: { garmin: Boolean(key), strava: Boolean(clientId && secret) },
    sources,
    activities: mergeActivities(garmin?.activities ?? [], strava?.activities ?? []),
    health: garmin?.health ?? []
  }
}

function sync(name) {
  if (syncing.has(name)) return syncing.get(name)
  const account = accounts[name]
  if (!account || account.retryAt > Date.now()) return
  const job = (async () => {
    try {
      const { key, clientId, secret } = credentials()
      const missing = name === 'garmin'
        ? !key && !account.key
        : !(clientId && secret) && !(account.clientId && account.secret)
      if (missing) {
        account.error = 'Check your credentials in .env to resume sync.'
        return
      }
      const data = name === 'garmin'
        ? await syncGarmin(account, key || account.key)
        : await syncStrava(account, save, clientId && secret ? { clientId, secret } : account)
      Object.assign(account, data, { syncedAt: Date.now(), error: null, retryAt: null })
    } catch (error) {
      if (error.status === 401 && name === 'garmin') account.token = null
      if (error.status === 429) account.retryAt = Date.now() + (error.retryAfter || 900) * 1000
      account.error = error.status ? error.message : 'Sync failed. Check the connection and try again.'
    }
    save()
  })().finally(() => syncing.delete(name))
  syncing.set(name, job)
  return job
}

function refresh() {
  return Promise.all(Object.keys(accounts).map(sync))
}

async function readBody(req) {
  let body = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    body += chunk
    if (body.length > 8192) throw new Error('Invalid request')
  }
  return JSON.parse(body)
}

const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2'
}

async function handle(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Content-Security-Policy', "default-src 'self'; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
  if (req.headers.host !== host) return res.writeHead(403).end()
  const { pathname, searchParams } = new URL(req.url, origin)
  const json = (data, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))

  if (req.method === 'GET' && pathname === '/strava/callback') {
    const state = searchParams.get('state')
    const auth = pendingAuth
    if (!auth || auth.state !== state || auth.expires < Date.now() ||
        !req.headers.cookie?.split('; ').includes('oauth=' + state)) return res.writeHead(403).end()
    pendingAuth = null
    const code = searchParams.get('code')
    const scopes = searchParams.get('scope')?.split(',') ?? []
    if (!code || !scopes.includes('activity:read_all')) return res.writeHead(303, { Location: '/?strava=denied' }).end()
    const account = auth.manual ? { clientId: auth.clientId, secret: auth.secret } : {}
    try {
      await exchangeStrava(account, { code, grant_type: 'authorization_code' }, auth)
      await syncing.get('strava')
      accounts.strava = account
      save()
      sync('strava')
      return res.writeHead(303, { Location: '/?strava=connected' }).end()
    } catch {
      return res.writeHead(303, { Location: '/?strava=error' }).end()
    }
  }

  if (req.method === 'GET') {
    if (pathname === '/api/data') return json(snapshot())
    const file = pathname === '/' ? '/index.html' : pathname
    if (!/^\/(?:index\.html|trail\.jpg|paceform\.png|assets\/[\w.-]+)$/.test(file)) return res.writeHead(404).end()
    const content = readFileSync('dist' + file)
    return res.writeHead(200, { 'Content-Type': mime[extname(file)] }).end(content)
  }

  if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') {
    return res.writeHead(403).end()
  }
  const body = await readBody(req)
  if (pathname === '/api/sync') {
    await refresh()
    return json(snapshot())
  }
  if (pathname === '/api/garmin') {
    const configuredKey = credentials().key
    const key = configuredKey || body.key?.trim()
    if (!key) return json({ error: 'Enter your Garmin Personal API Key.' }, 400)
    await syncing.get('garmin')
    const account = configuredKey ? {} : { key }
    try {
      Object.assign(account, await syncGarmin(account, key), { syncedAt: Date.now() })
    } catch (error) {
      return json({ error: error.status ? error.message : 'Could not connect to Garmin. Try again.' }, 400)
    }
    accounts.garmin = account
    save()
    return json(snapshot())
  }
  if (pathname === '/api/strava') {
    const config = credentials()
    const manual = !(config.clientId && config.secret)
    const clientId = manual ? body.clientId?.trim() : config.clientId
    const secret = manual ? body.secret?.trim() : config.secret
    if (!/^\d+$/.test(clientId) || !secret) return json({ error: 'Enter your Strava client ID and secret.' }, 400)
    const state = randomBytes(32).toString('hex')
    pendingAuth = { clientId, secret, manual, state, expires: Date.now() + 600000 }
    res.setHeader('Set-Cookie', 'oauth=' + state + '; HttpOnly; SameSite=Lax; Path=/strava/callback; Max-Age=600')
    const params = new URLSearchParams({
      client_id: clientId, redirect_uri: origin + '/strava/callback',
      response_type: 'code', scope: 'activity:read_all', state
    })
    return json({ url: 'https://www.strava.com/oauth/authorize?' + params })
  }
  if (pathname === '/api/disconnect' && ['garmin', 'strava'].includes(body.source)) {
    await syncing.get(body.source)
    delete accounts[body.source]
    save()
    return json(snapshot())
  }
  return res.writeHead(404).end()
}

createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Could not complete this request.' }))
  })
}).listen(4173, '127.0.0.1', () => {
  console.log('Paceform is running at ' + origin)
  refresh()
  setInterval(refresh, 300000)
})
