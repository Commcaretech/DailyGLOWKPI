import { useState } from 'react'
import { useApp } from '../context'
import { Button, Empty, ErrorText, Field, Modal, Panel, Table } from '../components/ui'
import { currency, dates, inRange, monday, monthEnd, monthStart, rangeLabel, shortDate, weekday } from '../lib/dates'
import { donation, statuses, type Donation } from '../lib/model'
import { collectionTotals, cumulativeRange, earlier } from '../lib/reporting'

export default function CafeDonationsPage() {
  const { db, data, settings, reporter, latest, today, go, notify } = useApp()
  const [month, setMonth] = useState((latest || today).slice(0, 7))
  const [date, setDate] = useState(latest || today)
  const [form, setForm] = useState<Donation | null>(null)
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const range = { start: monthStart(month), end: monthEnd(month) }
  const cutoff = earlier(today, range.end)
  const periods = [
    ['Daily', { start: date, end: date }], ['Week to date', { start: monday(date), end: date }], ['Monthly', { start: range.start, end: cutoff }], ['Cumulative', cumulativeRange(settings, today)],
  ] as const
  const entries = data.donations.filter(row => inRange(row.date, range)).sort((a, b) => a.date.localeCompare(b.date))
  const allDays = [...dates(range)].filter(day => day <= today && (settings.workingDays.includes(weekday(day)) || entries.some(row => row.date === day)))
  const open = (day: string, entry?: Donation) => {
    setError('')
    setForm(entry || { id: crypto.randomUUID(), date: day, cents: null, status: 'Recorded', notes: '', category: 'Cafe donation' })
    setAmount(entry?.cents == null ? '' : (entry.cents / 100).toFixed(2))
  }
  async function save() {
    if (!form) return
    const cents = form.status === 'Recorded' && /^\d+(\.\d{1,2})?$/.test(amount.trim()) ? Math.round(Number(amount) * 100) : null
    const result = donation.safeParse({ ...form, category: form.category.trim(), cents })
    if (!result.success || (cents !== null && !Number.isSafeInteger(cents))) { setError('Enter a collection category, valid date and an amount with up to two decimal places for recorded collections.'); return }
    try { await db.donations.put(result.data); setForm(null); notify('Collection saved.') } catch { setError('Unable to save this collection.') }
  }
  return <>
    <Panel title="Courtyard Cafe participation" aside={<Button variant="primary" onClick={() => go('import')}>Import cafe attendance</Button>}>
      <div className="form-grid"><Field label="Activity date"><input type="date" max={today} value={date} onChange={e => { if (e.target.value) { setDate(e.target.value); setMonth(e.target.value.slice(0, 7)) } }}/></Field><Field label="Donation tracking month"><input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)}/></Field></div>
      <Table headers={['Period', 'Dates', 'Distinct cafe participants', 'Attendance entries', 'Cafe donations', 'All collections', 'Untracked days']} rows={periods.map(([label, period]) => {
        const kpi = reporter.nullable(period)
        const totals = collectionTotals(data.donations, period)
        const trackedDays = new Set(data.donations.filter(d => d.category.toLowerCase() === 'cafe donation').map(d => d.date))
        const untracked = new Set(data.donations.filter(d => inRange(d.date, period) && (d.status === 'Did Not Keep Track' || d.status === 'Not Yet Recorded')).map(d => d.date))
        for (const day of dates(period)) {
          if (settings.workingDays.includes(weekday(day)) && !reporter.closed(day) && !trackedDays.has(day)) untracked.add(day)
        }
        return [label, rangeLabel(period), kpi?.activityCount('Courtyard Cafe', 'distinct'), kpi ? kpi.activities.get('Courtyard Cafe')?.entries ?? 0 : null, currency(totals.donation), currency(totals.combined), untracked.size]
      })}/>
      <p className="muted">The combined total includes deposits and other collections. A dash means no amount was recorded.</p>
    </Panel>
    <Panel title="Donation tracker" aside={<Button variant="primary" onClick={() => open(date)}>Add collection</Button>}>
      {!allDays.length && <Empty>No elapsed working days in this month.</Empty>}
      {[...Map.groupBy(allDays, monday)].map(([week, days]) => {
        const total = collectionTotals(entries, { start: days[0], end: days.at(-1)! })
        return <section className="week-block" key={week}><h3>Week of {shortDate(week)} <small>{currency(total.donation)} cafe donations</small></h3>
          <Table headers={['Day', 'Date', 'Amount (SGD)', 'Collection category', 'Tracking status', 'Notes', 'Actions']} rows={days.flatMap(day => {
            const saved = entries.filter(row => row.date === day)
            const weekdayName = new Intl.DateTimeFormat('en-SG', { weekday: 'short', timeZone: 'UTC' }).format(new Date(day))
            return saved.length ? saved.map(row => [weekdayName, shortDate(day), currency(row.cents), row.category, row.status, row.notes, <span className="actions"><Button onClick={() => open(day, row)}>Edit</Button><Button variant="quiet" onClick={() => open(day)}>Add</Button></span>]) : [[weekdayName, shortDate(day), '—', 'Cafe donation', reporter.closed(day)?.type === 'Centre Closed' || reporter.closed(day)?.type === 'Public Holiday' ? 'Centre Closed' : 'Not Yet Recorded', '', <Button onClick={() => open(day)}>Add</Button>]]
          })}/>
        </section>
      })}
    </Panel>
    {form && <Modal title="Collection entry" close={() => setForm(null)}>
      <div className="form-grid"><Field label="Date"><input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></Field>
        <Field label="Collection category"><input list="collection-categories" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}/></Field><datalist id="collection-categories">{['Cafe donation', 'Outing deposit', 'Special collection', 'Other collection'].map(c => <option key={c}>{c}</option>)}</datalist>
        <Field label="Tracking status"><select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as Donation['status'] })}>{statuses.map(status => <option key={status}>{status}</option>)}</select></Field>
        <Field label="Amount (SGD)"><input inputMode="decimal" value={amount} disabled={form.status !== 'Recorded'} onChange={e => setAmount(e.target.value)} placeholder="0.00"/></Field>
      </div><Field label="Notes"><textarea rows={3} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}/></Field>
      <ErrorText>{error}</ErrorText><div className="actions"><Button variant="primary" onClick={() => void save()}>Save collection</Button>{data.donations.some(row => row.id === form.id) && <Button variant="danger" onClick={async () => {
        if (!window.confirm('Delete this collection entry?')) return
        try { await db.donations.delete(form.id); setForm(null); notify('Collection deleted.') } catch { setError('Unable to delete the collection.') }
      }}>Delete</Button>}</div>
    </Modal>}
  </>
}

