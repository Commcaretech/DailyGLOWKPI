import { inRange, type Range } from './dates'
import { activityKey, boundary, gender, aap, norm, type RecordView } from './kpi'
import type { Historical, Settings } from './model'
import type { Reporter } from './reporting'

export type Issue = { id: string; priority: 'High priority' | 'Review required' | 'Informational'; title: string; date: string; detail: string; recordId?: string }
export function issuesFor(rows: RecordView[], reporter: Reporter, range: Range, settings: Settings, cutoff: string) {
  const output: Issue[] = []
  const add = (title: string, id: string, date: string, detail: string, priority: Issue['priority'] = 'Review required', recordId?: string) =>
    output.push({ title, id: title + '|' + id, date, detail, priority, recordId })
  const selected = rows.filter(row => inRange(row.date, range))
  const nameIds = new Map<string, Set<string>>()
  const seen = new Set<string>()
  for (const date of reporter.missing(range, cutoff)) add('Missing upload', date, date, 'Scheduled working day with no saved import', 'High priority')
  for (const row of selected) {
    const field = (title: string, detail = row.values.activityName || 'Source row ' + row.row, priority: Issue['priority'] = 'Review required') => add(title, row.id, row.date, detail, priority, row.id)
    const key = JSON.stringify([row.date, activityKey(row.values.activityName), row.key, norm(row.values.status)])
    if (seen.has(key)) field('Possible duplicate attendance')
    seen.add(key)
    if (!row.attended) continue
    if (row.values.memberName && row.key) {
      const name = norm(row.values.memberName)
      if (!nameIds.has(name)) nameIds.set(name, new Set())
      nameIds.get(name)!.add(row.key)
    }
    if (!row.key) field('Missing member identifier', undefined, 'High priority')
    if (!row.values.activityName) field('Missing activity name', undefined, 'High priority')
    if (!row.sex) field('Missing or unknown gender')
    if (!row.enrolled) field('Missing or unknown reporting status', settings.boundary === 'isClient' ? 'Is Client' : 'Within Boundary')
    if (!row.ethnicity) field(row.values.race ? 'Unrecognised race' : 'Missing race information', undefined, 'Informational')
    if (row.count === null) field(row.values.aapCount ? 'Invalid AAP count' : 'Missing AAP count')
    if (row.category === 'Unclassified') field('Unclassified activity')
    if (reporter.closed(row.date)) field('Attendance on exception date', reporter.closed(row.date)!.type)
  }
  for (const [name, ids] of nameIds) if (ids.size > 1) add('Possible duplicate member name', name, '', name + ' · ' + [...ids].join(', '))
  const members = Map.groupBy(selected.filter(row => row.attended && row.key), row => row.key)
  for (const [key, history] of members) {
    const latest = history.at(-1)!.date
    const first = history[0].date
    const statuses = new Set(history.map(row => row.enrolled).filter(Boolean))
    if (statuses.size > 1) {
      const months = [...new Set(history.filter(row => row.enrolled).map(row => row.date.slice(0, 7)))]
      add('IB/OB conflict', key, latest, key + ' · ' + months.join(', ') + ' · ' + [...statuses].join(', ') + ' · First ' + first + ' · Latest ' + latest + ' · Reporting IB')
    }
    if (new Set(history.map(row => row.sex).filter(Boolean)).size > 1) add('Gender conflict', key, latest, key)
    if (new Set(history.map(row => row.ethnicity).filter(Boolean)).size > 1) add('Race conflict', key, latest, key)
    for (const [year, yearRows] of Map.groupBy(history, row => row.date.slice(0, 4))) {
      let max = -1
      const observed = new Set<string>()
      for (const [date, daily] of Map.groupBy(yearRows, row => row.date)) {
        if (daily.some(row => row.count !== null && row.count < max)) add('Decreasing AAP count', key + '|' + date, date, key)
        for (const row of daily) {
          if (row.count !== null) max = Math.max(max, row.count)
          if (row.count === 1) observed.add(date + '|' + row.enrolled)
        }
      }
      if (observed.size > 1) add('Multiple first-participation observations', key + '|' + year, latest, key + ' · ' + [...observed].join(', '))
    }
  }
  const rank = { 'High priority': 0, 'Review required': 1, Informational: 2 }
  return output.sort((a, b) => rank[a.priority] - rank[b.priority] || b.date.localeCompare(a.date))
}
export function reconcile(list: Historical, reporter: Reporter, aliases: Map<string, string>) {
  const members = new Map(reporter.run(list).members.map(m => [m.key, m]))
  const grouped = Map.groupBy(list.rows, row => aliases.get(row.key) || row.key)
  const results: { key: string; result: string }[] = []
  for (const [key, rows] of grouped) {
    const member = members.get(key)
    const changes: string[] = []
    if (rows.length > 1) changes.push('Duplicate historical entries')
    if (!member) changes.push('Missing from attendance')
    else {
      if (rows.some(row => row.ib && (boundary(row.ib) || row.ib.toUpperCase()) !== member.ib)) changes.push('IB status differs')
      if (rows.some(row => row.gender && gender(row.gender) !== member.gender)) changes.push('Gender differs')
      if (rows.some(row => row.aap && aap(row.aap) !== member.highest)) changes.push('AAP count differs')
    }
    results.push({ key, result: changes.join(' · ') || 'Present in both' })
  }
  for (const key of members.keys()) if (!grouped.has(key)) results.push({ key, result: 'Missing from historical list' })
  return results
}

