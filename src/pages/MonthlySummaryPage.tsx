import { useMemo, useState } from 'react'
import { useApp } from '../context'
import { Button, Empty, ErrorText, Field, Modal, Paging, Panel, Table } from '../components/ui'
import { SummaryTable } from '../components/SummaryTable'
import { monthEnd, monthStart, rangeLabel, shortDate, type Range } from '../lib/dates'
import { metrics, metric } from '../lib/kpi'
import { copyText, plainCell, summarySheet, xlsx } from '../lib/exports'
import { cumulativeRange, earlier, summaryRows } from '../lib/reporting'
import { closureTypes, type Closure } from '../lib/model'

export default function MonthlySummaryPage() {
  const app = useApp()
  const { today, latest, settings, reporter } = app
  const [month, setMonth] = useState((app.date || latest || today).slice(0, 7))
  const [custom, setCustom] = useState(false)
  const [customRange, setRange] = useState<Range>(app.range)
  const [weeks, setWeeks] = useState(true)
  const [percentages, setPercentages] = useState(true)
  const [optional, setOptional] = useState(true)
  const [full, setFull] = useState(false)
  const [detail, setDetail] = useState('')
  const [page, setPage] = useState(1)
  const [markDate, setMarkDate] = useState(app.date || latest || today)
  const [type, setType] = useState<Closure['type']>('No Activities')
  const [error, setError] = useState('')
  const range = useMemo(() => custom ? customRange : { start: monthStart(month), end: monthEnd(month) }, [custom, customRange, month])
  const rows = useMemo(() => summaryRows(reporter, range, today, settings, weeks), [reporter, range, today, settings, weeks])
  const display = percentages ? settings.display : 'Count'
  const columns = metrics.slice(0, optional ? undefined : 10).map(([key]) => key)
  const history = reporter.byDate.get(detail) ?? []
  const run = async (action: () => unknown) => { setError(''); try { await action() } catch { setError('Unable to complete this action.') } }
  return <>
    <Panel title="Summary options" className="no-print">
      <div className="form-grid">
        <Field label="Reporting month"><input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} disabled={custom}/></Field>
        <Field label="Reporting year"><input type="number" min={1900} max={9999} value={month.slice(0, 4)} disabled={custom} onChange={e => e.target.value.length === 4 && setMonth(e.target.value + month.slice(4))}/></Field>
        {custom && <><Field label="From"><input type="date" value={customRange.start} onChange={e => e.target.value && setRange({ ...customRange, start: e.target.value })}/></Field><Field label="To"><input type="date" min={customRange.start} value={customRange.end} onChange={e => e.target.value && setRange({ ...customRange, end: e.target.value })}/></Field></>}
      </div>
      <div className="actions wrap">
        {[[custom, setCustom, 'Custom range'], [weeks, setWeeks, 'Weekly subtotals'], [percentages, setPercentages, 'Percentages'], [optional, setOptional, 'Assessment and cafe columns']].map(([checked, setter, label]) => <label key={String(label)} className="check"><input type="checkbox" checked={Boolean(checked)} onChange={e => (setter as (v: boolean) => void)(e.target.checked)}/>{String(label)}</label>)}
      </div>
      <div className="actions wrap"><Button variant="primary" onClick={() => void run(() => xlsx([summarySheet(rows, display, columns)], 'glow-summary-' + month))}>Export Excel</Button><Button onClick={() => {
        const style = document.createElement('style')
        style.textContent = '@page { size: A4 landscape; margin: 10mm }'; document.head.append(style); window.print(); style.remove()
      }}>Print / Save as PDF</Button><Button onClick={() => void run(async () => {
        await copyText([['Month', 'Week', 'Date', 'Status', ...metrics.filter(([k]) => columns.includes(k)).map(([, label]) => label)], ...rows.map(row => [row.month, row.week ?? '', row.label, row.status, ...columns.map(k => metric(row.kpi, k, display))])].map(row => row.map(v => plainCell(String(v))).join('\t')).join('\n'))
        app.notify('Monthly table copied.')
      })}>Copy table</Button><Button onClick={() => setFull(!full)}>Full screen</Button></div>
      <ErrorText>{error}</ErrorText>
    </Panel>
    <Panel title={rangeLabel(range)} className={full ? 'full-table print-target' : 'print-target'} aside={full && <Button className="no-print" onClick={() => setFull(false)}>Exit full screen</Button>}>
      <p className="muted">Cumulative period {rangeLabel(cumulativeRange(settings, earlier(range.end, today)))}. Assessments use {settings.assessmentMethod === 'daily' ? 'daily unique totals' : 'distinct participants'} and cafe uses {settings.cafeMethod === 'daily' ? 'daily unique totals' : 'distinct participants'}.</p>
      {range.end < range.start ? <Empty>Choose an end date on or after the start.</Empty> : <SummaryTable rows={rows} display={display} latest={latest} columns={columns} select={date => { setDetail(date); setPage(1) }}/>}
    </Panel>
    <Panel title="Mark a reporting date" className="no-print">
      <div className="actions wrap"><Field label="Exception date"><input type="date" value={markDate} onChange={e => setMarkDate(e.target.value)}/></Field><Field label="Date status"><select value={type} onChange={e => setType(e.target.value as Closure['type'])}>{closureTypes.map(t => <option key={t}>{t}</option>)}</select></Field><Button disabled={!markDate} onClick={() => void run(async () => { await app.db.closures.put({ id: markDate, date: markDate, type, description: '' }); app.notify('Reporting date updated.') })}>Save date status</Button></div>
    </Panel>
    {detail && <Modal title={'Attendance on ' + shortDate(detail)} close={() => setDetail('')}>
      <Table headers={['Member', 'Activity', 'Category', 'Status']} rows={history.slice((page - 1) * 30, page * 30).map(row => [row.values.memberId || row.values.memberName, row.values.activityName, row.category, row.values.status])}/>
      <Paging page={page} setPage={setPage} count={history.length}/><Button variant="primary" onClick={() => app.go('daily', detail)}>Open daily report</Button>
    </Modal>}
  </>
}

