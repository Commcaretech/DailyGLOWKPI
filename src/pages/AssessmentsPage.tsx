import { useMemo } from 'react'
import { useApp } from '../context'
import { Button, Empty, Panel, Table } from '../components/ui'
import { monday, monthStart, monthEnd, rangeLabel, shortDate, type Range } from '../lib/dates'
import { cumulativeRange, earlier } from '../lib/reporting'
import type { Category } from '../lib/model'

export default function AssessmentsPage() {
  const { reporter, settings, today, latest, date, range, go } = useApp()
  const anchor = date || latest || today
  const reportRanges = useMemo((): [string, Range][] => [
    ['Day', { start: anchor, end: anchor }], ['Week', { start: monday(anchor), end: anchor }], ['Month', { start: monthStart(anchor), end: earlier(monthEnd(anchor), anchor) }],
    ['Cumulative', cumulativeRange(settings, anchor)], ['Selected period', range],
  ], [anchor, settings, range])
  const totals = useMemo(() => reportRanges.map(([label, period]) => ({ label, period, kpi: reporter.nullable(period) })), [reportRanges, reporter])
  const trends = useMemo(() => reporter.keys.filter(day => day >= range.start && day <= range.end).map(day => ({ day, kpi: reporter.run({ start: day, end: day }) })), [reporter, range])
  return <><div className="actions"><Button variant="primary" onClick={() => go('import')}>Import assessment attendance</Button></div>
    {(['SPPB Assessment', 'Tanita Assessment'] satisfies Category[]).map(category => <Panel key={category} title={category}>
      <p className="muted">Official summary uses {settings.assessmentMethod === 'daily' ? 'the sum of daily unique participants' : 'distinct participants across each period'}.</p>
      <Table headers={['Period', 'Dates', 'Distinct members', 'Daily unique sum', 'Attendance entries']} rows={totals.map(({ label, period, kpi }) => [label, rangeLabel(period), kpi?.activityCount(category, 'distinct'), kpi?.activityCount(category, 'daily'), kpi ? kpi.activities.get(category)?.entries ?? 0 : null])}/>
      {!trends.length ? <Empty>No assessment attendance available for the selected reporting period.</Empty> : <details className="inset"><summary>Daily and monthly assessment participation</summary>
        <Table headers={['Date', 'Distinct assessed members', 'Entries']} rows={trends.filter(t => t.kpi.activities.has(category)).map(({ day, kpi }) => [shortDate(day), kpi.activityCount(category, 'distinct'), kpi.activities.get(category)?.entries])}/>
        <Table headers={['Month', 'Distinct assessed members', 'Entries']} rows={[...Map.groupBy(trends, t => monthStart(t.day))].map(([month, list]) => {
          const kpi = reporter.run({ start: list[0].day, end: list.at(-1)!.day })
          return [month.slice(0, 7), kpi.activityCount(category, 'distinct'), kpi.activities.get(category)?.entries ?? 0]
        })}/>
      </details>}
    </Panel>)}
  </>
}

