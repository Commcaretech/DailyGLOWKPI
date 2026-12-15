import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CalendarDays, Copy, Maximize, Printer, Settings2, X } from 'lucide-react'
import { useApp } from '../context'
import { Button, ErrorText, Field, Modal } from '../components/ui'
import { WorksheetCustomize } from '../components/WorksheetCustomize'
import { WorksheetNumber } from '../components/WorksheetNumber'
import { currency, dates, monthEnd, monthLabel, monthStart, shortDate, weekday, weekNumber } from '../lib/dates'
import { hasRate, metricCount, metrics, type KPIs, type Metric } from '../lib/kpi'
import { collectionTotals, earlier, isDonation, summaryRows } from '../lib/reporting'
import { readWorksheetLayout, worksheetLayoutKey, type WorksheetLayout } from '../lib/worksheet-layout'
import { saveNewCount, saveWorksheetDonation } from '../lib/worksheet-edits'
import type { Donation } from '../lib/model'
import './monthly-worksheet.css'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th']
const number = new Intl.NumberFormat('en-SG')
const tableDate = (date: string) => Number(date.slice(8)) + '/' + Number(date.slice(5, 7)) + '/' + date.slice(0, 4)
const titles: Partial<Record<Metric, string>> = { unique: 'Unique', ib: 'IB (%)', ob: 'OB (%)', male: 'Male (%)', minority: 'Minority (%)', inactive: 'Inactive', cafe: 'Courtyard Cafe' }

function Figure({ kpi, metric }: { kpi: KPIs; metric: Metric }) {
  const count = metricCount(kpi, metric)
  if (count === null) return 'N/A'
  const rate = hasRate(metric) ? kpi.rates[metric] : null
  return <>{number.format(count)}{rate !== null && <small className="worksheet-rate"> ({(rate * 100).toFixed(metric === 'minority' ? 2 : 0)}%)</small>}</>
}

function FitWorksheet({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const viewport = host.current!
    const page = sheet.current!
    const measure = () => {
      const width = viewport.clientWidth
      const height = Math.max(1, window.innerHeight - viewport.getBoundingClientRect().top - 12)
      if (!width || !page.offsetWidth || !page.offsetHeight) return
      const scale = Math.min(width / page.offsetWidth, height / page.offsetHeight)
      viewport.style.height = Math.ceil(page.offsetHeight * scale) + 'px'
      page.style.left = Math.max(0, (width - page.offsetWidth * scale) / 2) + 'px'
      page.style.transform = 'scale(' + scale + ')'
    }
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    observer.observe(page)
    window.addEventListener('resize', measure)
    measure()
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [])
  return <div ref={host} className="worksheet-fit"><div className="worksheet-sheet" ref={sheet}>{children}</div></div>
}

function ScreenshotView({ close, children }: { close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  useLayoutEffect(() => { dialog.current?.showModal() }, [])
  async function copyImage() {
    const sheet = dialog.current?.querySelector<HTMLElement>('.worksheet-sheet')
    if (!sheet || busy) return
    setBusy(true); setStatus('')
    try {
      const { toBlob } = await import('html-to-image')
      const blob = await toBlob(sheet, { pixelRatio: 2, backgroundColor: '#ffffff', style: { transform: 'none', left: '0', position: 'static' } })
      if (!blob) throw new Error('No image produced')
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        setStatus('Image copied — paste it straight into WhatsApp or email.')
      } catch {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url; link.download = 'glow-monthly-worksheet.png'; link.click()
        setTimeout(() => URL.revokeObjectURL(url), 4000)
        setStatus('Copy was blocked by the browser, so the image was downloaded instead.')
      }
    } catch {
      setStatus('Could not create the image. Try Print instead.')
    } finally { setBusy(false) }
  }
  return <dialog ref={dialog} className="worksheet-screenshot" aria-label="Screenshot view" onClose={close}>
    <FitWorksheet>{children}</FitWorksheet>
    <div className="worksheet-toolbar no-print">
      {status && <span className="worksheet-copy-status" role="status">{status}</span>}
      <Button variant="primary" disabled={busy} onClick={() => void copyImage()}><Copy size={16}/> {busy ? 'Copying…' : 'Copy image'}</Button>
      <Button aria-label="Exit screenshot view" onClick={() => dialog.current?.close()}><X size={16}/> Exit</Button>
    </div>
  </dialog>
}

