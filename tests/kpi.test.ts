import { describe, expect, it } from 'vitest'
import { calculate, classify, effective, metric, pct } from '../src/lib/kpi'
import { defaults, type Attendance, type Cells } from '../src/lib/model'
import { autoMap, parseDelimited, prepare } from '../src/lib/imports'
import { collectionTotals, makeReporter, reportModel, summaryRows } from '../src/lib/reporting'
import { issuesFor, reconcile } from '../src/lib/quality'
import { periodRange, weekNumber } from '../src/lib/dates'
import { reportLines, reportSheets } from '../src/lib/exports'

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

