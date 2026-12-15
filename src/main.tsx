import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, CalendarDays, ChevronDown, CircleCheck, Moon, ShieldCheck, Sun, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AppContext, type Data } from './context'
import { Button } from './components/ui'
import DashboardPage from './pages/DashboardPage'
import ImportPage from './pages/ImportPage'
import DailyReportPage from './pages/DailyReportPage'
import MonthlySummaryPage from './pages/MonthlySummaryPage'
import MonthlyWorksheetPage from './pages/MonthlyWorksheetPage'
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
import { newCountOverrides } from './lib/new-counts'
import { periodRange, periods, todaySG, type Period, type Range } from './lib/dates'
import './styles.css'

const navigation = [
  { key: 'monthly', name: 'Monthly Summary', main: true },
  { key: 'import', name: 'Import Data', main: true },
  { key: 'daily', name: 'Daily Report', main: true },
  { key: 'overview', name: 'Overview' },
  { key: 'cafe', name: 'Cafe & Donations' },
  { key: 'summary-options', name: 'Detailed Summary & Export' },
  { key: 'seniors', name: 'Unique Seniors' },
  { key: 'assessments', name: 'Assessments' },
  { key: 'quality', name: 'Data Quality' },
  { key: 'settings', name: 'Settings' },
]

function locationState() {
  const [requested, date = ''] = window.location.hash.slice(1).split('/')
  return { page: navigation.some(item => item.key === requested) ? requested : 'monthly', date: day.safeParse(date).success ? date : '' }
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
    const change = () => { setRoute(locationState()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    const interval = setInterval(() => setToday(todaySG()), 30_000)
    return () => clearInterval(interval)
  }, [])
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; writePref('glow-dark', dark) }, [dark])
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
  const reporter = useMemo(() => makeReporter(records, settings, data?.closures ?? [], newCountOverrides(data?.options ?? [])), [records, settings, data?.closures, data?.options])
  const latest = reporter.keys.findLast(date => date <= today) ?? ''
  const range = useMemo(() => periodRange(period, today, latest, custom ?? { start: settings.year + '-01-01', end: today }), [period, today, latest, custom, settings.year])
  const lastImport = data?.batches.reduce((latest, batch) => batch.at > latest ? batch.at : latest, '') || ''
  const lastBackup = data?.options.find(row => row.id === 'lastBackup')?.value
  const sgDate = (timestamp: string) => timestamp ? new Date(timestamp).toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' }) : '—'
  const go = (page: string, date?: string) => { window.location.hash = page + (date ? '/' + date : '') }
  const setDemo = (value: boolean) => {
    setIsDemo(value); setPeriod(value ? 'Custom date range' : 'Latest available day')
    setCustom(value ? { start: '2026-11-26', end: '2026-12-10' } : null)
    go('monthly')
  }
  const selectPeriod = <div className="period-controls"><label className="period-select"><CalendarDays size={17}/><select aria-label="Reporting period" value={period} onChange={e => setPeriod(e.target.value as Period)}>{periods.map(p => <option key={p}>{p}</option>)}</select><ChevronDown size={14}/></label>
    {period === 'Custom date range' && <div className="range-controls"><input aria-label="Reporting from" type="date" value={range.start} onChange={e => e.target.value && setCustom({ ...range, start: e.target.value })}/><span>to</span><input aria-label="Reporting through" type="date" min={range.start} value={range.end} onChange={e => e.target.value && setCustom({ ...range, end: e.target.value })}/></div>}</div>
  const active = navigation.find(item => route.page === item.key)!
  const pages: Record<string, ReactNode> = {
    overview: <DashboardPage present={() => { setPresentation(true); void document.documentElement.requestFullscreen?.().catch(() => undefined) }}/>,
    import: <ImportPage/>, daily: <DailyReportPage/>, monthly: <MonthlyWorksheetPage/>, 'summary-options': <MonthlySummaryPage/>, seniors: <UniqueSeniorsPage/>,
    assessments: <AssessmentsPage/>, cafe: <CafeDonationsPage/>, quality: <DataQualityPage/>, settings: <SettingsPage/>,
  }
  if (!data) return <main className="startup" aria-live="polite"><Activity size={32}/><h1>Opening GLOW workspace</h1><p>Loading records from this browser.</p></main>
  return <AppContext.Provider value={{ db, data, settings, records, reporter, range, period, today, latest, date: route.date, demoMode: isDemo, setDemo, go, notify: setMessage, navigateReport: date => go('daily', date) }}>
    {presentation ? <main className="presentation"><div className="presentation-toolbar">{selectPeriod}<Button onClick={() => { setPresentation(false); if (document.fullscreenElement) void document.exitFullscreen() }}>Exit presentation <X size={16}/></Button></div><DashboardPage presentation present={() => undefined}/></main> :
      <div>
        <a className="skip-link" href="#main-content" onClick={e => { e.preventDefault(); document.getElementById('main-content')?.focus() }}>Skip to content</a>
          <header className="topbar simple-topbar">
            <a className="simple-brand" href="#monthly"><img src={import.meta.env.BASE_URL + 'icons/glow.svg'} alt="" width={32} height={32}/><span><strong>{settings.programme}</strong><small>{settings.organisation} @ {settings.centre}</small></span></a>
            <nav aria-label="Main navigation" className="simple-nav">{navigation.filter(item => item.main).map(({ key, name }) => <a key={key} href={'#' + key} aria-current={route.page === key ? 'page' : undefined}>{name}</a>)}</nav>
            <div className="actions wrap">{['overview', 'seniors', 'assessments', 'quality', 'settings'].includes(route.page) && selectPeriod}
              <details key={route.page} className="app-more" onKeyDown={event => { if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus() } }}>
                <summary className="button">More <ChevronDown size={14}/></summary>
                <div className="app-more-menu">{navigation.filter(item => !item.main).map(({ key, name }) => <a key={key} href={'#' + key} aria-current={route.page === key ? 'page' : undefined}>{name}</a>)}
                  <Button variant="quiet" onClick={() => setDark(!dark)}>{dark ? <Sun size={16}/> : <Moon size={16}/>} {dark ? 'Light mode' : 'Dark mode'}</Button>
                  <small>Local storage · Last import {sgDate(lastImport)} · Last backup {typeof lastBackup === 'string' ? sgDate(lastBackup) : '—'}</small>
                </div>
              </details>
            </div>
          </header>
          {isDemo && <div className="demo-banner"><strong>Demo mode</strong><span>Fictional data in a separate workspace</span><Button onClick={() => setDemo(false)}>Exit demo mode</Button></div>}
          <main id="main-content" tabIndex={-1} className={'main-content page-' + route.page}>
            <div className="page-heading"><h1>{route.page === 'overview' ? 'Overview Dashboard' : active.name}</h1></div>
            <div className="page-content" key={String(isDemo) + route.page + route.date}>{pages[route.page]}</div>
          </main>
      </div>}
    {message && <div role="status" className="toast"><CircleCheck size={20}/>{message}<Button variant="quiet" aria-label="Dismiss message" onClick={() => setMessage('')}><X size={16}/></Button></div>}
  </AppContext.Provider>
}

createRoot(document.getElementById('root')!).render(<StorageBoundary><App/></StorageBoundary>)

