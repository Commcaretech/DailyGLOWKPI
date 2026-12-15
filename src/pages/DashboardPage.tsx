import { useMemo, useState } from 'react'
import { ArrowRight, CalendarDays, ChartNoAxesCombined, CircleCheck, Database, FileUp, MonitorUp, NotebookText, ShieldCheck, UsersRound } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { useApp } from '../context'
import { Button, Empty, Panel, StatGrid, Table } from '../components/ui'
import { currency, inRange, monthStart, rangeLabel, shift, shortDate } from '../lib/dates'
import { metric, percent, pct } from '../lib/kpi'
import { collectionTotals } from '../lib/reporting'
import { issuesFor } from '../lib/quality'

function Trend({ rows, inactive = false }: { rows: { date: string; attendance?: number; unique?: number; count?: number; share?: number | null }[]; inactive?: boolean }) {
  if (!rows.length) return <Empty>Trends appear after attendance is imported.</Empty>
  return <div className="chart-area" role="img" aria-label={inactive ? 'Inactive participant trend' : 'Attendance and unique senior trend'}>
    <ResponsiveContainer width="100%" height={250}><LineChart data={rows} margin={{ top: 14, right: 20, bottom: 2, left: 0 }}>
      <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/><XAxis dataKey="date" tick={{ fill: 'var(--muted)', fontSize: 12 }} minTickGap={26}/>
      <YAxis yAxisId="count" allowDecimals={false} width={40} tick={{ fill: 'var(--muted)', fontSize: 12 }}/>
      {inactive && <YAxis yAxisId="rate" orientation="right" width={45} domain={[0, 100]} tickFormatter={v => v + '%'} tick={{ fill: 'var(--muted)', fontSize: 12 }}/>}
      <Tooltip contentStyle={{ background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' }} formatter={(value, name) => name === 'Share' ? value + '%' : value}/><Legend/>
      {inactive ? <><Line yAxisId="count" dataKey="count" name="Inactive seniors" stroke="#307660" strokeWidth={2.5}/><Line yAxisId="rate" dataKey="share" name="Share" stroke="#bf9750" strokeWidth={2.5}/></> :
        <><Line yAxisId="count" dataKey="attendance" name="Attendances" stroke="#307660" strokeWidth={2.5}/><Line yAxisId="count" dataKey="unique" name="Unique seniors" stroke="#bf9750" strokeWidth={2.5}/></>}
    </LineChart></ResponsiveContainer>
  </div>
}
export default function DashboardPage({ presentation = false, present }: { presentation?: boolean; present: () => void }) {
  const app = useApp()
  const { range, today, reporter, latest, settings, data } = app
  const [rankTable, setRankTable] = useState(false)
  const [shares, setShares] = useState(false)
  const effectiveRange = useMemo(() => ({ start: range.start, end: range.end > today ? today : range.end }), [range, today])
  const kpi = useMemo(() => reporter.nullable(effectiveRange), [reporter, effectiveRange])
  const dashboard = useMemo(() => {
    const keys = reporter.keys.filter(date => inRange(date, effectiveRange))
    const monthly = [...Map.groupBy(keys, monthStart)].map(([start, dates]) => {
      const k = reporter.run({ start: start > effectiveRange.start ? start : effectiveRange.start, end: dates.at(-1)! })
      return { date: start.slice(0, 7), attendance: k.attendances, unique: k.unique, count: k.inactive, share: k.rates.inactive === null ? null : Math.round(k.rates.inactive * 1000) / 10 }
    })
    const daily = keys.length > 62 ? monthly : keys.map(date => {
      const k = reporter.run({ start: date, end: date })
      return { date: date.slice(5), attendance: k.attendances, unique: k.unique, count: k.inactive, share: k.rates.inactive === null ? null : Math.round(k.rates.inactive * 1000) / 10 }
    })
    const duration = Math.round((Date.parse(effectiveRange.end) - Date.parse(effectiveRange.start)) / 86400000) + 1
    const prior = duration > 0 ? { start: shift(effectiveRange.start, -duration), end: shift(effectiveRange.start, -1) } : effectiveRange
    const reviewed = new Set(data.reviews.map(review => review.id))
    const issues = presentation ? 0 : issuesFor(app.records, reporter, effectiveRange, settings, today).filter(i => !reviewed.has(i.id)).length
    return { keys, monthly, daily, previous: reporter.nullable(prior), issues, missing: reporter.missing(effectiveRange, today) }
  }, [reporter, effectiveRange, app.records, data.reviews, settings, today, presentation])
  const donation = collectionTotals(data.donations, effectiveRange)
  const ranking = (kpi?.ranking ?? []).slice(0, 12)
  const breakdown = kpi ? [{ group: 'Participation', IB: kpi.ib, OB: kpi.ob, Unknown: kpi.unique - kpi.ib - kpi.ob }] : []
  const latestBatch = data.batches.filter(batch => batch.status === 'Saved').sort((a, b) => b.at.localeCompare(a.at))[0]
  const upcoming = data.closures.filter(c => c.date >= today || (c.until && c.until >= today)).sort((a, b) => a.date.localeCompare(b.date))
  return <>
    <section className="dashboard-hero">
      <div className="hero-content"><div className="hero-meta"><span><CalendarDays size={15}/>{rangeLabel(range)}</span>{app.demoMode && <span>Demo data</span>}</div>
        <h2>{settings.programme + (presentation ? ' participation overview' : ' operations at a glance')}</h2>
        <p>{presentation ? settings.organisation + ' @ ' + settings.centre : 'Attendance, participation and daily reporting for ' + settings.centre + '.'}</p>
        {!presentation && <div className="actions wrap"><Button variant="primary" onClick={() => app.go('import')}><FileUp size={17}/> Import Data</Button><Button onClick={() => app.navigateReport(latest || today)}><NotebookText size={17}/> Generate Daily Report <ArrowRight size={15}/></Button></div>}
      </div>
      {!presentation && <div className="hero-status">
        <div><CalendarDays size={18}/><span>Latest activity<strong>{shortDate(latest)}</strong></span></div>
        <div><CircleCheck size={18}/><span>Reporting coverage<strong>{dashboard.keys.length} imported · {dashboard.missing.length} missing</strong></span></div>
        <div><Database size={18}/><span>Last updated<strong>{latestBatch ? new Date(latestBatch.at).toLocaleString('en-SG', { timeZone: 'Asia/Singapore' }) : 'Awaiting first import'}</strong></span></div>
      </div>}
    </section>
    {!kpi && !presentation && <div className="notice onboarding"><ShieldCheck size={20}/><div><strong>{latest ? 'No records in this reporting period' : 'Start with a CaritaHub attendance export'}</strong><p>{latest ? 'Choose a period with attendance or upload the missing dates.' : 'Upload an XLSX or CSV, confirm the activity date, and review the figures before saving.'}</p></div><Button onClick={() => app.go('import')}>Open import <ArrowRight size={15}/></Button></div>}
    <div className="section-heading"><div><h2>Programme KPIs</h2><p>New IB and OB reflect first observed annual participation and saved adjustments.</p></div>{!presentation && <Button onClick={present}><MonitorUp size={16}/> Presentation mode</Button>}</div>
    <StatGrid kpi={kpi} display={settings.display} previous={dashboard.previous}/>
    <div className="dashboard-split">
      <Panel title="Participation trend" aside={<ChartNoAxesCombined size={17}/>}><Trend rows={dashboard.daily}/></Panel>
      <Panel title="IB and OB participation" aside={kpi && <Button onClick={() => setShares(!shares)}>{shares ? 'Show counts' : 'Show percentages'}</Button>}>
        {!kpi?.unique ? <Empty>Participation status appears after attendance is imported.</Empty> : <>
          <div className="chart-area"><ResponsiveContainer width="100%" height={180}><BarChart layout="vertical" data={breakdown.map(row => shares ? { group: row.group, IB: row.IB / kpi.unique * 100, OB: row.OB / kpi.unique * 100, Unknown: row.Unknown / kpi.unique * 100 } : row)}><XAxis type="number" tickFormatter={n => shares ? n + '%' : String(n)}/><YAxis type="category" hide dataKey="group"/><Tooltip formatter={value => shares ? Number(value).toFixed(1) + '%' : value}/><Legend/><Bar stackId="group" dataKey="IB" fill="#307660"/><Bar stackId="group" dataKey="OB" fill="#a8bb79"/><Bar stackId="group" dataKey="Unknown" fill="#aeb6b1"/></BarChart></ResponsiveContainer></div>
          <p className="muted">{kpi.ib} IB · {kpi.ob} OB · {kpi.unique - kpi.ib - kpi.ob} unknown</p>
        </>}
      </Panel>
      <Panel title="Programme participation" aside={ranking.length > 0 && <Button onClick={() => setRankTable(!rankTable)}>{rankTable ? 'Show chart' : 'Show table'}</Button>}>
        {ranking.length === 0 ? <Empty>Programme rankings appear after attendance is imported.</Empty> : rankTable ? <Table headers={['Programme', 'Attendances', 'Unique seniors']} rows={ranking.map(p => [p.name, p.count, p.members.size])}/> :
          <div className="chart-area" role="img" aria-label="Programme participation ranking"><ResponsiveContainer width="100%" height={Math.max(160, ranking.length * 34)}><BarChart layout="vertical" data={ranking}><XAxis type="number" allowDecimals={false}/><YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 11, fill: 'var(--muted)' }}/><Tooltip/><Bar dataKey="count" name="Attendances" fill="#5e8f73"/></BarChart></ResponsiveContainer></div>}
      </Panel>
      <Panel title="Participant demographics" aside={<UsersRound size={17}/>}>{!kpi?.unique ? <Empty>Demographics appear after attendance is imported.</Empty> : <div className="two-columns"><Table headers={['Gender', 'Seniors']} rows={Object.entries(kpi.genders)}/><Table headers={['Race', 'Seniors']} rows={Object.entries(kpi.races)}/></div>}{kpi && <p className="muted">Known race coverage {kpi.knownRace} of {kpi.unique} ({percent(pct(kpi.knownRace, kpi.unique))}).</p>}</Panel>
      <Panel title="Monthly participation"><Trend rows={dashboard.monthly}/></Panel>
      <Panel title="Inactive senior trend"><Trend rows={dashboard.daily} inactive/></Panel>
    </div>
    <Panel title="Assessments and cafe">
      <div className="stat-grid">{[['SPPB', metric(kpi, 'sppb', 'Count')], ['Tanita', metric(kpi, 'tanita', 'Count')], ['Courtyard Cafe', metric(kpi, 'cafe', 'Count')], ['Recorded cafe donations', currency(donation.donation)]].map(([label, value]) => <article className="stat" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
      <p className="muted">Assessments count {settings.assessmentMethod === 'daily' ? 'summed daily uniques' : 'distinct participants'}. Cafe counts {settings.cafeMethod === 'daily' ? 'summed daily uniques' : 'distinct participants'}.</p>
    </Panel>
    {!presentation && <Panel title="Reporting status" aside={<Button onClick={() => app.go('quality')}>Review data quality <ArrowRight size={15}/></Button>}>
      <Table headers={['Check', 'Status']} rows={[[ 'Imported activity dates', dashboard.keys.length ], ['Missing reporting dates', dashboard.missing.length ? dashboard.missing.slice(0, 8).map(shortDate).join(', ') + (dashboard.missing.length > 8 ? ' and ' + (dashboard.missing.length - 8) + ' more' : '') : 'None in this period'], ['Upcoming exceptions', upcoming.length ? upcoming.slice(0, 4).map(c => shortDate(c.date) + ' · ' + c.type).join(', ') : 'None recorded'], ['Unresolved data quality issues', dashboard.issues]]}/>
    </Panel>}
  </>
}

