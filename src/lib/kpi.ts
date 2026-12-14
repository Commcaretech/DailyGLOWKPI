import { inRange, type Range } from './dates'
import type { Attendance, Cells, Category, Settings, Rule, Mapping, Correction } from './model'

export const norm = (value = '') => value.trim().replace(/\s+/g, ' ').toLowerCase()
export const activityKey = (value = '') => norm(value.normalize('NFKC').replace(/[_\p{Pd}]+/gu, ' '))
export const memberKey = (v: Cells) => norm(v.memberId) ? 'id:' + norm(v.memberId) : norm(v.memberName) ? 'name:' + norm(v.memberName) : ''
export const aap = (value = '') => /^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value)) ? Number(value) : null
export const boundary = (value = '') => norm(value) === 'yes' ? 'IB' : norm(value) === 'no' ? 'OB' : ''
const genderValues = new Map([['m', 'Male'], ['male', 'Male'], ['f', 'Female'], ['female', 'Female'], ['non-binary', 'Non-binary'], ['other', 'Other']])
export const gender = (value = '') => genderValues.get(norm(value)) || ''
const unknownRaces = new Set(['', 'unknown', 'n/a', 'na', 'unspecified', 'not stated'])
export const race = (value: string | undefined, settings: Settings) => {
  const key = norm(value)
  const mapped = !unknownRaces.has(key) && Object.hasOwn(settings.raceMap, key) ? settings.raceMap[key].trim() : ''
  return unknownRaces.has(norm(mapped)) ? '' : mapped
}
export function classify(name: string, rules: Rule[]): Category {
  const key = activityKey(name)
  const match = rules.find(rule => rule.enabled && (rule.match === 'exact' ? key === activityKey(rule.pattern) : key.includes(activityKey(rule.pattern))))
  if (match) return match.category
  if (/\bsppb\b/.test(key)) return 'SPPB Assessment'
  if (/\btanita\b/.test(key)) return 'Tanita Assessment'
  if (/\bcourtyard caf[eé]\b/.test(key)) return 'Courtyard Cafe'
  if (/\bassessment\b/.test(key)) return 'Other Assessment'
  return /^glow\s+\S/.test(key) ? 'Regular Programme' : 'Unclassified'
}
export type RecordView = Attendance & { key: string; category: Category; enrolled: string; sex: string; ethnicity: string; count: number | null; attended: boolean }
export function effective(records: Attendance[], settings: Settings, rules: Rule[] = [], mappings: Mapping[] = [], corrections: Correction[] = []): RecordView[] {
  const aliases = new Map(mappings.map(m => [m.from, m.to]))
  const patches = new Map<string, Cells>()
  for (const c of [...corrections].sort((a, b) => a.at.localeCompare(b.at))) {
    const values = patches.get(c.recordId) ?? {}
    values[c.field] = c.value
    patches.set(c.recordId, values)
  }
  const categoryCache = new Map<string, Category>()
  return records.map(record => {
    const patch = patches.get(record.id)
    const values = patch ? { ...record.values, ...patch } : record.values
    const raw = memberKey(values)
    const name = values.activityName || ''
    const category = categoryCache.get(name) ?? classify(name, rules)
    categoryCache.set(name, category)
    return { ...record, values, key: aliases.get(raw) || raw, category, enrolled: boundary(values[settings.boundary]), sex: gender(values.gender), ethnicity: race(values.race, settings), count: aap(values.aapCount), attended: norm(values.status) === 'attended' }
  }).sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row || a.id.localeCompare(b.id))
}
export type Member = {
  key: string; id: string; name: string; statuses: Set<string>; genders: Set<string>; races: Set<string>;
  ib: string; gender: string; race: string; first: string; last: string; highest: number | null;
  year: string; attendances: number; programmes: Set<string>; months: Set<string>; inactive: boolean | null
}
export const pct = (n: number, denominator: number, known = denominator) => denominator && known ? n / denominator : null
export const percent = (value: number | null) => value === null ? 'N/A' : new Intl.NumberFormat('en-SG', { style: 'percent', maximumFractionDigits: 1 }).format(value)
export function firstObservations(rows: RecordView[], settings: Settings) {
  const first = new Map<string, RecordView>()
  for (const row of rows) {
    if (!row.attended || !row.key || row.count !== 1 || !row.enrolled || !settings.included.includes(row.category)) continue
    const key = row.date.slice(0, 4) + '|' + row.key
    if (!first.has(key)) first.set(key, row)
  }
  return first
}
export function calculate(rows: RecordView[], range: Range, settings: Settings, first = firstObservations(rows, settings)) {
  const members = new Map<string, Member>()
  const programmes = new Set<string>()
  const ranking = new Map<string, { name: string; count: number; members: Set<string>; ib: Set<string>; ob: Set<string> }>()
  const activities = new Map<Category, { members: Set<string>; daily: Set<string>; entries: number }>()
  let attendances = 0
  let newIB = 0
  let newOB = 0
  for (const row of rows) {
    if (!inRange(row.date, range) || !row.attended) continue
    if (!activities.has(row.category)) activities.set(row.category, { members: new Set(), daily: new Set(), entries: 0 })
    const activity = activities.get(row.category)!
    activity.entries++
    if (row.key) {
      activity.members.add(row.key)
      activity.daily.add(row.date + '|' + row.key)
    }
    if (!settings.included.includes(row.category)) continue
    const name = row.values.activityName || ''
    const key = activityKey(name)
    if (key) programmes.add(row.date + '|' + key)
    attendances++
    if (!ranking.has(key)) ranking.set(key, { name, count: 0, members: new Set(), ib: new Set(), ob: new Set() })
    const programme = ranking.get(key)!
    programme.count++
    if (!row.key) continue
    programme.members.add(row.key)
    if (row.enrolled === 'IB') { programme.ib.add(row.key); programme.ob.delete(row.key) }
    if (row.enrolled === 'OB' && !programme.ib.has(row.key)) programme.ob.add(row.key)
    if (first.get(row.date.slice(0, 4) + '|' + row.key)?.id === row.id) {
      if (row.enrolled === 'IB') newIB++
      if (row.enrolled === 'OB') newOB++
    }
    if (!members.has(row.key)) members.set(row.key, {
      key: row.key, id: '', name: '', ib: '', gender: '', race: '', first: row.date, last: row.date, highest: null, year: '',
      statuses: new Set(), genders: new Set(), races: new Set(), attendances: 0, programmes: new Set(), months: new Set(), inactive: null,
    })
    const m = members.get(row.key)!
    m.id = row.key.startsWith('id:') ? row.key.slice(3) : row.values.memberId || m.id
    m.name = row.values.memberName || m.name
    m.last = row.date
    m.attendances++
    if (key) m.programmes.add(key)
    m.months.add(row.date.slice(0, 7))
    if (row.enrolled) m.statuses.add(row.enrolled)
    if (row.sex) { m.genders.add(row.sex); m.gender = row.sex }
    if (row.ethnicity) { m.races.add(row.ethnicity); m.race = row.ethnicity }
    const year = row.date.slice(0, 4)
    if (year !== m.year) { m.year = year; m.highest = null }
    if (row.count !== null) m.highest = Math.max(m.highest ?? 0, row.count)
  }
  let ib = 0, ob = 0, male = 0, minority = 0, inactive = 0, knownRace = 0, knownGender = 0, knownAap = 0
  const genders: Record<string, number> = Object.create(null)
  const races: Record<string, number> = Object.create(null)
  for (const m of members.values()) {
    m.ib = m.statuses.has('IB') ? 'IB' : m.statuses.has('OB') ? 'OB' : ''
    if (m.ib === 'IB') ib++
    if (m.ib === 'OB') ob++
    if (m.gender) knownGender++
    if (m.gender === 'Male') male++
    if (m.race) { knownRace++; if (norm(m.race) !== 'chinese') minority++ }
    if (m.highest !== null) { knownAap++; m.inactive = m.highest <= settings.threshold; if (m.inactive) inactive++ }
    genders[m.gender || 'Unknown'] = (genders[m.gender || 'Unknown'] || 0) + 1
    races[m.race || 'Unknown'] = (races[m.race || 'Unknown'] || 0) + 1
  }
  const unique = members.size
  const activityCount = (category: Category, method: 'distinct' | 'daily') => {
    const current = activities.get(category)
    return current ? (method === 'daily' ? current.daily.size : current.members.size) : 0
  }
  return {
    programmes: programmes.size, attendances, unique, ib, ob, male, minority, inactive, newIB, newOB,
    sppb: activityCount('SPPB Assessment', settings.assessmentMethod), tanita: activityCount('Tanita Assessment', settings.assessmentMethod),
    cafe: activityCount('Courtyard Cafe', settings.cafeMethod), activityCount, activities, members: [...members.values()],
    knownRace, knownGender, knownAap, genders, races, ranking: [...ranking.values()].sort((a, b) => b.count - a.count),
    rates: { ib: pct(ib, unique, ib + ob), ob: pct(ob, unique, ib + ob), male: pct(male, unique, knownGender), minority: pct(minority, unique, knownRace), inactive: pct(inactive, unique, knownAap) },
  }
}
export type KPIs = ReturnType<typeof calculate>
export const metrics = [
  ['programmes', 'Programmes'], ['attendances', 'Attendances'], ['unique', 'Unique seniors'], ['ib', 'IB members'], ['ob', 'OB members'],
  ['male', 'Male members'], ['minority', 'Minority members'], ['inactive', 'Inactive members'], ['newIB', 'New IB'], ['newOB', 'New OB'],
  ['sppb', 'SPPB'], ['tanita', 'Tanita'], ['cafe', 'Courtyard Cafe'],
] as const
export type Metric = typeof metrics[number][0]
export const rateMetrics = ['ib', 'ob', 'male', 'minority', 'inactive'] as const
export function hasRate(key: Metric): key is typeof rateMetrics[number] {
  return rateMetrics.some(rate => rate === key)
}
export function metricCount(kpi: KPIs | null, key: Metric): number | null {
  if (!kpi || (kpi.unique > 0 && hasRate(key) && kpi.rates[key] === null)) return null
  return kpi[key]
}
export function metric(kpi: KPIs | null, key: Metric, display: Settings['display']): string {
  if (!kpi) return '—'
  if (hasRate(key)) {
    const rate = kpi.rates[key]
    if (display === 'Percentage') return percent(rate)
    if (metricCount(kpi, key) === null) return 'N/A'
    if (display === 'Both') return kpi[key] + ' (' + percent(rate) + ')'
  }
  return String(kpi[key])
}