type DonationEditor = {
  cutoff: string; save: (date: string, value: string, id?: string) => Promise<void>
  details: (date: string) => void; reportError: (message: string) => void
}
function DonationWeek({ week, days, entries, editor }: { week: number; days: string[]; entries: Donation[]; editor?: DonationEditor }) {
  const total = collectionTotals(entries, { start: days[0], end: days.at(-1)! })
  const additional = entries.filter(entry => entry.date >= days[0] && entry.date <= days.at(-1)! && !isDonation(entry))
  function amount(date: string, cents: number | null, label: string, entryId?: string) {
    const display = cents === null ? '' : currency(cents)
    if (!editor || date > editor.cutoff) return display
    const text = cents === null ? '' : (cents / 100).toFixed(2)
    return <span className="worksheet-money-input">{cents !== null && <span aria-hidden="true">$</span>}
      <WorksheetNumber decimal label={'Edit ' + label + ' for ' + shortDate(date)} text={text}
        save={value => editor.save(date, value, entryId)} reportError={editor.reportError}/>
    </span>
  }
  return <table className="worksheet-donation-week" aria-label={ordinals[week - 1] + ' week collections'}>
    <tbody>
      <tr><th rowSpan={days.length + additional.length + 1} scope="rowgroup">{ordinals[week - 1]} week</th><th scope="col">Day</th><th scope="col">Date</th><th scope="col">Amount</th></tr>
      {days.map(date => {
        const cents = collectionTotals(entries, { start: date, end: date }).donation
        const multiple = entries.filter(entry => entry.date === date && isDonation(entry)).length > 1
        return <tr key={date}><td>{weekdays[weekday(date)]}</td><td>{tableDate(date)}</td><td>{multiple && editor ?
          <button type="button" className="worksheet-combined" aria-label={'Edit individual donations for ' + shortDate(date)} onClick={() => editor.details(date)}>{currency(cents)}</button> :
          amount(date, cents, 'donation')}</td></tr>
      })}
      {additional.map(entry => <tr key={entry.id}><td colSpan={2}>{entry.category}</td><td>{amount(entry.date, entry.cents, entry.category, entry.id)}</td></tr>)}
      <tr className="worksheet-week-total"><th scope="row">Week {week} total</th><td colSpan={3}>{currency(total.combined)}</td></tr>
    </tbody>
  </table>
}

