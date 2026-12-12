import { dates, inRange, monday, monthEnd, monthLabel, monthStart, shift, shortDate, weekNumber, weekday, type Range } from './dates'
import { calculate, firstObservations, metrics, type KPIs, type RecordView } from './kpi'
import type { Closure, Donation, Settings } from './model'

export const earlier = (a: string, b: string) => a < b ? a : b
export const cumulativeRange = (s: Settings, cutoff: string): Range => ({ start: s.cumulativeStart, end: earlier(s.cumulativeEnd, cutoff) })
export function makeReporter(rows: RecordView[], settings: Settings, closures: Closure[]) {
  const first = firstObservations(rows, settings)
  const byDate = Map.groupBy(rows, row => row.date)
  const keys = [...byDate.keys()].sort()
  const closed = (date: string) => closures.find(c => c.date === date || (c.until && c.date <= date && date <= c.until && weekday(c.date) === weekday(date)))
  const state = (date: string, cutoff: string) => {
    const closure = closed(date)
    if (date > cutoff) return 'Future date'
    if (byDate.has(date)) return closure ? 'Imported · ' + closure.type : 'Imported'
    if (closure) return closure.type
    return settings.workingDays.includes(weekday(date)) ? 'Missing upload' : 'Non-working day'
  }
  function firstIndex(date: string) {
    let low = 0, high = keys.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      if (keys[mid] < date) low = mid + 1; else high = mid
    }
    return low
  }
  const run = (range: Range) => {
    const selected: RecordView[] = []
    for (let i = firstIndex(range.start); i < keys.length && keys[i] <= range.end; i++) {
      for (const row of byDate.get(keys[i])!) selected.push(row)
    }
    return calculate(selected, range, settings, first)
  }
  const hasData = (range: Range) => {
    if (range.start > range.end) return false
    const found = keys[firstIndex(range.start)]
    if (found && found <= range.end) return true
    return closures.some(c => {
      if (c.type !== 'No Activities' || c.date > range.end || (c.until || c.date) < range.start) return false
      const start = c.date > range.start ? c.date : range.start
      const first = shift(start, (weekday(c.date) - weekday(start) + 7) % 7)
      return first <= earlier(range.end, c.until || c.date) && closed(first)?.type === 'No Activities'
    })
  }
  const nullable = (range: Range) => hasData(range) ? run(range) : null
  const missing = (range: Range, cutoff: string) => [...dates(range)].filter(date => state(date, cutoff) === 'Missing upload')
  return { keys, byDate, run, nullable, closed, state, missing }
}
export type Reporter = ReturnType<typeof makeReporter>
export function collectionTotals(entries: Donation[], range: Range) {
  const included = entries.filter(row => inRange(row.date, range))
  const recorded = included.filter(row => row.status === 'Recorded')
  const donations = recorded.filter(row => row.category.toLowerCase() === 'cafe donation')
  return {
    donation: donations.length ? donations.reduce((sum, row) => sum + (row.cents ?? 0), 0) : null,
    combined: recorded.length ? recorded.reduce((sum, row) => sum + (row.cents ?? 0), 0) : null,
    untracked: new Set(included.filter(row => row.status === 'Did Not Keep Track' || row.status === 'Not Yet Recorded').map(row => row.date)).size,
  }
}
export type SummaryRow = { month: string; week: number | null; label: string; date?: string; status: string; kind: 'day' | 'week' | 'month' | 'cumulative'; kpi: KPIs | null }
export function summaryRows(reporter: Reporter, range: Range, cutoff: string, settings: Settings, weeks = true): SummaryRow[] {
  const rows: SummaryRow[] = []
  const groups = Map.groupBy([...dates(range)], date => monthStart(date))
  for (const [month, days] of groups) {
    const name = monthLabel(month)
    for (const [, weekDates] of Map.groupBy(days, monday)) {
      const week = weekNumber(weekDates[0])
      for (const date of weekDates) {
        const status = reporter.state(date, cutoff)
        if (status === 'Non-working day' || (!reporter.byDate.has(date) && !reporter.closed(date) && !settings.workingDays.includes(weekday(date)))) continue
        rows.push({ month: name, week, date, label: shortDate(date), status, kind: 'day', kpi: date <= cutoff ? reporter.nullable({ start: date, end: date }) : null })
      }
      if (weeks) rows.push({ month: name, week, label: 'Weekly subtotal', status: '', kind: 'week', kpi: reporter.nullable({ start: weekDates[0], end: earlier(weekDates.at(-1)!, cutoff) }) })
    }
    rows.push({ month: name, week: null, label: 'Monthly total', status: '', kind: 'month', kpi: reporter.nullable({ start: days[0], end: earlier(days.at(-1)!, cutoff) }) })
  }
  rows.push({ month: '', week: null, label: 'Cumulative total', status: '', kind: 'cumulative', kpi: reporter.nullable(cumulativeRange(settings, cutoff)) })
  return rows
}
export function reportModel(reporter: Reporter, date: string, month: string, cutoff: string, settings: Settings, donations: Donation[]) {
  const end = earlier(date, cutoff)
  const day = { start: date, end }
  const week = { start: monday(date), end }
  const monthRange = { start: monthStart(month), end: earlier(monthEnd(month), end) }
  const cumulative = cumulativeRange(settings, end)
  const periods = [day, week, monthRange, cumulative]
  const [daily, weekly, monthly, overall] = periods.map(reporter.nullable)
  const missing = reporter.missing(monthRange, end)
  const completeness = [
    ['Dates imported', reporter.keys.filter(d => inRange(d, monthRange)).length],
    ['Missing dates', missing.length],
    ['Known race coverage', monthly ? monthly.knownRace + ' / ' + monthly.unique : '—'],
    ['Reporting cutoff', end],
  ] as const
  return {
    day, week, monthRange, cumulative, daily, weekly, monthly, overall, completeness, missing,
    summary: summaryRows(reporter, { start: monthStart(month), end: monthEnd(month) }, end, settings),
    comparisons: metrics.map(([key, label]) => ({ key, label, values: [daily, weekly, monthly, overall] })),
    donations: periods.map(range => collectionTotals(donations, range)),
    collectionEntries: donations.filter(entry => inRange(entry.date, day)),
  }
}

