import { useMemo, useState } from 'react'
import { Clipboard, Download, FileCode2, FileSpreadsheet, ImageDown, Printer, Save } from 'lucide-react'
import { useApp } from '../context'
import { Button, ErrorText, Field, Panel, StatGrid, Table } from '../components/ui'
import { SummaryTable } from '../components/SummaryTable'
import { currency, monthLabel, rangeLabel, shortDate } from '../lib/dates'
import { metric } from '../lib/kpi'
import { earlier, reportModel } from '../lib/reporting'
import { issuesFor } from '../lib/quality'
import { copyText, download, png, reportLines, reportSheets, xlsx } from '../lib/exports'
import type { ReportNote } from '../lib/model'

export default function DailyReportPage() {
  const app = useApp()
  const { settings, reporter, today, data } = app
  const [date, setDate] = useState(app.date || app.latest || today)
  const [month, setMonth] = useState(date.slice(0, 7))
  const [cutoff, setCutoff] = useState(date)
  const [edits, setEdits] = useState<Record<string, ReportNote>>({})
  const [format, setFormat] = useState(settings.format)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const note = edits[date] || data.notes.find(n => n.id === date) || { id: date, preparedBy: settings.preparedBy, observations: '', hideCompleteness: false }
  const update = (patch: Partial<ReportNote>) => setEdits({ ...edits, [date]: { ...note, ...patch } })
  const effectiveCutoff = earlier(earlier(cutoff, today), date)
  const report = useMemo(() => reportModel(reporter, date, month, effectiveCutoff, settings, data.donations), [reporter, date, month, effectiveCutoff, settings, data.donations])
  const warnings = useMemo(() => {
    const reviewed = new Set(data.reviews.map(r => r.id))
    return issuesFor(app.records, reporter, report.monthRange, settings, effectiveCutoff).filter(issue => !reviewed.has(issue.id)).length
  }, [app.records, reporter, report.monthRange, settings, effectiveCutoff, data.reviews])
  const title = settings.programme + ' ' + settings.centre + ' Daily Report'
  const lines = reportLines(title, report, settings)
  async function action(task: () => Promise<unknown> | void, message?: string) {
    setError(''); setWorking(true)
    try { await task(); if (message) app.notify(message) }
    catch { setError('The action could not be completed in this browser.') }
    finally { setWorking(false) }
  }
  function html() {
    const node = document.querySelector('#daily-report')?.cloneNode(true) as HTMLElement | undefined
    if (!node) return
    node.querySelectorAll('button').forEach(button => button.remove())
    download('<!doctype html><html lang="en-SG"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GLOW Daily Operations Report</title><style>body{font:15px system-ui;color:#20342c;background:#f7faf4;margin:32px}header{border-bottom:3px solid #275240}h2{font-size:20px}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border-bottom:1px solid #cdd8ce;padding:7px;text-align:left}th,.row-month,.row-cumulative{background:#e1eddd}.table-scroll{overflow:auto}article.stat{display:inline-grid;margin:10px}.stat strong{font-size:23px}.panel{margin-bottom:24px}.preline{white-space:pre-wrap}</style>' + node.outerHTML + '</html>', 'glow-daily-' + date + '.html', 'text/html')
  }
  function print() {
    const style = document.createElement('style')
    style.textContent = '@page { size: A4 ' + format.toLowerCase() + '; margin: 12mm }'
    document.head.append(style)
    window.print()
    style.remove()
  }
  const prior = reporter.keys.findLast(key => key < date && settings.workingDays.includes(new Date(key + 'T00:00:00Z').getUTCDay()) && !reporter.closed(key))
  const previous = prior ? reporter.run({ start: prior, end: prior }) : null
  const delta = previous && report.daily ? report.daily.attendances - previous.attendances : null
  return <>
    <Panel title="Report options" className="no-print">
      <div className="form-grid">
        <Field label="Activity date"><input type="date" max={today} value={date} onChange={e => { if (e.target.value) { setDate(e.target.value); setMonth(e.target.value.slice(0, 7)); setCutoff(e.target.value) } }}/></Field>
        <Field label="Reporting month"><input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)}/></Field>
        <Field label="Reporting cutoff"><input type="date" max={date} value={cutoff} onChange={e => e.target.value && setCutoff(e.target.value)}/></Field>
        <Field label="Prepared by"><input value={note.preparedBy} onChange={e => update({ preparedBy: e.target.value })}/></Field>
        <Field label="Print layout"><select value={format} onChange={e => setFormat(e.target.value as typeof format)}><option>Landscape</option><option>Portrait</option></select></Field>
      </div>
      <Field label="Management notes"><textarea rows={3} value={note.observations} onChange={e => update({ observations: e.target.value })} placeholder="Add operational notes. Keep member details out of management reports."/></Field>
      <div className="actions wrap"><Button onClick={() => void action(() => app.db.notes.put(note), 'Report notes saved.')} disabled={working}><Save size={16}/> Save notes</Button><label className="check"><input type="checkbox" checked={note.hideCompleteness} onChange={e => update({ hideCompleteness: e.target.checked })}/> Hide detailed completeness</label></div>
    </Panel>
    <div className="export-bar no-print">
      <Button variant="primary" onClick={print}><Printer size={16}/> Print / Save as PDF</Button>
      <Button disabled={working} onClick={() => void action(() => xlsx(reportSheets(report, settings, month, warnings), 'glow-daily-' + date))}><FileSpreadsheet size={16}/> Export Excel</Button>
      <Button onClick={() => void action(() => png(lines, 'glow-daily-' + date))}><ImageDown size={16}/> Download PNG</Button>
      <Button disabled={working} onClick={() => void action(() => copyText(lines.join('\n')), 'Management update copied.')}><Clipboard size={16}/> Copy Report</Button>
      <Button onClick={html}><FileCode2 size={16}/> Download HTML</Button>
      <Button variant="quiet" onClick={() => void action(() => download(lines.join('\n'), 'glow-daily-' + date + '.txt', 'text/plain'))}><Download size={16}/> Text</Button>
    </div>
    <ErrorText>{error}</ErrorText>
    <div id="daily-report" className={'report-paper ' + (format === 'Portrait' ? 'portrait' : '')}>
      <header className="report-header"><span>{settings.organisation} @ {settings.centre}{app.demoMode ? ' · DEMO DATA' : ''}</span><h1>{settings.programme} daily operations report</h1>
        <p>{shortDate(date)} · {monthLabel(month)}{note.preparedBy ? ' · Prepared by ' + note.preparedBy : ''}</p>
      </header>
      <Panel title="Daily KPI snapshot">
        {!report.daily && <p className="notice">{reporter.state(date, effectiveCutoff)}. Daily values are unavailable.</p>}
        <StatGrid kpi={report.daily} limit={3}/>
        <Table headers={['Measure', 'Daily value']} rows={report.comparisons.slice(3).map(row => [row.label, metric(row.values[0], row.key, settings.display)])}/>
        <p className="muted">New IB and OB represent first observed annual participation.{report.adjustedNewCounts && ' This report includes manual adjustments.'}</p>
      </Panel>
      <Panel title="Programmes conducted" className="portrait-hide"><Table headers={['Programme', 'Attendances', 'Unique participants', 'IB', 'OB']} rows={(report.daily?.ranking ?? []).map(p => [p.name, p.count, p.members.size, p.ib.size, p.ob.size])}/></Panel>
      <Panel title="Participation comparison" className="portrait-hide">
        <Table headers={['KPI', 'Selected day', 'Week to date', 'Month to date', 'Cumulative']} rows={report.comparisons.map(row => [row.label, ...row.values.map(kpi => metric(kpi, row.key, settings.display))])}/>
        <p className="muted">Cumulative period {rangeLabel(report.cumulative)}.</p>
      </Panel>
      <Panel title="Monthly summary" className="portrait-hide"><SummaryTable rows={report.summary} display={settings.display} latest={app.latest}/></Panel>
      <Panel title="Assessments" className="portrait-hide"><Table headers={['Assessment', 'Day', 'Month to date', 'Cumulative']} rows={report.comparisons.filter(r => r.key === 'sppb' || r.key === 'tanita').map(row => [row.label, ...[0, 2, 3].map(i => metric(row.values[i], row.key, 'Count'))])}/><p className="muted">{settings.assessmentMethod === 'daily' ? 'Sum of daily unique participants' : 'Distinct participants in each period'}.</p></Panel>
      <Panel title="Courtyard Cafe and donations"><Table headers={['Measure', 'Day', 'Week to date', 'Month to date']} rows={[
        ['Cafe participants', ...[report.daily, report.weekly, report.monthly].map(k => metric(k, 'cafe', 'Count'))],
        ['Cafe donations', ...report.donations.slice(0, 3).map(d => currency(d.donation))],
        ['All collections', ...report.donations.slice(0, 3).map(d => currency(d.combined))],
        ['Untracked days', ...report.donations.slice(0, 3).map(d => d.untracked)],
      ]}/>{report.collectionEntries.length > 0 && <Table headers={['Collection category', 'Tracking status', 'Amount']} rows={report.collectionEntries.map(entry => [entry.category, entry.status, currency(entry.cents)])}/>}<p className="muted">{settings.cafeMethod === 'daily' ? 'Sum of daily unique cafe participants' : 'Distinct cafe participants in each period'}.</p></Panel>
      <Panel title="Daily observations">{note.observations ? <p className="preline">{note.observations}</p> : <p className="muted">No management notes entered.</p>}{delta !== null && delta !== 0 && <p>Attendance {delta > 0 ? 'increased' : 'decreased'} by {Math.abs(delta)} compared with {shortDate(prior!)}.</p>}</Panel>
      <Panel title="Data completeness">
        {!note.hideCompleteness && <Table headers={['Measure', 'Value']} rows={[...report.completeness.map(row => [...row]), ['Unresolved warnings', warnings], ['Missing uploads', report.missing.map(shortDate).join(', ') || 'None']]}/>}
        {(report.missing.length > 0 || !report.daily || !report.overall) && <p className="notice">Some reporting dates have no attendance data. Period totals reflect available records through {shortDate(effectiveCutoff)}.</p>}
      </Panel>
    </div>
  </>
}

