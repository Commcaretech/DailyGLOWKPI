import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, CalendarDays, CalendarRange, ChartNoAxesCombined, ChevronDown, ChevronsLeft, CircleCheck, ClipboardCheck, Coffee, Database, FileUp, LayoutDashboard, Menu, Moon, NotebookText, Settings2, ShieldCheck, Sun, UsersRound, X, type LucideIcon } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AppContext, type Data } from './context'
import { Button } from './components/ui'
import DashboardPage from './pages/DashboardPage'
import ImportPage from './pages/ImportPage'
import DailyReportPage from './pages/DailyReportPage'
import MonthlySummaryPage from './pages/MonthlySummaryPage'
import UniqueSeniorsPage from './pages/UniqueSeniorsPage'
import AssessmentsPage from './pages/AssessmentsPage'
import CafeDonationsPage from './pages/CafeDonationsPage'
import DataQualityPage from './pages/DataQualityPage'
import SettingsPage from './pages/SettingsPage'
import { demo, production, type GlowDB } from './lib/db'
import { day, defaults, type Settings } from './lib/model'
import { effective } from './lib/kpi'
import { downloadShared, fetchLatest, localIsEmpty } from './lib/sync'
import { makeReporter } from './lib/reporting'
import { periodRange, periods, todaySG, type Period, type Range } from './lib/dates'
import './styles.css'

const navigation: { key: string; name: string; icon: LucideIcon; description: string }[] = [
  { key: 'overview', name: 'Overview', icon: LayoutDashboard, description: 'Monitor participation, reporting coverage and centre operations.' },
  { key: 'import', name: 'Import Data', icon: FileUp, description: 'Upload CaritaHub attendance, verify activity dates and review the figures before saving.' },
  { key: 'daily', name: 'Daily Report', icon: NotebookText, description: 'Prepare and export a management report using saved attendance and collections.' },
  { key: 'monthly', name: 'Monthly Summary', icon: CalendarRange, description: 'Review daily attendance, Monday-based subtotals and deduplicated period totals.' },
  { key: 'seniors', name: 'Unique Seniors', icon: UsersRound, description: 'Explore deduplicated participation and review local member histories.' },
  { key: 'assessments', name: 'Assessments', icon: ClipboardCheck, description: 'Track participation in SPPB and Tanita assessments.' },
  { key: 'cafe', name: 'Cafe & Donations', icon: Coffee, description: 'Review Courtyard Cafe participation and record daily collections.' },
  { key: 'quality', name: 'Data Quality', icon: ShieldCheck, description: 'Review reporting gaps, source discrepancies and historical comparisons.' },
  { key: 'settings', name: 'Settings', icon: Settings2, description: 'Manage reporting definitions, date exceptions, backups and demo data.' },
]

function locationState() {
  const [requested, date = ''] = window.location.hash.slice(1).split('/')
  return { page: navigation.some(item => item.key === requested) ? requested : 'overview', date: day.safeParse(date).success ? date : '' }
}
const loadData = (db: GlowDB): Promise<Data> => db.transaction('r', db.tables, async () => {
  const [attendance, batches, donations, closures, rules, mappings, corrections, notes, reviews, historical, options] = await Promise.all([
    db.attendance.orderBy('date').toArray(), db.batches.toArray(), db.donations.toArray(), db.closures.toArray(), db.rules.toArray(), db.mappings.toArray(),
    db.corrections.toArray(), db.notes.toArray(), db.reviews.toArray(), db.historical.toArray(), db.options.toArray(),
  ])
  return { attendance, batches, donations, closures, rules, mappings, corrections, notes, reviews, historical, options }
})
const readPref = (key: string) => { try { return localStorage.getItem(key) === '1' } catch { return false } }
const writePref = (key: string, value: boolean) => { try { localStorage.setItem(key, value ? '1' : '0') } catch { /* Interface preferences are optional. */ } }

class StorageBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() { return { error: true } }
  render() {
    return this.state.error ? <main className="startup"><ShieldCheck size={34}/><h1>GLOW could not load</h1><p>Check that IndexedDB is available in this browser profile, then reload.</p><Button onClick={() => window.location.reload()}>Reload application</Button></main> : this.props.children
  }
}
function App() {
  const [route, setRoute] = useState(locationState)
  const [isDemo, setIsDemo] = useState(false)
  const [dark, setDark] = useState(() => readPref('glow-dark'))
  const [collapsed, setCollapsed] = useState(() => readPref('glow-sidebar'))
  const [mobile, setMobile] = useState(false)
  const [presentation, setPresentation] = useState(false)
  const [message, setMessage] = useState('')
  const [period, setPeriod] = useState<Period>('Latest available day')
  const [today, setToday] = useState(todaySG)
  const [custom, setCustom] = useState<Range | null>(null)
  const db = isDemo ? demo : production
  const workspace = useLiveQuery(async () => ({ db, data: await loadData(db) }), [db])
  const data = workspace?.db === db ? workspace.data : undefined
  const autoSync = useRef(false)
  useEffect(() => {
    if (!data || isDemo || autoSync.current) return
    autoSync.current = true
    void (async () => {
      try {
        if (await localIsEmpty(db)) {
          const server = await fetchLatest()
          if (!server.empty && server.payload) await downloadShared(db, server)
        }
      } catch { /* Stay local when the shared workspace is unreachable. */ }
    })()
  }, [data, db, isDemo])
  useEffect(() => {
    const change = () => { setRoute(locationState()); setMobile(false); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    const interval = setInterval(() => setToday(todaySG()), 30_000)
    return () => clearInterval(interval)
  }, [])
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; writePref('glow-dark', dark) }, [dark])
  useEffect(() => { writePref('glow-sidebar', collapsed) }, [collapsed])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 4600)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    if (!presentation) return
    const handle = (event: KeyboardEvent) => { if (event.key === 'Escape') setPresentation(false) }
    const leave = () => { if (!document.fullscreenElement) setPresentation(false) }
    document.addEventListener('keydown', handle)
    document.addEventListener('fullscreenchange', leave)
    return () => { document.removeEventListener('keydown', handle); document.removeEventListener('fullscreenchange', leave) }
  }, [presentation])
  const settings = (data?.options.find(row => row.id === 'settings')?.value ?? defaults) as Settings
  const records = useMemo(() => effective(data?.attendance ?? [], settings, data?.rules.slice().sort((a, b) => a.match === b.match ? 0 : a.match === 'exact' ? -1 : 1), data?.mappings, data?.corrections), [data, settings])
  const reporter = useMemo(() => makeReporter(records, settings, data?.closures ?? []), [records, settings, data?.closures])
  const latest = reporter.keys.findLast(date => date <= today) ?? ''
  const range = useMemo(() => periodRange(period, today, latest, custom ?? { start: settings.year + '-01-01', end: today }), [period, today, latest, custom, settings.year])
  const lastImport = data?.batches.reduce((latest, batch) => batch.at > latest ? batch.at : latest, '') || ''
  const lastBackup = data?.options.find(row => row.id === 'lastBackup')?.value
  const sgDate = (timestamp: string) => timestamp ? new Date(timestamp).toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' }) : '—'
  const go = (page: string, date?: string) => { window.location.hash = page + (date ? '/' + date : ''); setMobile(false) }
  const setDemo = (value: boolean) => {
    setIsDemo(value); setPeriod(value ? 'Custom date range' : 'Latest available day')
    setCustom(value ? { start: '2026-11-26', end: '2026-12-10' } : null)
    go('overview')
  }
  const selectPeriod = <div className="period-controls"><label className="period-select"><CalendarDays size={17}/><select aria-label="Reporting period" value={period} onChange={e => setPeriod(e.target.value as Period)}>{periods.map(p => <option key={p}>{p}</option>)}</select><ChevronDown size={14}/></label>
    {period === 'Custom date range' && <div className="range-controls"><input aria-label="Reporting from" type="date" value={range.start} onChange={e => e.target.value && setCustom({ ...range, start: e.target.value })}/><span>to</span><input aria-label="Reporting through" type="date" min={range.start} value={range.end} onChange={e => e.target.value && setCustom({ ...range, end: e.target.value })}/></div>}</div>
  const active = navigation.find(item => route.page === item.key)!
  const pages: Record<string, ReactNode> = {
    overview: <DashboardPage present={() => { setPresentation(true); void document.documentElement.requestFullscreen?.().catch(() => undefined) }}/>,
    import: <ImportPage/>, daily: <DailyReportPage/>, monthly: <MonthlySummaryPage/>, seniors: <UniqueSeniorsPage/>,
    assessments: <AssessmentsPage/>, cafe: <CafeDonationsPage/>, quality: <DataQualityPage/>, settings: <SettingsPage/>,
  }
  if (!data) return <main className="startup" aria-live="polite"><Activity size={32}/><h1>Opening GLOW workspace</h1><p>Loading records from this browser.</p></main>
  return <AppContext.Provider value={{ db, data, settings, records, reporter, range, period, today, latest, date: route.date, demoMode: isDemo, setDemo, go, notify: setMessage, navigateReport: date => go('daily', date) }}>
    {presentation ? <main className="presentation"><div className="presentation-toolbar">{selectPeriod}<Button onClick={() => { setPresentation(false); if (document.fullscreenElement) void document.exitFullscreen() }}>Exit presentation <X size={16}/></Button></div><DashboardPage presentation present={() => undefined}/></main> :
      <div className={'app-shell' + (collapsed ? ' collapsed' : '')}>
        <a className="skip-link" href="#main-content" onClick={e => { e.preventDefault(); document.getElementById('main-content')?.focus() }}>Skip to content</a>
        {mobile && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobile(false)}/>}
        <aside className={'sidebar' + (mobile ? ' mobile-open' : '')}>
          <a className="brand" href="#overview" aria-label="GLOW overview"><img src={import.meta.env.BASE_URL + 'icons/glow.svg'} alt="" width={44} height={44}/><span><strong>{settings.programme}</strong><small>{settings.organisation} @ {settings.centre}</small></span></a>
          <div className="nav-caption">WORKSPACE</div>
          <nav aria-label="Main navigation">{navigation.map(({ key, name, icon: Icon }, index) => <a key={key} className={route.page === key ? 'selected' : ''} data-section={index === 7 ? 'administration' : undefined} href={'#' + key} title={collapsed ? name : undefined} aria-label={name} aria-current={route.page === key ? 'page' : undefined}><Icon size={19}/><span>{name}</span></a>)}</nav>
          <div className="sidebar-footer">
            <div className="local-label"><Database size={17}/><span><strong>Local workspace</strong><small><i/> Device storage active</small></span></div>
            <dl><div><dt>Last import</dt><dd>{sgDate(lastImport)}</dd></div><div><dt>Last backup</dt><dd>{typeof lastBackup === 'string' ? sgDate(lastBackup) : '—'}</dd></div></dl>
            <Button variant="quiet" className="collapse-button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}><ChevronsLeft size={18}/><span>Collapse sidebar</span></Button>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar"><div className="top-label"><Button variant="quiet" className="mobile-menu" aria-label="Open navigation" aria-expanded={mobile} onClick={() => setMobile(!mobile)}><Menu size={22}/></Button><ChartNoAxesCombined size={17}/><span>Operations & KPI Reporting</span></div><div className="actions wrap">{selectPeriod}<Button variant="quiet" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setDark(!dark)}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</Button></div></header>
          {isDemo && <div className="demo-banner"><strong>Demo mode</strong><span>Fictional data in a separate workspace</span><Button onClick={() => setDemo(false)}>Exit demo mode</Button></div>}
          <main id="main-content" tabIndex={-1} className={'main-content page-' + route.page}>
            <div className="page-heading"><h1>{route.page === 'overview' ? 'Overview Dashboard' : active.name}</h1><p>{active.description}</p></div>
            <div className="page-content" key={String(isDemo) + route.page + route.date}>{pages[route.page]}</div>
          </main>
        </div>
      </div>}
    {message && <div role="status" className="toast"><CircleCheck size={20}/>{message}<Button variant="quiet" aria-label="Dismiss message" onClick={() => setMessage('')}><X size={16}/></Button></div>}
  </AppContext.Provider>
}

createRoot(document.getElementById('root')!).render(<StorageBoundary><App/></StorageBoundary>)

