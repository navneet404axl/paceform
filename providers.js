import { dayAgo, sport } from './src/data.js'

const garmin = 'https://personal.connectapi.garmin.com'
const strava = 'https://www.strava.com'

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000), redirect: 'error' })
  if (!response.ok) {
    const error = new Error(response.status === 429 ? 'Rate limit reached. Sync will retry later.' :
      [400, 401, 403].includes(response.status) ? 'Access denied. Check your credentials and reconnect.' :
      'Service unavailable. Try again later.')
    error.status = response.status
    error.retryAfter = Number(response.headers.get('retry-after'))
    throw error
  }
  const body = await response.text()
  if (!body) return null
  try {
    return JSON.parse(body)
  } catch {
    return body.trim()
  }
}

async function fetchActivities(getPage, pageSize) {
  const activities = []
  for (let page = 0; ; page++) {
    const rows = await getPage(page, pageSize)
    if (!Array.isArray(rows)) throw new Error('Unexpected activity response')
    activities.push(...rows)
    if (rows.length < pageSize) return activities
    if (page >= 19) throw new Error('Too many activities')
  }
}

export async function syncGarmin(account, key) {
  if (!account.token || account.expiresAt < Date.now()) {
    const result = await request(garmin + '/personalapitoken-service/personal-api/personal-api-key/token', {
      method: 'POST',
      headers: { Authorization: 'ApiKey ' + key }
    })
    account.token = typeof result === 'string' ? result : result?.access_token ?? result?.accessToken ?? result?.token
    if (!account.token) throw new Error('Missing Garmin token')
    account.expiresAt = Date.now() + 23 * 3600000
  }
  const get = path => request(garmin + path, { headers: { Authorization: 'Bearer ' + account.token } })
  const end = dayAgo(0)
  const start = dayAgo(27)
  const range = '?startDate=' + start + '&endDate=' + end
  const rows = await fetchActivities((page, size) => get(
    '/activitylist-service/activities/search/activities?startDate=' + dayAgo(55) +
    '&endDate=' + end + '&limit=' + size + '&start=' + page * size
  ), 99)
  const activities = rows.map(row => ({
    garminId: row.activityId,
    title: row.activityName,
    sport: sport(row.activityType?.typeKey),
    start: Date.parse(row.startTimeGMT?.replace(' ', 'T') + 'Z'),
    meters: row.distance || 0,
    seconds: row.movingDuration || row.duration || 0,
    elevation: row.elevationGain,
    hr: row.averageHR
  })).filter(row => Number.isFinite(row.start))

  const health = new Map()
  const warnings = []
  for (const [key, name, path, extract, field] of [
    ['sleep', 'Sleep', '/sleep-service/sleep/dailySleepSummariesByDate' + range, data => data, row => row.sleepTimeSeconds],
    ['resting', 'Resting heart rate', '/usersummary-service/v2/dailysummaries' + range, data => data.data, row => row.heartRate?.restingValue],
    ['hrv', 'HRV', '/hrv-service/hrv/daily/' + start + '/' + end, data => data.hrvSummaries, row => row.lastNightAvg]
  ]) {
    try {
      const result = await get(path)
      if (!result) continue
      const readings = extract(result)
      if (!Array.isArray(readings)) throw new Error('Unexpected health response')
      for (const row of readings) {
        const date = row.calendarDate
        if (date) health.set(date, { date, ...health.get(date), [key]: field(row) })
      }
    } catch (error) {
      if (error.status === 429 || error.status === 401) throw error
      warnings.push(name)
      for (const row of account.health ?? []) {
        if (row.date >= start) health.set(row.date, { date: row.date, ...health.get(row.date), [key]: row[key] })
      }
    }
  }
  return { activities, health: [...health.values()], warnings }
}

export async function exchangeStrava(account, params, { clientId, secret }) {
  const tokens = await request(strava + '/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...params })
  })
  if (!tokens.access_token || !tokens.refresh_token) throw new Error('Missing Strava token')
  Object.assign(account, {
    token: tokens.access_token,
    refresh: tokens.refresh_token,
    expiresAt: tokens.expires_at * 1000
  })
}

export async function syncStrava(account, save, credentials) {
  if (account.expiresAt < Date.now() + 60000) {
    await exchangeStrava(account, { grant_type: 'refresh_token', refresh_token: account.refresh }, credentials)
    save()
  }
  const after = Date.parse(dayAgo(55) + 'T00:00') / 1000 - 1
  const rows = await fetchActivities((page, size) => request(
    strava + '/api/v3/athlete/activities?after=' + after + '&per_page=' + size + '&page=' + (page + 1),
    { headers: { Authorization: 'Bearer ' + account.token } }
  ), 100)
  return {
    activities: rows.map(row => ({
      stravaId: row.id,
      title: row.name,
      sport: sport(row.sport_type || row.type),
      start: Date.parse(row.start_date),
      meters: row.distance || 0,
      seconds: row.moving_time || 0,
      elevation: row.total_elevation_gain,
      hr: row.average_heartrate
    })).filter(row => Number.isFinite(row.start))
  }
}