export default function MonthlyWorksheetPage() {
  const { date, latest, today, reporter, settings, data, go, db, demoMode, notify } = useApp()
  const [month, setMonth] = useState((date || latest || today).slice(0, 7))
  const [customizing, setCustomizing] = useState(false)
  const [screenshot, setScreenshot] = useState(false)
  const [cell, setCell] = useState<{ column: string; label: string; date: string; value: string } | null>(null)
  const [cellError, setCellError] = useState('')
  const [saving, setSaving] = useState(false)
  const savedLayout = data.options.find(option => option.id === worksheetLayoutKey)?.value
  const layout = useMemo(() => readWorksheetLayout(savedLayout), [savedLayout])
  const columns = metrics.filter(([key]) => layout.columns.includes(key))
  const model = useMemo(() => {
    const range = { start: monthStart(month), end: monthEnd(month) }
    const cutoff = earlier(range.end, today)
    const additional = new Set(layout.allDates ? dates(range) : layout.extraDates)
    const rows = summaryRows(reporter, range, cutoff, settings, false, additional)
    const entries = data.donations.filter(entry => entry.date >= range.start && entry.date <= cutoff)
    const weeks = [...Map.groupBy([...dates(range)].filter(day => additional.has(day) ||
      settings.workingDays.includes(weekday(day)) || reporter.byDate.has(day) ||
      reporter.closed(day) || entries.some(entry => entry.date === day)), weekNumber)]
    return { range, cutoff, rows, weeks, entries, totals: collectionTotals(entries, { ...range, end: cutoff }) }
  }, [month, reporter, settings, today, data.donations, layout.allDates, layout.extraDates])
  const days = model.rows.filter(row => row.kind === 'day')
  const groups = [...Map.groupBy(days, row => row.week)]
  const monthly = model.rows.find(row => row.kind === 'month')?.kpi ?? null
  const overall = model.rows.find(row => row.kind === 'cumulative')?.kpi ?? null
  const period = monthLabel(month)
  const monthName = period.split(' ')[0]
  const otherCollections = model.entries.some(entry => entry.status === 'Recorded' && entry.cents !== null && !isDonation(entry))
  const hasAdjustments = days.some(row => row.kpi && reporter.overrides.has(row.date!))
  const reportError = (message: string) => { if (message) notify(message) }
  const donationEditor: DonationEditor | undefined = screenshot ? undefined : {
    cutoff: model.cutoff, save: (day, value, id) => saveWorksheetDonation(db, day, value, id),
    details: day => go('cafe', day), reportError,
  }

  async function saveLayout(draft: WorksheetLayout) {
    await db.transaction('rw', db.options, async () => {
      const current = readWorksheetLayout((await db.options.get(worksheetLayoutKey))?.value)
      const custom = draft.custom.map(column => ({ ...column, values: current.custom.find(item => item.id === column.id)?.values ?? column.values }))
      await db.options.put({ id: worksheetLayoutKey, value: JSON.stringify({ ...draft, custom }) })
    })
  }

  async function saveCell() {
    if (!cell) return
    setSaving(true)
    setCellError('')
    try {
      await db.transaction('rw', db.options, async () => {
        const current = readWorksheetLayout((await db.options.get(worksheetLayoutKey))?.value)
        const column = current.custom.find(item => item.id === cell.column)
        if (!column) throw new Error('This column was removed.')
        const value = cell.value.trim()
        if (value) column.values[cell.date] = value
        else delete column.values[cell.date]
        await db.options.put({ id: worksheetLayoutKey, value: JSON.stringify(current) })
      })
      setCell(null)
    } catch {
      setCellError('Could not save this entry. Check that the column still exists.')
    } finally {
      setSaving(false)
    }
  }

  const sheet = <>
    <header className="worksheet-heading"><h2>{settings.programme} Monthly Summary · {period}</h2>
      <p>{settings.centre} · Figures through {shortDate(model.cutoff)}{hasAdjustments && ' · New IB/OB adjusted'}{demoMode && ' · Demo data'}</p></header>
    <div className="worksheet-body">
      <table className="worksheet-kpis" aria-label={period + ' attendance'}>
        <thead><tr><th scope="col">Month</th><th scope="col">Week</th><th scope="col">Date</th>{columns.map(([key, label]) => <th key={key} scope="col">{titles[key] ?? label}</th>)}{layout.custom.map(column => <th key={column.id} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{groups.map(([week, rows], groupIndex) => <Fragment key={week}>{rows.map((row, index) => {
          const day = row.date!
          const exception = reporter.closed(day)
          const imported = row.status.startsWith('Imported')
          const note = exception ? [exception.type, exception.description].filter(Boolean).join(' · ') : imported ? '' : row.status === 'Non-working day' ? 'Added date' : row.status
          const banner = !!exception && !row.kpi && columns.length > 0
          return <tr key={day} className={exception ? 'worksheet-exception' : undefined}>
            {groupIndex === 0 && index === 0 && <th scope="rowgroup" rowSpan={days.length} className="worksheet-month">{monthName}</th>}
            {index === 0 && <td className="worksheet-week-number" rowSpan={rows.length}>{week}</td>}
            <th scope="row" className="worksheet-date" title={note || undefined}>
              {imported && !screenshot ? <button type="button" onClick={() => go('daily', day)}>{tableDate(day)}</button> : tableDate(day)}
              {!banner && (exception || row.status === 'Non-working day') && <small>{note}</small>}
            </th>
            {banner ? <td colSpan={columns.length} className="worksheet-exception-banner">{note}</td> : columns.map(([key]) => {
              if (!row.kpi) return <td key={key}/>
              if (!screenshot && imported && (key === 'newIB' || key === 'newOB')) {
                const value = String(row.kpi[key])
                return <td key={key}><WorksheetNumber label={'Edit ' + (key === 'newIB' ? 'New IB' : 'New OB') + ' for ' + shortDate(day)}
                  text={value} manual={reporter.overrides.get(day)?.[key] !== undefined}
                  save={text => saveNewCount(db, day, key, text)} reportError={reportError}/></td>
              }
              return <td key={key}><Figure kpi={row.kpi} metric={key}/></td>
            })}
            {layout.custom.map(column => <td key={column.id} className="worksheet-custom-value">
              {screenshot ? column.values[day] : <button type="button" aria-label={'Edit ' + column.label + ' for ' + shortDate(day)} onClick={() => {
                setCellError('')
                setCell({ column: column.id, label: column.label, date: day, value: column.values[day] ?? '' })
              }}>{column.values[day] || <span className="worksheet-add-value">+</span>}</button>}
            </td>)}
          </tr>
        })}</Fragment>)}</tbody>
        <tfoot>
          <tr className="worksheet-total"><th scope="row" colSpan={3}>Monthly total</th>{columns.map(([key]) => <td key={key}>{monthly && (metricCount(monthly, key) ?? 'N/A')}</td>)}{layout.custom.map(column => <td key={column.id}/>)}</tr>
          {columns.some(([key]) => hasRate(key)) && <tr className="worksheet-percentages"><th scope="row" colSpan={3}>% of unique seniors</th>{columns.map(([key]) => <td key={key}>{monthly && hasRate(key) && (monthly.rates[key] === null ? 'N/A' : (monthly.rates[key] * 100).toFixed(2) + '%')}</td>)}{layout.custom.map(column => <td key={column.id}/>)}</tr>}
          <tr className="worksheet-total"><th scope="row" colSpan={3}>Overall total</th>{columns.map(([key]) => <td key={key}>{overall && (metricCount(overall, key) ?? 'N/A')}</td>)}{layout.custom.map(column => <td key={column.id}/>)}</tr>
        </tfoot>
      </table>
      <section className="worksheet-donations" aria-label="Weekly collections">
        <h3>{settings.programme} Donations ({monthName})</h3>
        <div className="worksheet-donation-grid">
          <div>{model.weeks.slice(0, 2).map(([week, days]) => <DonationWeek key={week} week={week} days={days} entries={model.entries} editor={donationEditor}/>)}
            <p className="worksheet-donation-total"><span>Total donations for this month <strong>{currency(model.totals.donation)}</strong></span>{otherCollections && <span>All collections <strong>{currency(model.totals.combined)}</strong></span>}</p>
          </div>
          <div>{model.weeks.slice(2).map(([week, days]) => <DonationWeek key={week} week={week} days={days} entries={model.entries} editor={donationEditor}/>)}</div>
        </div>
      </section>
    </div>
  </>

  return <>
    <div className="worksheet-toolbar no-print">
      <label><CalendarDays size={17}/> <span className="sr-only">Month</span><input type="month" value={month} onChange={event => event.target.value && setMonth(event.target.value)}/></label>
      <div className="actions wrap">
        <Button onClick={() => go('cafe', month + '-01')}>Record donation</Button>
        <Button onClick={() => setCustomizing(true)}><Settings2 size={16}/> Customize</Button>
        <Button variant="primary" onClick={() => setScreenshot(true)}><Maximize size={16}/> Screenshot view</Button>
        <Button onClick={() => {
          const style = document.createElement('style')
          style.textContent = '@page { size: A3 landscape; margin: 8mm }'
          document.head.append(style)
          try { window.print() } finally { style.remove() }
        }}><Printer size={16}/> Print</Button>
      </div>
    </div>
    {screenshot ? <ScreenshotView close={() => setScreenshot(false)}>{sheet}</ScreenshotView> : <FitWorksheet>{sheet}</FitWorksheet>}
    {customizing && <WorksheetCustomize value={layout} range={model.range} close={() => setCustomizing(false)} save={saveLayout}/>}
    {cell && <Modal title={'Edit ' + cell.label} close={() => setCell(null)}>
      <p>{shortDate(cell.date)}</p>
      <Field label={cell.label}><input maxLength={160} value={cell.value} onChange={event => setCell({ ...cell, value: event.target.value })}/></Field>
      <ErrorText>{cellError}</ErrorText>
      <div className="actions"><Button variant="primary" disabled={saving} onClick={() => void saveCell()}>Save entry</Button><Button disabled={saving} onClick={() => setCell(null)}>Cancel</Button></div>
    </Modal>}
  </>
}

