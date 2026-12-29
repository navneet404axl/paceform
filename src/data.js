export function dayKey(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

export function dayAgo(offset) {
  const date = new Date()
  date.setDate(date.getDate() - offset)
  return dayKey(date)
}

export function sport(type) {
  if (/^(soccer|football(?:_soccer)?)$/i.test(type)) return 'Soccer'
  if (/run|jog/i.test(type)) return 'Run'
  if (/cycl|bike|ride|biking/i.test(type)) return 'Ride'
  if (/walk/i.test(type)) return 'Walk'
  if (/hike|hiking/i.test(type)) return 'Hike'
  if (/swim/i.test(type)) return 'Swim'
  if (/strength|weight/i.test(type)) return 'Strength'
  return type || 'Workout'
}

function sameActivity(workout, other) {
  if (workout.sport !== other.sport) return false
  const startGap = Math.abs(other.start - workout.start)
  const distanceGap = Math.abs(other.meters - workout.meters)
  // Providers can report different moving times for the same recording.
  if (startGap === 0 && distanceGap < 1 && (workout.meters > 0 || workout.sport === 'Strength')) return true
  return startGap <= 90000 &&
    distanceGap <= Math.max(100, workout.meters * 0.05) &&
    Math.abs(other.seconds - workout.seconds) <= Math.max(60, workout.seconds * 0.15)
}

export function mergeActivities(garmin, strava) {
  // Normalize cached records as well as new imports.
  const normalize = workout => ({ ...workout, sport: sport(workout.sport) })
  const remaining = new Set(strava.map(normalize))
  const merged = garmin.map(normalize).map(workout => {
    const candidates = [...remaining].filter(other => sameActivity(workout, other))
    const match = candidates.find(other => other.start === workout.start) ?? candidates[0]
    if (!match) return workout
    remaining.delete(match)
    return { ...workout, stravaId: match.stravaId }
  })
  return [...merged, ...remaining].sort((a, b) => b.start - a.start)
}

export function demoData() {
  const activities = [
    [0, 'Morning Trail Run', 'Run', 8250, 2640, 148, 126],
    [1, 'Evening Ride', 'Ride', 15800, 2385, 133, 88],
    [2, 'Easy Run', 'Run', 5100, 1740, 139, 34],
    [3, 'Strength Training', 'Strength', 0, 2215, 115, null],
    [4, 'Tempo Run', 'Run', 6800, 2013, 162, 46],
    [6, 'Long Run', 'Run', 10400, 3600, 144, 82],
    [7, 'Recovery Run', 'Run', 4200, 1650, 128, 24],
    [9, 'City Ride', 'Ride', 18900, 3100, 138, 120],
    [10, 'Hill Repeats', 'Run', 5400, 1800, 155, 95],
    [12, 'Morning Run', 'Run', 5400, 1620, 144, 38],
    [13, 'Easy Run', 'Run', 4100, 1440, 135, 22]
  ]
  for (let offset = 14; offset < 56; offset += 2) {
    activities.push([offset, 'Morning Run', 'Run', 4200 + offset % 5 * 1100, 1750 + offset % 5 * 330, 141, 35])
  }
  return {
    demo: true,
    activities: activities.map(([offset, title, sport, meters, seconds, hr, elevation], index) => ({
      title, sport, meters, seconds, hr, elevation, start: Math.min(Date.now(), Date.parse(dayAgo(offset) + (index === 1 ? 'T17:40' : 'T06:30'))),
      garminId: index, stravaId: index === 3 ? undefined : index
    })),
    health: Array.from({ length: 28 }, (_, i) => ({
      date: dayAgo(i),
      sleep: ([462, 434, 498, 397, 439, 414, 472][i] ?? 392 + i * 43 % 104) * 60,
      resting: [52, 54, 51, 56, 53, 54, 55][i] ?? 51 + i * 3 % 7,
      hrv: [68, 63, 69, 58, 62, 60, 65][i] ?? 55 + i * 7 % 16
    }))
  }
}
