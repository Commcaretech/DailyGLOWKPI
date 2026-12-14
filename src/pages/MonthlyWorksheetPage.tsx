import { Fragment, useMemo, useState } from 'react'
import { useApp } from '../context'
import { Button } from '../components/ui'
import { currency, dates, monthEnd, monthLabel, monthStart, weekday, weekNumber } from '../lib/dates'
import { hasRate, metricCount, metrics, rateMetrics, type KPIs, type Metric } from '../lib/kpi'
import { collectionTotals, earlier, isCafeDonation, summaryRows } from '../lib/reporting'
import type { Donation } from '../lib/model'
import './monthly-worksheet.css'

const headings = ['Programmes', 'Attendances', 'Unique', 'IB (%)', 'OB (%)', 'Male (%)', 'Minority (%)', 'Inactive', 'New IB', 'New OB', 'SPPB', 'Tanita', 'Courtyard Cafe']
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th']
const worksheetDate = (date: string) => Number(date.slice(8)) + '/' + Number(date.slice(5, 7)) + '/' + date.slice(0, 4)
function dailyValue(kpi: KPIs, key: Metric) {
  const value = metricCount(kpi, key)
  if (value === null) return 'N/A'
  if (!hasRate(key) || !value) return value
  const rate = kpi.rates[key]
  return rate === null ? value : value + ' (' + Number((rate * 100).toFixed(key === 'minority' ? 2 : 0)) + '%)'
}

function DonationWeek({ week, weekDates, entries, closed }: { week: number; weekDates: string[]; entries: Donation[]; closed: (date: string) => boolean }) {
  const rows = weekDates.flatMap(date => {
    const saved = entries.filter(entry => entry.date === date)
    const dayTotal = collectionTotals(saved, { start: date, end: date }).donation
    return [
      { day: days[weekday(date)], date, amount: dayTotal !== null ? currency(dayTotal) : closed(date) ? '–' : '' },
      ...saved.filter(entry => !isCafeDonation(entry)).map(entry => ({ day: entry.category, date: '', amount: entry.status === 'Recorded' && entry.cents !== null ? currency(entry.cents) : '' })),
    ]
  })
  const totals = collectionTotals(entries, { start: weekDates[0], end: weekDates.at(-1)! })
  return <table className="worksheet-week" aria-label={ordinals[week - 1] + ' week collections'}>
    <tbody>
      <tr><th rowSpan={rows.length + 1} scope="rowgroup" className="worksheet-week-label">{ordinals[week - 1]} Week</th><th scope="col">Day</th><th scope="col">Date</th><th scope="col">Amount</th></tr>
      {rows.map((row, index) => <tr key={index}><td>{row.day}</td><td>{row.date && worksheetDate(row.date)}</td><td>{row.amount}</td></tr>)}
      <tr><th scope="row">Week{week} Total</th><td colSpan={3}><strong>{currency(totals.combined)}</strong></td></tr>
    </tbody>
  </table>
}

