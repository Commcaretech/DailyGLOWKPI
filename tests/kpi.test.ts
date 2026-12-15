import { describe, expect, it } from 'vitest'
import { calculate, classify, effective, metric, metricCount, pct } from '../src/lib/kpi'
import { defaults, type Attendance, type Cells } from '../src/lib/model'
import { autoMap, parseDelimited, prepare } from '../src/lib/imports'
import { amountInCents, collectionTotals, makeReporter, reportModel, summaryRows } from '../src/lib/reporting'
import { issuesFor, reconcile } from '../src/lib/quality'
import { periodRange, weekNumber } from '../src/lib/dates'
import { reportLines, reportSheets, summarySheet } from '../src/lib/exports'

const first = '2026-12-07', second = '2026-12-08', end = '2026-12-31'
const all = { start: first, end }
const row = (date: string, index: number, values: Cells = {}): Attendance => ({
  id: 'synthetic-' + index, batchId: 'batch', date, row: index,
  values: { activityName: 'GLOW - Stretch & Flow', memberId: 'Member A', status: ' AttenDED ', isClient: 'Yes', gender: 'M', race: 'Chinese', aapCount: '1', ...values },
})
const source = [
  row(first, 1), row(first, 2, { activityName: 'GLOW - Songs', memberId: ' member   a ' }),
  row(first, 3, { memberId: 'Member B', memberName: 'Same Name', isClient: 'No', gender: 'Female', race: 'Malay', aapCount: '2' }),
  row(first, 4, { activityName: 'GLOW - SPPB Assessment', memberId: 'Member C' }),
  row(first, 5, { memberId: 'Absent', status: 'absent' }),
  row(second, 6, { isClient: 'No', race: 'Indian', aapCount: '3' }),
  row(second, 7, { memberId: 'Member D', memberName: 'Same Name', isClient: 'No', aapCount: '1', race: 'unknown', gender: '' }),
  row(second, 8, { activityName: 'GLOW_Tanita Body Measurement' }),
  row(second, 9, { activityName: 'GLOW_Courtyard Cafe' }),
  row(second, 10, { activityName: 'GLOW - SPPB Assessment', memberId: 'Member C' }),
]
const records = effective(source, defaults)
const reporter = makeReporter(records, defaults, [])
describe('CaritaHub columns and dates', () => {
  const grid = parseDelimited('Register Date,Activity Name,Name/Member ID,Status,Is Client,Gender,Name/AAP Participated count this year,Name/Race,Name/Age\n2026-11-02,GLOW - Songs,A,attended,Yes,M,1,Chinese,71')
  it('maps actual headers and omits unneeded age and health data', () => {
    expect(autoMap(grid[0])).toEqual({ registerDate: 0, activityName: 1, memberId: 2, status: 3, isClient: 4, gender: 5, aapCount: 6, race: 7 })
    expect(prepare(grid, 0, autoMap(grid[0]), first).rows[0].date).toBe(first)
    expect(prepare(grid, 0, autoMap(grid[0]), first).register).toEqual(['2026-11-02'])
  })
  it('requires a confirmed date and required mappings', () => {
    expect(prepare(grid, 0, autoMap(grid[0]), '').errors).toHaveLength(1)
    expect(prepare(grid, 0, {}, first).errors).toHaveLength(1)
  })
  it('handles missing optional columns and explicitly grouped activity dates', () => {
    const simple = parseDelimited('Activity Name,Member ID,Status,Date\nGLOW - Songs,A,Attended,8/12/2026')
    const preview = prepare(simple, 0, autoMap(simple[0]), '', true, 3)
    expect(preview.errors).toEqual([])
    expect(preview.dates).toEqual([second])
  })
  it('ignores explicitly excluded statuses and flags possible duplicates', () => {
    const simple = parseDelimited('Activity Name,Member ID,Status\nGLOW - Songs,A,Attended\nGLOW - Songs,A, attended \nGLOW - Songs,A,Absent')
    const preview = prepare(simple, 0, autoMap(simple[0]), first)
    expect(preview).toMatchObject({ total: 3, duplicate: 1, excluded: 1 })
  })
})
describe('KPI definitions', () => {
  it('counts distinct activities per date, includes repeated attendances and deduplicates period participants', () => {
    expect(reporter.run({ start: first, end: first })).toMatchObject({ programmes: 2, attendances: 3, unique: 2, sppb: 1 })
    expect(reporter.run({ start: first, end: '2026-12-13' })).toMatchObject({ programmes: 3, attendances: 5, unique: 3 })
    expect(reporter.run(all)).toMatchObject({ programmes: 3, attendances: 5, unique: 3, ib: 1, ob: 2, male: 1, knownRace: 2, minority: 2, inactive: 2, newIB: 1, newOB: 1, sppb: 1, tanita: 1, cafe: 1 })
    expect(reporter.run({ start: '2026-05-01', end })).toMatchObject({ unique: 3 })
  })
  it('uses latest valid demographics, any-Yes IB, and a unique denominator', () => {
    const kpi = reporter.run(all)
    const member = kpi.members.find(m => m.key === 'id:member a')!
    expect(member).toMatchObject({ ib: 'IB', race: 'Indian', highest: 3 })
    expect(member.statuses.size).toBe(2)
    expect(kpi.rates).toMatchObject({ male: 1 / 3, minority: 2 / 3, inactive: 2 / 3 })
    expect(reporter.run({ start: first, end: first }).members.find(m => m.key === 'id:member a')?.highest).toBe(1)
  })
  it('preserves unknowns and zero denominators', () => {
    const kpi = calculate(effective([row(first, 1, { aapCount: '', race: '', isClient: '', gender: '' })], defaults), all, defaults)
    expect(kpi.members[0].inactive).toBeNull()
    expect(kpi.rates).toEqual({ ib: null, ob: null, male: null, minority: null, inactive: null })
    expect(pct(0, 0)).toBeNull()
    expect(metric(kpi, 'minority', 'Both')).toBe('N/A')
  })
  it('resets AAP at a new year and counts first observations once a year', () => {
    const next = '2027-01-02'
    const more = effective([...source, row(next, 11, { aapCount: '1', isClient: 'No' })], defaults)
    const kpi = calculate(more, { start: first, end: next }, defaults)
    expect(kpi.members.find(m => m.key === 'id:member a')?.highest).toBe(1)
    expect(kpi.newOB).toBe(2)
    expect(calculate(more, { start: second, end: second }, defaults).newIB).toBe(0)
  })
  it('classifies assessments and cafe and allows period or daily counting', () => {
    expect(classify('glow_sppb-assessment', [])).toBe('SPPB Assessment')
    expect(classify('GLOW - Tanita Body Measurement', [])).toBe('Tanita Assessment')
    expect(classify('GLOW_Courtyard Cafe', [])).toBe('Courtyard Cafe')
    expect(classify('Outside activity', [])).toBe('Unclassified')
    expect(reporter.run(all).activityCount('SPPB Assessment', 'daily')).toBe(2)
  })
  it('uses an explicitly selected boundary field and verified aliases', () => {
    const s = { ...defaults, boundary: 'withinBoundary' as const }
    const views = effective([row(first, 1, { memberId: '', memberName: ' Member A ', isClient: 'Yes', withinBoundary: 'No' })], s, [], [{ id: 'alias', from: 'name:member a', to: 'id:member a', reason: 'Fictional lookup' }])
    expect(views[0]).toMatchObject({ key: 'id:member a', enrolled: 'OB' })
  })
})
describe('operational reporting', () => {
  it('substitutes manual New IB and New OB only in ranges containing the imported date', () => {
    const adjusted = makeReporter(records, defaults, [], new Map([
      [first, { newIB: 0, newOB: 1 }],
      [second, { newOB: 2 }],
      ['2026-12-09', { newIB: 99 }],
    ]))
    expect(reporter.run(all)).toMatchObject({ newIB: 1, newOB: 1 })
    expect(adjusted.run({ start: first, end: first })).toMatchObject({ newIB: 0, newOB: 1 })
    expect(adjusted.run({ start: second, end: second })).toMatchObject({ newIB: 0, newOB: 2 })
    expect(adjusted.run(all)).toMatchObject({ attendances: 5, unique: 3, newIB: 0, newOB: 3 })
    const report = reportModel(adjusted, second, '2026-12', second, defaults, [])
    expect(report.adjustedNewCounts).toBe(true)
    expect(report.monthly).toMatchObject({ newIB: 0, newOB: 3 })
  })
  it('reconciles daily, monthly, overall and exported totals at the selected month boundary', () => {
    const history = effective([
      row('2026-11-30', 11),
      row('2026-11-30', 12, { memberId: 'Member E', isClient: 'No' }),
      ...source,
      row('2027-01-04', 13, { memberId: 'Member Z' }),
    ], defaults)
    const timeline = makeReporter(history, defaults, [])
    const december = { start: '2026-12-01', end }
    const summary = summaryRows(timeline, december, '2027-01-04', defaults)
    const monthly = summary.find(item => item.kind === 'month')?.kpi
    expect(monthly).toMatchObject({ programmes: 3, attendances: 5, unique: 3, ib: 1, ob: 2, male: 1, minority: 2, inactive: 2, newIB: 0, newOB: 1, sppb: 1, tanita: 1, cafe: 1 })
    expect(monthly?.rates).toEqual({ ib: 1 / 3, ob: 2 / 3, male: 1 / 3, minority: 2 / 3, inactive: 2 / 3 })
    expect(summary.at(-1)?.kpi).toMatchObject({ programmes: 4, attendances: 7, unique: 4, newIB: 1, newOB: 2 })
    const sheet = summarySheet(summary, 'Both')
    const monthlyRow = sheet.rows.find(item => item[2] === 'Monthly total')!
    expect(monthlyRow[sheet.headers.indexOf('IB members (%)')]).toBe(1 / 3)
    expect(monthlyRow[sheet.headers.indexOf('Unique seniors')]).toBe(3)
  })
  it('preserves unknown demographics in counts and exports, including mappings to unknown', () => {
    const settings = { ...defaults, raceMap: { ...defaults.raceMap, unknown: 'Indian', unspecified: 'Unknown', withheld: ' Unknown ' } }
    const history = effective([
      row(first, 1, { race: 'unknown', aapCount: '', gender: '', isClient: '' }),
      row(first, 2, { memberId: 'Member B', race: 'withheld', aapCount: '', gender: '', isClient: '' }),
    ], settings)
    const r = makeReporter(history, settings, [])
    const kpi = r.run(all)
    expect(kpi.knownRace).toBe(0)
    for (const key of ['ib', 'ob', 'male', 'minority', 'inactive'] as const) expect(metricCount(kpi, key)).toBeNull()
    const sheet = summarySheet(summaryRows(r, all, second, settings), 'Both')
    const monthly = sheet.rows.find(item => item[2] === 'Monthly total')!
    expect(monthly[sheet.headers.indexOf('Minority members')]).toBeNull()
    expect(monthly[sheet.headers.indexOf('Inactive members (%)')]).toBeNull()
    const knownZero = makeReporter(effective([row(first, 1)], settings), settings, []).run(all)
    expect(metricCount(knownZero, 'minority')).toBe(0)
    expect(knownZero.rates.minority).toBe(0)
  })
  it('gives exact exceptions precedence and detects the next applicable recurring zero-activity day', () => {
    const r = makeReporter([], defaults, [
      { id: 'a', date: '2026-12-07', until: '2026-12-28', type: 'No Activities', description: '' },
      { id: 'b', date: '2026-12-14', type: 'Public Holiday', description: '' },
    ])
    expect(r.state('2026-12-14', end)).toBe('Public Holiday')
    expect(r.nullable({ start: '2026-12-14', end: '2026-12-14' })).toBeNull()
    expect(r.nullable({ start: '2026-12-14', end: '2026-12-21' })?.attendances).toBe(0)
  })
  it('distinguishes closure, no activity, missing, future and recorded weekends', () => {
    const saturday = '2026-12-12'
    const r = makeReporter(effective([...source, row(saturday, 12)], defaults), defaults, [
      { id: '1', date: '2026-12-09', type: 'Public Holiday', description: 'Fictional exception' },
      { id: '2', date: '2026-12-10', type: 'No Activities', description: '' },
    ])
    const days = summaryRows(r, all, saturday, defaults).filter(item => item.kind === 'day')
    expect(days.find(d => d.date === '2026-12-09')).toMatchObject({ status: 'Public Holiday', kpi: null })
    expect(days.find(d => d.date === '2026-12-10')?.kpi?.attendances).toBe(0)
    expect(days.find(d => d.date === '2026-12-11')).toMatchObject({ status: 'Missing upload', kpi: null })
    expect(days.find(d => d.date === saturday)?.status).toBe('Imported')
    expect(days.find(d => d.date === '2026-12-14')?.status).toBe('Future date')
    expect(weekNumber(first)).toBe(2)
    expect(periodRange('Today', saturday, first, all).start).toBe(saturday)
  })
  it('keeps recorded zero, missing and deposits separate', () => {
    const totals = collectionTotals([
      { id: '1', date: first, category: 'Cafe donation', cents: 0, status: 'Recorded', notes: '' },
      { id: '2', date: first, category: 'Outing deposit', cents: 1200, status: 'Recorded', notes: '' },
      { id: '3', date: second, category: 'Cafe donation', cents: null, status: 'Did Not Keep Track', notes: '' },
    ], all)
    expect(totals).toEqual({ donation: 0, combined: 1200, untracked: 1 })
    expect(collectionTotals([], all).donation).toBeNull()
  })
  it('reconciles the reference weekly collection amounts and parses cents exactly', () => {
    const pairs = [
      ['2026-12-01', '4'], ['2026-12-02', '2.60'], ['2026-12-03', '0.00'], ['2026-12-04', '3.00'],
      ['2026-12-07', '4'], ['2026-12-08', '3'], ['2026-12-09', '22'], ['2026-12-10', '16.90'],
      ['2026-12-11', '12'], ['2026-12-12', '6'], ['2026-12-12', '22'],
    ]
    const entries = pairs.map(([date, amount], id) => ({
      id: String(id), date, cents: amountInCents(amount), category: id === 10 ? 'Outing deposit' : 'Cafe donation', status: 'Recorded' as const, notes: '',
    }))
    expect(collectionTotals(entries, { start: '2026-12-01', end: '2026-12-06' })).toMatchObject({ donation: 960, combined: 960 })
    expect(collectionTotals(entries, { start: first, end: '2026-12-13' })).toMatchObject({ donation: 6390, combined: 8590 })
    expect(collectionTotals(entries, { start: '2026-12-01', end })).toMatchObject({ donation: 7350, combined: 9550 })
    expect(amountInCents(' 1.01 ')).toBe(101)
    expect(amountInCents('100.1')).toBe(10010)
    expect(amountInCents('1.005')).toBeNull()
    expect(amountInCents('90071992547409.92')).toBeNull()
  })
  it('applies historical cutoff and generates aggregate report data', () => {
    const report = reportModel(reporter, first, '2026-12', first, defaults, [])
    expect(report.overall?.unique).toBe(2)
    expect(report.monthly?.attendances).toBe(3)
    expect(reportSheets(report, defaults, '2026-12', 0)).toHaveLength(7)
    const text = reportLines('Daily report', report, defaults).join('\n')
    expect(text).toContain('Attendances: 3')
    expect(text).not.toContain('Member A')
  })
  it('shows conflicts and reconciles historical lists without changing totals', () => {
    expect(issuesFor(records, reporter, all, defaults, second).map(i => i.title)).toContain('IB/OB conflict')
    const result = reconcile({ id: 'test', file: 'fictional', ...all, rows: [{ key: 'id:member a', ib: 'No', gender: 'M', aap: '3' }, { key: 'id:not-in-attendance', ib: '', gender: '', aap: '' }] }, reporter, new Map())
    expect(result.map(r => r.result)).toEqual(['IB status differs', 'Missing from attendance', 'Missing from historical list', 'Missing from historical list'])
    expect(reporter.run(all).unique).toBe(3)
  })
})

