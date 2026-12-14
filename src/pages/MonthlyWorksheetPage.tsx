import { useMemo, useState } from 'react'
import { CalendarDays, ClipboardCheck, HandCoins, Printer, Settings2, UserRound, UsersRound } from 'lucide-react'
import { useApp } from '../context'
import { Button, ErrorText, Field, Modal } from '../components/ui'
import { WorksheetCustomize } from '../components/WorksheetCustomize'
import { currency, dates, monthEnd, monthLabel, monthStart, shortDate, weekday, weekNumber } from '../lib/dates'
import { hasRate, metricCount, metrics, type KPIs, type Metric } from '../lib/kpi'
import { collectionTotals, earlier, isCafeDonation, summaryRows } from '../lib/reporting'
import { readWorksheetLayout, worksheetLayoutKey, type WorksheetLayout } from '../lib/worksheet-layout'
import type { Donation } from '../lib/model'
import './monthly-worksheet.css'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th']
const number = new Intl.NumberFormat('en-SG')
const tableDate = (date: string) => Number(date.slice(8)) + '/' + Number(date.slice(5, 7)) + '/' + date.slice(0, 4)
const titles: Partial<Record<Metric, string>> = { unique: 'Unique seniors', ib: 'IB', ob: 'OB', male: 'Male', minority: 'Minority', inactive: 'Inactive', cafe: 'Cafe' }

function Figure({ kpi, metric, total = false }: { kpi: KPIs | null; metric: Metric; total?: boolean }) {
  if (!kpi) return '—'
  const count = metricCount(kpi, metric)
  if (count === null) return 'N/A'
  const rate = hasRate(metric) ? kpi.rates[metric] : null
  return <>{number.format(count)}{rate !== null && <small className="worksheet-rate">{(rate * 100).toFixed(total ? 2 : metric === 'minority' ? 2 : 0)}%</small>}</>
}

function DonationWeek({ week, days, entries }: { week: number; days: string[]; entries: Donation[] }) {
  const total = collectionTotals(entries, { start: days[0], end: days.at(-1)! })
  const rows = days.flatMap(date => {
    const saved = entries.filter(entry => entry.date === date)
    const daily = collectionTotals(saved, { start: date, end: date }).donation
    return [
      { title: shortDate(date), note: weekdays[weekday(date)], amount: daily },
      ...saved.filter(entry => !isCafeDonation(entry)).map(entry => ({ title: entry.category, note: '', amount: entry.status === 'Recorded' ? entry.cents : null })),
    ]
  })
  return <details className="worksheet-donation-week">
    <summary><span>Week {week}<small>{shortDate(days[0]).replace(/ \d{4}$/, '')} – {shortDate(days.at(-1)!).replace(/ \d{4}$/, '')}</small></span><strong>{currency(total.combined)}</strong></summary>
    <table aria-label={ordinals[week - 1] + ' week collections'}>
      <thead><tr><th scope="col">Date or collection</th><th scope="col">Amount</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}><td>{row.title}{row.note && <small>{row.note}</small>}</td><td>{currency(row.amount)}</td></tr>)}</tbody>
    </table>
  </details>
}