export default function MonthlyWorksheetPage() {
  const { date, latest, today, reporter, settings, data, go } = useApp()
  const [month, setMonth] = useState((date || latest || today).slice(0, 7))
  const model = useMemo(() => {
    const range = { start: monthStart(month), end: monthEnd(month) }
    const cutoff = earlier(range.end, today)
    const rows = summaryRows(reporter, range, cutoff, settings, false)
    const entries = data.donations.filter(entry => entry.date >= range.start && entry.date <= cutoff)
    const weeks = [...Map.groupBy([...dates(range)].filter(day =>
      settings.workingDays.includes(weekday(day)) || reporter.byDate.has(day) ||
      reporter.closed(day) || entries.some(entry => entry.date === day)), weekNumber)]
    return { rows, weeks, entries, totals: collectionTotals(entries, { ...range, end: cutoff }) }
  }, [month, reporter, settings, today, data.donations])
  const daily = model.rows.filter(row => row.kind === 'day')
  const groups = [...Map.groupBy(daily, row => row.week)]
  const monthly = model.rows.find(row => row.kind === 'month')?.kpi
  const overall = model.rows.find(row => row.kind === 'cumulative')?.kpi
  const monthName = monthLabel(month).split(' ')[0]
  const otherCollections = model.entries.some(entry => entry.status === 'Recorded' && entry.cents !== null && !isCafeDonation(entry))
  const donationWeek = ([week, weekDates]: (typeof model.weeks)[number]) =>
    <DonationWeek key={week} week={week} weekDates={weekDates} entries={model.entries} closed={day => !!reporter.closed(day)}/>
  return <>
    <div className="worksheet-toolbar no-print">
      <label>Month <input type="month" value={month} onChange={event => event.target.value && setMonth(event.target.value)}/></label>
      <Button onClick={() => go('cafe', month + '-01')}>Record donation</Button>
      <Button onClick={() => {
        const style = document.createElement('style')
        style.textContent = '@page { size: A3 landscape; margin: 8mm }'
        document.head.append(style)
        window.print()
        style.remove()
      }}>Print</Button>
    </div>
    <div className="worksheet-scroll" tabIndex={0} aria-label="Monthly worksheet">
      <div className="worksheet">
        <table className="worksheet-kpis" aria-label={monthLabel(month) + ' attendance'}>
          <thead><tr>{['Month', 'Week', 'Date', ...headings].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>
            {groups.map(([week, rows], group) => <Fragment key={week}>{rows.map((row, index) => {
              const closure = row.date && reporter.closed(row.date)
              return <tr key={row.date}>
                {group === 0 && index === 0 && <th className="worksheet-month" rowSpan={daily.length} scope="rowgroup">{monthName}</th>}
                {index === 0 && <th className="worksheet-week-number" rowSpan={rows.length}>{week}</th>}
                <td className="worksheet-date">{row.date && (row.kpi && row.status.startsWith('Imported') ? <button type="button" onClick={() => go('daily', row.date)}>{worksheetDate(row.date)}</button> : worksheetDate(row.date))}</td>
                {closure && !row.kpi ? <><td className="worksheet-closure" colSpan={10}>{(closure.type === 'Work From Home' ? 'WFH' : closure.type).toUpperCase()}{closure.description && ' : ' + closure.description.toUpperCase()}</td><td/><td/><td/></> :
                  metrics.map(([key]) => <td key={key}>{row.kpi ? dailyValue(row.kpi, key) : ''}</td>)}
              </tr>
            })}</Fragment>)}
            <tr className="worksheet-total"><td colSpan={2}/><th scope="row">{monthName.toUpperCase()} TOTAL:</th>{metrics.map(([key]) => <td key={key}>{monthly && (metricCount(monthly, key) ?? 'N/A')}</td>)}</tr>
            <tr className="worksheet-percentages"><td colSpan={6}/>{rateMetrics.map(key => <td key={key}>{monthly && (monthly.rates[key] === null ? 'N/A' : (monthly.rates[key] * 100).toFixed(2) + '%')}</td>)}<td colSpan={5}/></tr>
            <tr className="worksheet-total"><td colSpan={2}/><th scope="row">OVERALL TOTAL:</th>{metrics.map(([key]) => <td key={key}>{overall && (metricCount(overall, key) ?? 'N/A')}</td>)}</tr>
          </tbody>
        </table>
        <section className="worksheet-donations" aria-label="Donations by week">
          <h2>{settings.programme} BB Donations ({monthName})</h2>
          <div className="worksheet-donation-grid">
            <div>{model.weeks.slice(0, 2).map(donationWeek)}
              <div className="worksheet-donation-total"><strong>Total {otherCollections ? 'Collections' : 'Donations'} for the month of {monthName}</strong><b>{currency(model.totals.combined)}</b></div>
              {otherCollections && <p className="worksheet-donation-note">Cafe donations {currency(model.totals.donation)}</p>}
            </div>
            <div>{model.weeks.slice(2).map(donationWeek)}</div>
          </div>
        </section>
      </div>
    </div>
  </>
}

