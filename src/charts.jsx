import React, { useEffect, useRef, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { clock, dateText, distance, durationText, miles, sum } from './metrics.js'

export function TrainingVolume({ report }) {
  const [metric, setMetric] = useState('meters')
  const isDistance = metric === 'meters'
  const { daily, training, previous, days } = report
  const total = sum(training, metric)
  const before = sum(previous, metric)
  const delta = before ? Math.round(100 * (total - before) / before) : null
  const Change = delta < 0 ? ArrowDownRight : ArrowUpRight
  const values = daily.map(day => isDistance ? miles(day.meters) : day.seconds / 60)
  const ceiling = Math.max(4, Math.ceil(Math.max(...values) / 4) * 4)
  return <section className="card volume">
    <div className="row">
      <h2>Training volume</h2>
      <div className="toggle">
        {['meters', 'seconds'].map(key => <button key={key} aria-pressed={metric === key}
          onClick={() => setMetric(key)}>{key === 'meters' ? 'Distance' : 'Time'}</button>)}
      </div>
    </div>
    <div className="total">
      <strong>{isDistance ? miles(total).toFixed(1) : durationText(total)}</strong>
      {isDistance && <span className="unit">mi</span>}
      {delta !== null && <>
        <span className={'delta ' + (delta < 0 ? 'down' : '')}>
          {delta !== 0 && <Change size={15}/>} {Math.abs(delta)}%
        </span>
        <small>vs previous {days} days</small>
      </>}
    </div>
    <div className="plot">
      <div className="gridlines" aria-hidden="true">
        {[4, 3, 2, 1, 0].map(n => <div key={n}><span>{n * ceiling / 4}</span></div>)}
      </div>
      <div className="bars">
        {daily.map((day, i) => <div className="column" tabIndex={0} key={day.date}
          aria-label={dateText(day.date) + ' · ' + (isDistance ? distance(day.meters) : clock(day.seconds))}>
          <div className="bar" style={{ height: values[i] / ceiling * 100 + '%' }}>
            <span className="tip">{dateText(day.date)} · {isDistance ? distance(day.meters) : clock(day.seconds)}</span>
          </div>
          {(days === 7 || i % (days / 7) === days / 7 - 1) &&
            <span className="tick">{days === 7 ? dateText(day.date, { weekday: 'short' }) : dateText(day.date, { day: 'numeric' })}</span>}
        </div>)}
      </div>
    </div>
  </section>
}

function Sparkline({ series }) {
  const canvas = useRef(null)
  useEffect(() => {
    const el = canvas.current
    const ctx = el.getContext('2d')
    const color = getComputedStyle(el).getPropertyValue('--accent').trim()
    const values = series.map(item => item.value).filter(v => v > 0)
    const low = Math.min(...values)
    const range = Math.max(...values) - low
    ctx.clearRect(0, 0, el.width, el.height)
    ctx.lineWidth = 4
    ctx.strokeStyle = color
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const fill = ctx.createLinearGradient(0, 0, 0, 80)
    fill.addColorStop(0, color)
    fill.addColorStop(1, color + '00')
    ctx.fillStyle = fill
    let start, end
    function draw() {
      if (start === undefined) return
      ctx.stroke()
      ctx.lineTo(end, 80)
      ctx.lineTo(start, 80)
      ctx.globalAlpha = 0.27
      ctx.fill()
      ctx.globalAlpha = 1
      start = undefined
    }
    series.forEach(({ value }, i) => {
      if (!(value > 0)) return draw()
      const x = 5 + 226 * i / (series.length - 1)
      const y = range ? 62 - (value - low) * 50 / range : 40
      if (start === undefined) {
        start = x
        ctx.beginPath()
        ctx.moveTo(x, y)
      }
      ctx.lineTo(x, y)
      end = x
    })
    draw()
  }, [series])
  return <canvas width="236" height="80" ref={canvas} aria-hidden="true"/>
}

export function Recovery({ report, open, connect, garmin, detailed }) {
  return <section className={'card recovery ' + (detailed ? 'detailed' : '')}>
    <div className="row">
      <h2>{detailed ? 'Recovery trends' : 'Recovery'}</h2>
      {!detailed && <button className="text-button" onClick={() => open()}>View details <ChevronRight size={16}/></button>}
    </div>
    {!garmin && <button className="connect-health" onClick={connect}>Connect Garmin to see recovery data</button>}
    {report.recovery.map(({ icon: Icon, title, key, unit, color, latest, format, average, count, series }) =>
      <button className={'measure ' + color} key={key} onClick={() => open(key)}>
        <span className="badge"><Icon size={21}/></span>
        <span className="reading">
          <span>{title}{latest && latest.date !== report.dates.at(-1) ? ' · ' + dateText(latest.date) : ''}</span>
          <strong>{latest ? format(latest.value) : '—'} <span>{unit}</span></strong>
        </span>
        {detailed && <span className="average">{report.days}-day average<strong>{count ? format(average) : '—'} {unit}</strong></span>}
        {count > 1 && <Sparkline series={series}/>}
        {detailed && <ChevronRight size={17}/>}
      </button>
    )}
  </section>
}

export function MetricDetails({ metric }) {
  const { title, unit, average, series, format, count, color } = metric
  return <div className={color}>
    <h2>{title}</h2>
    <p>{count} readings · Average {count ? format(average) : '—'} {unit}</p>
    <div className="history">
      {series.slice().reverse().map(({ date, value }) => <div className="row" key={date}>
        <span>{dateText(date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        <span className="track"><i style={{ width: value > 0 ? 100 * value / Math.max(...series.map(item => item.value || 0)) + '%' : 0 }}/></span>
        <strong>{value > 0 ? format(value) : '—'} {value > 0 && unit}</strong>
      </div>)}
    </div>
  </div>
}
