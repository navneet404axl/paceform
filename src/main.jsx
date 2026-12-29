import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, ArrowRight, ArrowUpRight, CalendarDays, ChevronDown, ChevronRight, HeartPulse,
  LayoutGrid, Link2, RefreshCw, Sparkles, X
} from 'lucide-react'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource-variable/manrope/wght.css'
import './style.css'
import { demoData, dayKey } from './data'
import { clock, dateText, distance, insights, report, sportBadge, stats, timeText } from './metrics'
import { TrainingVolume, Recovery, MetricDetails } from './charts'
import { Connections, post } from './connections'

const pages = { Overview: LayoutGrid, Activities: Activity, Recovery: HeartPulse }

function Modal({ children, close }) {
  const dialog = useRef(null)
  useEffect(() => {
    dialog.current.showModal()
  }, [])
  return <dialog ref={dialog} onCancel={close} onClick={e => { if (e.target === dialog.current) close() }}>
    <div className="modal">
      <button className="close" onClick={close} aria-label="Close"><X size={20}/></button>
      {children}
    </div>
  </dialog>
}

function Stats({ workout }) {
  return <div className="stats">
    {stats(workout).map(([label, value, unit]) => <div key={label}>
      <span>{label}</span><strong>{value} <small>{value !== '—' && unit}</small></strong>
    </div>)}
  </div>
}

function Latest({ workout, open, connect }) {
  if (!workout) return <section className="hero">
    <h2>No activities yet</h2>
    <button className="primary" onClick={connect}>Manage accounts</button>
  </section>
  const today = dayKey(new Date(workout.start)) === dayKey()
  return <button className="hero" onClick={() => open(workout)}>
    <span className="latest"><i/>Latest activity <span>{today ? 'Today' : dateText(workout.start)} · {timeText(workout.start)}</span></span>
    <h2>{workout.title || workout.sport}</h2>
    <Stats workout={workout}/>
    <span className="hero-arrow"><ArrowRight size={22}/></span>
  </button>
}

function WorkoutDetails({ workout, demo }) {
  const sources = [workout.garminId != null && 'Garmin Connect', workout.stravaId != null && 'Strava'].filter(Boolean)
  return <>
    <h2>{workout.title || workout.sport}</h2>
    <p>{workout.sport} · {dateText(workout.start, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })} · {timeText(workout.start)}</p>
    <Stats workout={workout}/>
    <div className="row detail"><span>Elevation gain</span><strong>{workout.elevation == null ? '—' : Math.round(workout.elevation) + ' m'}</strong></div>
    <div className="row detail"><span>Sources</span><strong>{sources.join(' + ')}</strong></div>
    {demo ? <p>Sample activity</p> : workout.stravaId != null &&
      <a href={'https://www.strava.com/activities/' + workout.stravaId} target="_blank" rel="noreferrer">View on Strava <ArrowUpRight size={16}/></a>}
  </>
}

function Activities({ items, open, showAll }) {
  const [filter, setFilter] = useState('All sports')
  const options = ['All sports', ...new Set(items.map(item => item.sport))]
  const workouts = showAll ? items.slice(0, 4) : items.filter(item => !options.includes(filter) || filter === 'All sports' || item.sport === filter)
  return <section className="card activities">
    <div className="row">
      <h2>{showAll ? 'Recent activities' : 'Activity history'}</h2>
      {showAll ? <button className="text-button" onClick={showAll}>View all <ChevronRight size={16}/></button> :
        <select value={options.includes(filter) ? filter : 'All sports'} onChange={e => setFilter(e.target.value)} aria-label="Filter by sport">
          {options.map(sport => <option key={sport}>{sport}</option>)}
        </select>}
    </div>
    {!workouts.length && <p>No activities in this period.</p>}
    {workouts.map(workout => {
      const [Icon, color] = sportBadge(workout.sport)
      return <button className="workout" key={workout.garminId != null ? 'g' + workout.garminId : 's' + workout.stravaId} onClick={() => open(workout)}>
        <span className={'badge ' + color}><Icon size={20}/></span>
        <span className="workout-title"><strong>{workout.title || workout.sport}</strong><small>{dateText(workout.start)} · {timeText(workout.start)}</small></span>
        <span>{workout.meters ? distance(workout.meters) + ' km' : '—'}</span>
        <span>{clock(workout.seconds)}</span>
        <span className="workout-hr">{workout.hr ? Math.round(workout.hr) + ' bpm' : '—'}</span>
        <ChevronRight size={17}/>
      </button>
    })}
  </section>
}

function Insights({ report }) {
  const notes = insights(report)
  return <section className="card insights">
    <h2><Sparkles size={20}/>Insights</h2>
    {notes.length === 0 && <p>Insights will appear as you sync activities and recovery readings.</p>}
    {notes.map(([title, text]) => <div key={title}><strong>{title}</strong><p>{text}</p></div>)}
  </section>
}

