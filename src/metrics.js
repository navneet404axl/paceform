import { dayAgo, dayKey } from './data.js'
import { Moon, HeartPulse, Activity, Bike, Footprints, Dumbbell, Waves, Mountain, Timer } from 'lucide-react'

export const sports = {
  Run: [Footprints, 'orange'], Ride: [Bike, 'blue'], Swim: [Waves, 'blue'],
  Strength: [Dumbbell, 'purple'], Hike: [Mountain, 'green'], Walk: [Footprints, 'green']
}
export const sportBadge = sport => sports[sport] ?? [Timer, 'green']
export const dateText = (date, options = { month: 'short', day: 'numeric' }) =>
  new Date(typeof date === 'string' ? date + 'T12:00' : date).toLocaleDateString('en-US', options)
export const timeText = date => new Date(date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const clock = seconds => {
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const remainder = String(total % 60).padStart(2, '0')
  return (hours ? hours + ':' + String(minutes).padStart(2, '0') : minutes) + ':' + remainder
}
export function durationText(seconds) {
  const minutes = Math.round(seconds / 60)
  return (minutes >= 60 ? Math.floor(minutes / 60) + 'h ' : '') + minutes % 60 + 'm'
}
export const miles = meters => meters / 1609.344
export const distance = meters => miles(meters).toFixed(2) + ' mi'
export function speed(workout) {
  const { sport, meters, seconds } = workout
  if (!meters || !seconds) return ['Speed', '—', '']
  if (sport === 'Ride') return ['Avg speed', (miles(meters) * 3600 / seconds).toFixed(1), 'mph']
  if (sport === 'Swim') return ['Avg pace', clock(seconds * 100 / meters), '/100m']
  return ['Avg pace', clock(seconds / miles(meters)), '/mi']
}
export function stats(workout) {
  return [
    ['Distance', workout.meters ? miles(workout.meters).toFixed(2) : '—', 'mi'],
    ['Duration', clock(workout.seconds), ''],
    speed(workout),
    ['Avg heart rate', workout.hr ? Math.round(workout.hr) : '—', 'bpm']
  ]
}
export const measures = [
  { key: 'sleep', title: 'Sleep', icon: Moon, color: 'purple', unit: '', format: durationText },
  { key: 'resting', title: 'Resting heart rate', icon: HeartPulse, color: 'pink', unit: 'bpm', format: Math.round },
  { key: 'hrv', title: 'Overnight HRV', icon: Activity, color: 'green', unit: 'ms', format: Math.round }
]
export const sum = (items, key) => items.reduce((value, item) => value + (item[key] || 0), 0)
export function report(data, days) {
  const dates = Array.from({ length: days }, (_, i) => dayAgo(days - i - 1))
  const recent = data.activities.filter(a => dayKey(new Date(a.start)) >= dates[0] && a.start <= Date.now())
  const training = data.sources?.garmin ? recent.filter(a => a.garminId != null) : recent
  const previous = data.activities.filter(a => {
    if (data.sources?.garmin && a.garminId == null) return false
    const date = dayKey(new Date(a.start))
    return date < dates[0] && date >= dayAgo(2 * days - 1)
  })
  const daily = dates.map(date => {
    const workouts = training.filter(a => dayKey(new Date(a.start)) === date)
    return { date, meters: sum(workouts, 'meters'), seconds: sum(workouts, 'seconds') }
  })
  const recovery = measures.map(measure => {
    const series = dates.map(date => ({
      date, value: data.health.find(row => row.date === date)?.[measure.key]
    }))
    const readings = series.filter(row => row.value > 0)
    const latest = readings.at(-1)
    const average = sum(readings, 'value') / readings.length
    return { ...measure, series, latest, average, count: readings.length }
  })
  return { days, dates, recent, training, previous, daily, recovery }
}

export function insights({ training, previous, days, recovery }) {
  const notes = []
  const runs = training.filter(a => a.sport === 'Run' && a.meters && a.seconds)
  const priorRuns = previous.filter(a => a.sport === 'Run' && a.meters && a.seconds)
  if (runs.length && priorRuns.length) {
    const pace = list => Math.round(sum(list, 'seconds') / miles(sum(list, 'meters')))
    const difference = pace(runs) - pace(priorRuns)
    const change = difference ? Math.abs(difference) + ' sec/mi ' + (difference < 0 ? 'faster' : 'slower') : 'the same'
    notes.push(['Running pace', 'You averaged ' + clock(pace(runs)) + '/mi across ' + runs.length +
      (runs.length === 1 ? ' run, ' : ' runs, ') + change + ' compared with the previous ' + days + ' days.'])
  } else if (training.length) {
    const longest = training.reduce((a, b) => a.seconds > b.seconds ? a : b)
    notes.push(['Longest session', longest.title + ' lasted ' + clock(longest.seconds) + ' on ' + dateText(longest.start) + '.'])
  }
  for (const { title, latest, average, count, format, unit } of recovery) {
    if (count < 2) continue
    const diff = latest.value - average
    const comparison = Math.abs(diff) < (unit ? 0.5 : 30) ? 'in line with' :
      format(Math.abs(diff)) + (unit ? ' ' + unit : '') + (diff > 0 ? ' above' : ' below')
    notes.push([title, dateText(latest.date) + ' was ' + comparison + ' your ' + days + '-day average of ' +
      format(average) + (unit ? ' ' + unit : '') + '.'])
  }
  return notes
}
