import { useMemo, useState } from 'react'
import { useApp } from '../context'
import { Button, Empty, ErrorText, Field, Modal, Paging, Panel, Table } from '../components/ui'
import { rangeLabel, shortDate } from '../lib/dates'
import { fields, historical, type Field as SourceField, type Historical } from '../lib/model'
import { issuesFor, reconcile, type Issue } from '../lib/quality'
import { autoMap, headerIndex, labels, parseSource } from '../lib/imports'
import { memberKey } from '../lib/kpi'

export default function DataQualityPage() {
  const { reporter, records, data, range, today, settings, db, notify } = useApp()
  const [level, setLevel] = useState('All')
  const [showReviewed, setShowReviewed] = useState(false)
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Issue | null>(null)
  const [reason, setReason] = useState('')
  const [field, setField] = useState<SourceField>('isClient')
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [from, setFrom] = useState(range.start)
  const [to, setTo] = useState(range.end)
  const [list, setList] = useState<Historical | null>(null)
  const [pending, setPending] = useState<Historical | null>(null)
  const [listPage, setListPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const reviewed = useMemo(() => new Map(data.reviews.map(review => [review.id, review])), [data.reviews])
  const issues = useMemo(() => issuesFor(records, reporter, range, settings, today), [records, reporter, range, settings, today])
  const levels = ['High priority', 'Review required', 'Informational']
  const filtered = issues.filter(issue => (level === 'All' || issue.priority === level) && (showReviewed || !reviewed.has(issue.id)))
  const activeRecord = selected?.recordId ? records.find(row => row.id === selected.recordId) : null
  const matches = useMemo(() => list ? reconcile(list, reporter, new Map(data.mappings.map(m => [m.from, m.to]))) : [], [list, reporter, data.mappings])
  const currentPage = Math.max(1, Math.min(page, Math.ceil(filtered.length / 30)))
  async function load(file: File) {
    setBusy(true); setError('')
    try {
      const source = await parseSource(file.name, await file.arrayBuffer())
      const grid = (source.sheets.find(sheet => sheet.name.toLowerCase() === 'export') || source.sheets[0]).grid
      const index = headerIndex(grid)
      const map = autoMap(grid[index] ?? [])
      if (map.memberId === undefined && map.memberName === undefined) throw new Error('The historical list requires a Member ID or Name column.')
      const rows = grid.slice(index + 1).flatMap(row => {
        const key = memberKey({ memberId: row[map.memberId ?? -1], memberName: row[map.memberName ?? -1] })
        return key ? [{ key, ib: row[map.isClient ?? -1] || '', gender: row[map.gender ?? -1] || '', aap: row[map.aapCount ?? -1] || '' }] : []
      })
      if (!rows.length || from > to) throw new Error('Choose a valid period and a list with member rows.')
      setPending(historical.parse({ id: crypto.randomUUID(), start: from, end: to, file: file.name, rows }))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not read list.') }
    finally { setBusy(false) }
  }
  async function resolve(correct: boolean) {
    if (!selected || !reason.trim()) { setError('Enter a review or correction reason.'); return }
    try {
      const at = new Date().toISOString()
      await db.transaction('rw', db.attendance, db.reviews, db.corrections, async () => {
        if (correct && activeRecord) {
          const original = await db.attendance.get(activeRecord.id)
          if (!original) throw new Error('Source attendance no longer exists.')
          await db.corrections.add({ id: crypto.randomUUID(), recordId: original.id, field, original: original.values[field] || '', value: value.trim(), at, reason: reason.trim() })
        }
        await db.reviews.put({ id: selected.id, note: reason.trim(), at })
      })
      setSelected(null); notify(correct ? 'Correction saved. Reports recalculated.' : 'Issue marked reviewed.')
    } catch { setError('Unable to save the review.') }
  }
  return <>
    <Panel title="Validation and reconciliation" aside={<span className="tag">{rangeLabel(range)}</span>}>
      <div className="stat-grid three">{levels.map(label => <article key={label} className="stat"><span>{label}</span><strong>{issues.filter(i => i.priority === label && !reviewed.has(i.id)).length}</strong></article>)}</div>
      <div className="actions wrap"><Field label="Priority"><select value={level} onChange={e => { setLevel(e.target.value); setPage(1) }}><option>All</option>{levels.map(label => <option key={label}>{label}</option>)}</select></Field><label className="check"><input type="checkbox" checked={showReviewed} onChange={e => { setShowReviewed(e.target.checked); setPage(1) }}/> Include reviewed issues</label></div>
      {filtered.length ? <Table headers={['Priority', 'Issue', 'Date', 'Detail', 'Review status', 'Action']} rows={filtered.slice((currentPage - 1) * 30, currentPage * 30).map(issue => [
        issue.priority, issue.title, shortDate(issue.date), issue.detail, reviewed.has(issue.id) ? 'Reviewed' : 'Open', <Button onClick={() => { setSelected(issue); setReason(reviewed.get(issue.id)?.note ?? ''); setField('isClient'); setValue(records.find(row => row.id === issue.recordId)?.values.isClient ?? ''); setError('') }}>Review</Button>,
      ])}/> : <Empty>No issues match this period and filter.</Empty>}
      <Paging count={filtered.length} page={currentPage} setPage={setPage}/>
      <p className="muted">Identical worksheet imports are blocked during save. Similar attendance rows remain visible for staff review.</p>
    </Panel>
    <Panel title="Historical unique senior lists">
      <p className="muted">Compare historical member lists with attendance. Aggregate historical totals lack the member-level detail needed for deduplication. Comparison lists stay outside attendance KPIs.</p>
      <div className="form-grid"><Field label="List period start"><input type="date" value={from} onChange={e => setFrom(e.target.value)}/></Field><Field label="List period end"><input type="date" value={to} onChange={e => setTo(e.target.value)}/></Field>
        <Field label="Historical XLSX or CSV"><input type="file" accept=".xlsx,.csv" disabled={busy} onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = '' }}/></Field></div>
      <ErrorText>{!selected ? error : ''}</ErrorText>
      {pending && <div className="notice"><p>{pending.file} · {pending.rows.length} member rows · {rangeLabel(pending)}</p><div className="actions"><Button variant="primary" onClick={async () => {
        try { await db.historical.add(pending); setList(pending); setPending(null); setListPage(1); notify('Historical list saved for comparison.') } catch { setError('Unable to save comparison list.') }
      }}>Save comparison list</Button><Button onClick={() => setPending(null)}>Cancel</Button></div></div>}
      {data.historical.length > 0 && <Table headers={['Source', 'Reporting period', 'Rows', 'Actions']} rows={data.historical.map(item => [item.file, rangeLabel(item), item.rows.length, <div className="actions"><Button onClick={() => { setList(item); setListPage(1) }}>Compare</Button><Button variant="danger" onClick={async () => {
        if (!window.confirm('Delete this comparison list?')) return
        try { await db.historical.delete(item.id); if (list?.id === item.id) setList(null) } catch { setError('Unable to delete list.') }
      }}>Delete</Button></div>])}/>}
      {list && <><h3>{list.file}</h3><p className="muted">{[...Map.groupBy(matches, m => m.result)].map(([label, group]) => label + ' (' + group.length + ')').join(' · ')}</p>
        <Table headers={['Member identifier', 'Reconciliation result']} rows={matches.slice((listPage - 1) * 30, listPage * 30).map(m => [m.key, m.result])}/><Paging count={matches.length} page={listPage} setPage={setListPage}/></>}
    </Panel>
    <Panel title="Correction history">{data.corrections.length ? <Table headers={['Field', 'Original value', 'Correction', 'Reason', 'Saved']} rows={data.corrections.slice(-30).reverse().map(c => [labels[c.field], c.original, c.value, c.reason, c.at.slice(0, 10)])}/> : <Empty>Attendance corrections will appear here.</Empty>}</Panel>
    {selected && <Modal title={selected.title} close={() => setSelected(null)}>
      <p>{selected.detail}</p>
      {activeRecord && <div className="form-grid"><Field label="Source field"><select value={field} onChange={e => { const key = e.target.value as SourceField; setField(key); setValue(activeRecord.values[key] ?? '') }}>{fields.map(key => <option key={key} value={key}>{labels[key]}</option>)}</select></Field><Field label="Corrected value"><input value={value} onChange={e => setValue(e.target.value)}/></Field></div>}
      <Field label="Review or correction reason"><textarea rows={3} value={reason} onChange={e => setReason(e.target.value)}/></Field><ErrorText>{error}</ErrorText>
      <div className="actions wrap"><Button onClick={() => void resolve(false)}>Mark reviewed</Button>{activeRecord && <Button variant="primary" onClick={() => void resolve(true)}>Save separate correction</Button>}</div>
    </Modal>}
  </>
}