function App() {
  const [data, setData] = useState(null)
  const [page, setPage] = useState('Overview')
  const [days, setDays] = useState(7)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [modal, setModal] = useState(null)
  const connect = () => setModal('accounts')
  const close = () => { setModal(null); setMessage('') }
  const openWorkout = workout => setModal(workout)
  const update = snapshot => setData(Object.keys(snapshot.sources).length ? snapshot : { ...demoData(), sources: {}, configured: snapshot.configured })
  useEffect(() => {
    const status = new URLSearchParams(location.search).get('strava')
    if (status) {
      history.replaceState(null, '', '/')
      connect()
      if (status !== 'connected') setMessage(status === 'denied' ? 'Allow Strava activity access to connect.' : 'Check your Strava credentials and try again.')
    }
    async function load() {
      try {
        const response = await fetch('/api/data')
        update(await response.json())
      } catch {
        setMessage('Could not reach Paceform. Check that the local server is running.')
      }
    }
    load()
    const interval = setInterval(load, 15000)
    return () => clearInterval(interval)
  }, [])
  async function refresh() {
    if (data.demo) return connect()
    setBusy(true)
    try {
      update(await post('sync'))
    } catch {
      setMessage('Sync failed. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }
  if (!data) return <main>{message || 'Loading…'}</main>
  const summary = report(data, days)
  const sources = Object.values(data.sources)
  const syncing = busy || sources.some(s => s.syncing)
  const error = sources.some(s => s.error || s.warnings?.length)
  const lastSync = Math.min(...sources.map(s => s.syncedAt).filter(Boolean))
  const recovery = <Recovery report={summary} garmin={data.demo || data.sources.garmin} connect={connect}
    detailed={page === 'Recovery'} open={key => key ? setModal(key) : setPage('Recovery')}/>
  return <>
    <header><div className="wrap top">
      <button className="brand" onClick={() => setPage('Overview')}><span className="mark"><i/><i/><i/></span>Paceform</button>
      <nav>{Object.entries(pages).map(([name, Icon]) =>
        <button key={name} aria-current={name === page ? 'page' : undefined} onClick={() => setPage(name)}>
          <Icon size={18}/>{name}
        </button>)}</nav>
      <div className="accounts">
        {data.demo && <span className="sample">Sample data</span>}
        <button className="primary" onClick={connect}><Link2 size={17}/>{data.demo ? 'Connect accounts' : 'Accounts'}</button>
      </div>
    </div></header>
    <main className="wrap">
      <div className="heading">
        <h1>{page === 'Overview' ? 'Training overview' : page}</h1>
        <span className="dates">{dateText(summary.dates[0])} – {dateText(summary.dates.at(-1), { month: 'short', day: 'numeric', year: 'numeric' })}</span>
        <div className="controls">
          <label className="period"><CalendarDays size={16}/>Last {days} days<ChevronDown size={16}/>
            <select aria-label="Date range" value={days} onChange={e => setDays(Number(e.target.value))}>
              {[7, 14, 28].map(value => <option key={value} value={value}>Last {value} days</option>)}
            </select>
          </label>
          <button className="sync" aria-label="Sync now" disabled={syncing} onClick={refresh}>
            <RefreshCw size={17} className={syncing ? 'spin' : ''}/>{syncing ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      </div>
      {!modal && message && <p role="alert">{message}</p>}
      {error && <button className="error" onClick={connect}>Some data couldn’t sync. Check accounts <ChevronRight size={16}/></button>}
      {page === 'Overview' && <>
        <Latest workout={data.activities[0]} open={openWorkout} connect={connect}/>
        <div className="grid">
          <TrainingVolume report={summary}/>
          {recovery}
          <Activities items={summary.recent} open={openWorkout} showAll={() => setPage('Activities')}/>
          <Insights report={summary}/>
        </div>
      </>}
      {page === 'Activities' && <Activities items={summary.recent} open={openWorkout}/>}
      {page === 'Recovery' && <div className="grid">{recovery}<Insights report={summary}/></div>}
      {!data.demo && Number.isFinite(lastSync) && <footer>Last sync · {dateText(lastSync)} at {timeText(lastSync)}</footer>}
    </main>
    {modal && <Modal close={close}>
      {modal === 'accounts' ? <Connections data={data} update={update} message={message}/> :
        typeof modal === 'string' ? <MetricDetails metric={summary.recovery.find(m => m.key === modal)}/> :
          <WorkoutDetails workout={modal} demo={data.demo}/>}
    </Modal>}
  </>
}

createRoot(document.getElementById('root')).render(<App/>)
