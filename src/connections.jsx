import React, { useState } from 'react'
import { ArrowUpRight, Check, ChevronDown } from 'lucide-react'
import { timeText } from './metrics'

export async function post(path, body = {}) {
  const response = await fetch('/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function Account({ name, source, configured, update, busy, setBusy }) {
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')
  const garmin = name === 'garmin'
  const title = garmin ? 'Garmin Connect' : 'Strava'
  const status = source?.syncing ? 'Syncing…' : source?.syncedAt ? 'Synced ' + timeText(source.syncedAt) : 'Connected'

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    setError('')
    setBusy(true)
    try {
      const result = source ? await post('disconnect', { source: name }) : await post(name, Object.fromEntries(new FormData(form)))
      if (result.url) return window.location.assign(result.url)
      form.reset()
      update(result)
      setExpanded(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <form onSubmit={submit} className="account">
    <button type="button" className="row account-head" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <span><strong>{title}</strong><small>{garmin ? 'Activities, sleep, resting heart rate and HRV' : 'Activities, distance, pace and heart rate'}</small></span>
      {source && <span className="connected"><Check size={15}/>{status}</span>}
      <ChevronDown size={18}/>
    </button>
    {source?.error && <p role="alert">{source.error}</p>}
    {!!source?.warnings?.length && <p role="alert">Couldn’t update {source.warnings.join(', ')}. Showing available readings.</p>}
    {expanded && <div className="account-body">
      {source ? <p>Disconnecting clears this account’s saved activity data and tokens. Values in .env stay in the file.</p> :
        configured ? <p>Credentials configured. {garmin ? 'Connect to fetch your Garmin data.' : 'Continue to Strava to allow activity access.'}</p> :
        garmin ? <>
          <p>Open Garmin Connect and create a Personal API Key. Save it as GARMIN_API_KEY in .env and reload this page, or enter it below.</p>
          <a target="_blank" rel="noreferrer" href="https://connect.garmin.com/app/settings/personalApiToken">Open Garmin settings <ArrowUpRight size={15}/></a>
          <label>Personal API Key<input type="password" required name="key" autoComplete="off"/></label>
        </> : <>
          <p>Create a personal Strava API app. Use <b>http://127.0.0.1:4173</b> for the website and <b>127.0.0.1</b> for the authorization callback domain. Save STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET in .env and reload this page, or enter them below.</p>
          <a target="_blank" rel="noreferrer" href="https://www.strava.com/settings/api">Open Strava API settings <ArrowUpRight size={15}/></a>
          <label>Client ID<input name="clientId" required pattern="[0-9]+" inputMode="numeric"/></label>
          <label>Client secret<input type="password" required name="secret" autoComplete="off"/></label>
        </>}
      {!source && !configured && <p>Keys entered directly are saved in plain text in .data/accounts.json.</p>}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} type="submit" className="primary">{busy ? 'Working…' : source ? 'Disconnect' : garmin ? 'Connect Garmin' : 'Authorize on Strava'}</button>
    </div>}
  </form>
}

export function Connections({ data, update, message }) {
  const [busy, setBusy] = useState(false)
  return <>
    <h2>Connected accounts</h2>
    <p>Sync runs every five minutes while Paceform is running. Paceform reads credentials from .env and saves synced data locally on this Mac.</p>
    {message && <p role="alert">{message}</p>}
    {['garmin', 'strava'].map(name =>
      <Account key={name} name={name} source={data.sources[name]} configured={data.configured?.[name]} update={update} busy={busy} setBusy={setBusy}/>)}
    {data.demo && <p>Sample data will disappear when you connect your first account.</p>}
  </>
}