export default function MonthlyWorksheetPage() {
  const { date, latest, today, reporter, settings, data, go, db } = useApp()
  const [month, setMonth] = useState((date || latest || today).slice(0, 7))
  const [customizing, setCustomizing] = useState(false)
  const [cell, setCell] = useState<{ column: string; label: string; date: string; value: string } | null>(null)
  const [cellError, setCellError] = useState('')
  const [saving, setSaving] = useState(false)
  const savedLayout = data.options.find(option => option.id === worksheetLayoutKey)?.value
  const layout = useMemo(() => readWorksheetLayout(savedLayout), [savedLayout])
  const columns = metrics.filter(([key]) => layout.columns.includes(key))
  const width = 1 + columns.length + layout.custom.length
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
  const groups = [...Map.groupBy(model.rows.filter(row => row.kind === 'day'), row => row.week)]
  const monthly = model.rows.find(row => row.kind === 'month')?.kpi ?? null
  const overall = model.rows.find(row => row.kind === 'cumulative')?.kpi ?? null
  const monthName = monthLabel(month)
  const otherCollections = model.entries.some(entry => entry.status === 'Recorded' && entry.cents !== null && !isCafeDonation(entry))
  const cards = [
    { label: 'Programmes', value: monthly?.programmes, icon: ClipboardCheck },
    { label: 'Attendances', value: monthly?.attendances, icon: UsersRound },
    { label: 'Unique seniors', value: monthly?.unique, icon: UserRound },
    { label: 'Cafe donations', value: currency(model.totals.donation), icon: HandCoins },
  ]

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

  return <>
    <div className="worksheet-toolbar no-print">
      <label><CalendarDays size={17}/> <span className="sr-only">Month</span><input type="month" value={month} onChange={event => event.target.value && setMonth(event.target.value)}/></label>
      <div className="actions wrap">
        <Button onClick={() => setCustomizing(true)}><Settings2 size={16}/> Customize</Button>
        <Button onClick={() => {
          const weeks = [...document.querySelectorAll<HTMLDetailsElement>('.worksheet-donation-week:not([open])')]
          const style = document.createElement('style')
          style.textContent = '@page { size: A3 landscape; margin: 8mm }'
          document.head.append(style)
          weeks.forEach(week => { week.open = true })
          try { window.print() } finally {
            weeks.forEach(week => { week.open = false })
            style.remove()
          }
        }}><Printer size={16}/> Print</Button>
      </div>
    </div>
    <section className="worksheet-overview" aria-label={monthName + ' highlights'}>
      <header><h2>{monthName}</h2><p>{settings.programme} · {settings.centre}</p></header>
      <div className="worksheet-cards">{cards.map(({ label, value, icon: Icon }) => <div key={label}>
        <span><Icon size={17} aria-hidden="true"/>{label}</span>
        <strong>{typeof value === 'number' ? number.format(value) : value ?? '—'}</strong>
      </div>)}</div>
    </section>
    <section className="worksheet-panel" aria-labelledby="worksheet-attendance">
      <header className="worksheet-panel-heading"><div><h2 id="worksheet-attendance">Daily attendance</h2><p>Figures through {shortDate(model.cutoff)}</p></div></header>
      <div className="worksheet-scroll" tabIndex={0} aria-label="Monthly attendance worksheet">
        <table className="worksheet-kpis" aria-label={monthName + ' attendance'}>
          <thead><tr><th scope="col">Date</th>{columns.map(([key, label]) => <th key={key} scope="col">{titles[key] ?? label}</th>)}{layout.custom.map(column => <th key={column.id} scope="col">{column.label}</th>)}</tr></thead>
          {groups.map(([week, rows]) => <tbody key={week}>
            <tr className="worksheet-week-heading"><th scope="rowgroup" colSpan={width}>Week {week}</th></tr>
            {rows.map(row => {
              const day = row.date!
              const exception = reporter.closed(day)
              const imported = row.status.startsWith('Imported')
              const note = exception ? [exception.type, exception.description].filter(Boolean).join(' · ') : imported ? '' : row.status === 'Non-working day' ? 'Added date' : row.status
              return <tr key={day} className={exception ? 'worksheet-exception' : row.kpi ? undefined : 'worksheet-pending'}>
                <th scope="row" className="worksheet-date">
                  {imported ? <button type="button" onClick={() => go('daily', day)}>{tableDate(day)}</button> : tableDate(day)}
                  {note && <small>{note}</small>}
                </th>
                {columns.map(([key]) => <td key={key}><Figure kpi={row.kpi} metric={key}/></td>)}
                {layout.custom.map(column => <td key={column.id} className="worksheet-custom-value">
                  <button type="button" aria-label={'Edit ' + column.label + ' for ' + shortDate(day)} onClick={() => {
                    setCellError('')
                    setCell({ column: column.id, label: column.label, date: day, value: column.values[day] ?? '' })
                  }}>{column.values[day] || <span className="worksheet-add-value">+</span>}</button>
                </td>)}
              </tr>
            })}
          </tbody>)}
          <tfoot>
            <tr className="worksheet-total"><th scope="row">Monthly total</th>{columns.map(([key]) => <td key={key}><Figure kpi={monthly} metric={key} total/></td>)}{layout.custom.map(column => <td key={column.id}/>)}</tr>
            <tr className="worksheet-overall"><th scope="row">Overall total</th>{columns.map(([key]) => <td key={key}><Figure kpi={overall} metric={key} total/></td>)}{layout.custom.map(column => <td key={column.id}/>)}</tr>
          </tfoot>
        </table>
      </div>
    </section>
    <section className="worksheet-panel worksheet-donations" aria-labelledby="worksheet-donations">
      <header className="worksheet-panel-heading">
        <div><h2 id="worksheet-donations">Weekly collections</h2><p className="worksheet-donation-total">Cafe donations <strong>{currency(model.totals.donation)}</strong>{otherCollections && <> · All collections <strong>{currency(model.totals.combined)}</strong></>}</p></div>
        <Button variant="primary" className="no-print" onClick={() => go('cafe', month + '-01')}>Record donation</Button>
      </header>
      <div className="worksheet-donation-grid">{model.weeks.map(([week, days]) =>
        <DonationWeek key={week} week={week} days={days} entries={model.entries}/>
      )}</div>
    </section>
    {customizing && <WorksheetCustomize value={layout} range={model.range} close={() => setCustomizing(false)} save={saveLayout}/>}
    {cell && <Modal title={'Edit ' + cell.label} close={() => setCell(null)}>
      <p>{shortDate(cell.date)}</p>
      <Field label={cell.label}><input maxLength={160} value={cell.value} onChange={event => setCell({ ...cell, value: event.target.value })}/></Field>
      <ErrorText>{cellError}</ErrorText>
      <div className="actions"><Button variant="primary" disabled={saving} onClick={() => void saveCell()}>Save entry</Button><Button disabled={saving} onClick={() => setCell(null)}>Cancel</Button></div>
    </Modal>}
  </>
}

