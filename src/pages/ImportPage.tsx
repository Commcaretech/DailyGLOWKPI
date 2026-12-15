import { useMemo, useState } from 'react'
import { ArrowRight, Check, FileSpreadsheet, UploadCloud } from 'lucide-react'
import { useApp } from '../context'
import { Button, Empty, ErrorText, Field, Modal, Paging, Panel, StatGrid, Table } from '../components/ui'
import { autoMap, headerIndex, labels, prepare, type ColumnMap, type Source } from '../lib/imports'
import { saveImports, deleteBatch } from '../lib/db'
import { fields, type Batch, type Field as SourceField } from '../lib/model'
import { calculate, effective } from '../lib/kpi'
import { shortDate } from '../lib/dates'

type Draft = { source: Source; sheet: number; index: number; map: ColumnMap; date: string; group: boolean; groupColumn: number }
function start(source: Source, date = '', sheet = Math.max(0, source.sheets.findIndex(s => s.name.toLowerCase() === 'export'))): Draft {
  const grid = source.sheets[sheet].grid
  const index = headerIndex(grid)
  const map = autoMap(grid[index] ?? [])
  // Register Date is the activity date for CaritaHub exports: group by it automatically.
  return { source, sheet, index, map, date, group: map.registerDate !== undefined, groupColumn: map.registerDate ?? -1 }
}
async function scan(file: File) {
  const data = await file.arrayBuffer()
  const worker = new Worker(new URL('../workers/import.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise<Source>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<{ source?: Source; error?: string }>) => event.data.source ? resolve(event.data.source) : reject(new Error(event.data.error))
      worker.onerror = () => reject(new Error('The import worker could not read this file.'))
      worker.postMessage({ file: file.name, data }, [data])
    })
  } finally { worker.terminate() }
}
export default function ImportPage() {
  const app = useApp()
  const { db, settings, reporter, data } = app
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [active, setActive] = useState(0)
  const [paste, setPaste] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [choices, setChoices] = useState<Record<string, 'replace' | 'append'>>({})
  const [details, setDetails] = useState<Batch | null>(null)
  const [replacement, setReplacement] = useState('')
  const [saved, setSaved] = useState('')
  const [page, setPage] = useState(1)
  const [dragging, setDragging] = useState(false)
  const previews = useMemo(() => drafts.map(draft => prepare(draft.source.sheets[draft.sheet].grid, draft.index, draft.map, draft.date, draft.group, draft.groupColumn)), [drafts])
  const draft = drafts[active]
  const preview = previews[active]
  const affected = [...new Set(previews.flatMap(p => p.dates))].sort()
  const counts = Object.fromEntries(affected.map(date => [date, reporter.byDate.get(date)?.length ?? 0]))
  const missingChoice = affected.some(date => counts[date] && !choices[date])
  const plannedRows = useMemo(() => previews.flatMap((p, file) => p.rows.map(row => ({ ...row, id: file + ':' + row.id }))), [previews])
  const tracked = useMemo(() => {
    if (!plannedRows.length) return null
    const rows = effective(plannedRows, settings, data.rules, data.mappings)
    return calculate(rows, { start: rows[0].date < rows.at(-1)!.date ? rows[0].date : rows.at(-1)!.date, end: rows.at(-1)!.date }, settings)
  }, [plannedRows, settings, data.rules, data.mappings])
  const history = [...data.batches].sort((a, b) => b.at.localeCompare(a.at))
  const identicalSources = history.filter(batch => batch.status === 'Saved' && drafts.some(d => d.source.fingerprint === batch.fingerprint))
  const currentGrid = draft?.source.sheets[draft.sheet].grid
  const headers = currentGrid?.[draft.index] ?? []
  const update = (change: Partial<Draft>) => setDrafts(rows => rows.map((row, index) => index === active ? { ...row, ...change } : row))
  async function load(files: File[]) {
    if (!files.length || busy) return
    setBusy(true); setError(''); setSaved('')
    const next: Draft[] = [], errors: string[] = []
    for (const file of files) {
      try { next.push(start(await scan(file), replacement || '')) }
      catch (cause) { errors.push(file.name + ' · ' + (cause instanceof Error ? cause.message : 'Unable to read file')) }
    }
    setDrafts(current => [...current, ...next])
    if (replacement && next.length) {
      setChoices(current => ({ ...current, [replacement]: 'replace' }))
      setReplacement('')
    }
    setError(errors.join(' • ')); setBusy(false)
  }
  async function save() {
    if (!drafts.length || previews.some(p => p.errors.length) || missingChoice) return
    setBusy(true); setError('')
    try {
      await saveImports(db, drafts.map((d, i) => ({ file: d.source.file, hash: d.source.fingerprint, sheet: d.source.sheets[d.sheet].name, mapping: d.map, rows: previews[i].rows })), choices, counts)
      setSaved(affected.at(-1) || ''); setDrafts([]); setChoices({}); setActive(0)
      app.notify('Attendance saved. Reports are up to date.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Import failed.') }
    finally { setBusy(false) }
  }
  return <>
    {saved && <Panel title="Import saved"><div className="actions"><Button variant="primary" onClick={() => app.go('daily', saved)}>View Daily Report <ArrowRight size={15}/></Button><Button onClick={() => app.go('monthly', saved)}>View Monthly Summary</Button><Button onClick={() => { setSaved(''); document.getElementById('file-upload')?.focus() }}>Import another file</Button></div></Panel>}
    <Panel title="1. Upload attendance" aside={<span className="tag">Local processing</span>}>
      {replacement && <p className="notice">Replacement selected for {shortDate(replacement)}. Upload the corrected export to review it.</p>}
      <label className={'dropzone' + (dragging ? ' dragging' : '')} onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); void load(Array.from(e.dataTransfer.files)) }}>
        <UploadCloud size={30}/><strong>{busy ? 'Processing attendance…' : 'Drop CaritaHub exports here'}</strong><span>Choose one or more XLSX or CSV files</span>
        <input id="file-upload" type="file" multiple accept=".xlsx,.csv" disabled={busy} onChange={e => { void load(Array.from(e.target.files ?? [])); e.target.value = '' }}/>
      </label>
      <details className="inset"><summary>Paste from Excel</summary><Field label="Include the column headers"><textarea rows={4} value={paste} onChange={e => setPaste(e.target.value)}/></Field><Button disabled={!paste.trim() || busy} onClick={() => { void load([new File([paste], 'Clipboard.tsv')]); setPaste('') }}>Read pasted data</Button></details>
      <ErrorText>{error}</ErrorText>
    </Panel>
    {draft && <Panel title="2. Confirm worksheet and dates">
      <div className="actions wrap">{drafts.map((d, i) => <Button key={i} variant={i === active ? 'primary' : 'secondary'} onClick={() => setActive(i)}><FileSpreadsheet size={16}/>{d.source.file}</Button>)}<Button variant="quiet" onClick={() => { setDrafts(rows => rows.filter((_, i) => i !== active)); setActive(0) }}>Remove selected file</Button><Button variant="quiet" onClick={() => { setDrafts([]); setActive(0); setChoices({}); setReplacement(''); setError('') }}>Cancel import</Button></div>
      <div className="form-grid">
        <Field label="Worksheet"><select value={draft.sheet} onChange={e => update(start(draft.source, draft.date, Number(e.target.value)))}>{draft.source.sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select></Field>
        <Field label="Header row"><input type="number" min={1} max={currentGrid?.length ?? 1} value={draft.index + 1} onChange={e => { const index = Number(e.target.value) - 1; const map = autoMap(currentGrid?.[index] ?? []); update({ index, map, group: map.registerDate !== undefined, groupColumn: map.registerDate ?? -1 }) }}/></Field>
        {draft.group ? <Field label="Confirmed activity date column"><select value={draft.groupColumn} onChange={e => update({ groupColumn: Number(e.target.value) })}><option value={-1}>Select date column</option>{headers.map((h, i) => <option key={i} value={i}>{h || 'Column ' + (i + 1)}</option>)}</select></Field> : <Field label="Actual activity date"><input type="date" value={draft.date} onChange={e => update({ date: e.target.value })}/></Field>}
      </div>
      <label className="check"><input type="checkbox" checked={draft.group} onChange={e => update({ group: e.target.checked })}/> I confirm an exported column contains actual activity dates. Group by that column.</label>
      <p className="muted">Register Date detected {preview.register.length ? shortDate(preview.register[0]) + ' to ' + shortDate(preview.register.at(-1)!) : '—'} and used as the activity date automatically. Untick the box above only if this file needs one single activity date instead.</p>
    </Panel>}
    {draft && <Panel title="3. Review column mappings">
      <div className="form-grid">{fields.map(field => <Field key={field} label={labels[field]}><select value={draft.map[field] ?? ''} onChange={e => {
        const map = { ...draft.map }; if (e.target.value === '') delete map[field]; else map[field] = Number(e.target.value); update({ map })
      }}><option value="">Unmapped</option>{headers.map((h, i) => <option key={i} value={i}>{h || 'Column ' + (i + 1)}</option>)}</select></Field>)}</div>
      <p className="muted">Activity, status and a member ID or name column are required. Age and clinical fields are omitted.</p>
    </Panel>}
    {preview && <Panel title="4. Validate source records">
      <div className="actions wrap"><span className="tag">{preview.total} source rows</span><span className="tag">{preview.total - preview.excluded} attended</span><span className="tag">{preview.excluded} excluded</span><span className="tag">{preview.duplicate} possible duplicates</span></div>
      <ErrorText>{preview.errors.join(' ')}</ErrorText>
      {draft && preview.errors.some(e => e.includes('Confirm an activity date')) && draft.map.registerDate !== undefined && preview.register.length > 0 && <div className="actions wrap"><Button variant="primary" onClick={() => update({ group: true, groupColumn: draft.map.registerDate! })}>Use Register Date as the activity date</Button><span className="muted">Register Dates in this file run {shortDate(preview.register[0])} to {shortDate(preview.register.at(-1)!)}. Each row will be dated by its own Register Date.</span></div>}
      {preview.rows.length > 0 && <Table headers={['Row', 'Activity date', 'Programme', 'Member', 'Status']} rows={preview.rows.slice(0, 12).map(r => [r.row, r.date, r.values.activityName, r.values.memberId || r.values.memberName, r.values.status])}/>}
      {preview.issues.length > 0 && <details className="inset"><summary>Review validation issues ({preview.issues.length}{preview.issues.length === 200 ? '+' : ''})</summary><Table headers={['Source row', 'Issue']} rows={preview.issues.map(i => [i.row, i.message])}/></details>}
    </Panel>}
    {tracked && <Panel title="5. Preview imported KPIs">
      <StatGrid kpi={tracked} display={settings.display} limit={13}/>
      <p className="muted">Preview covers queued files. Saved totals also use retained records and earlier annual observations.</p>
    </Panel>}
    {draft && <Panel title="6. Confirm and save">
      {identicalSources.length > 0 && <p className="notice">An identical source file is already saved for {Array.from(new Set(identicalSources.map(batch => shortDate(batch.date)))).join(', ')}. Verify the date and worksheet before proceeding.</p>}
      {affected.filter(date => counts[date] > 0).map(date => <Field key={date} label={shortDate(date) + ' · ' + counts[date] + ' existing records'}><select value={choices[date] ?? ''} onChange={e => {
        const next = { ...choices }
        if (e.target.value) next[date] = e.target.value as 'replace' | 'append'; else delete next[date]
        setChoices(next)
      }}><option value="">Choose how to handle existing records</option><option value="replace">Replace all {counts[date]} records for this date</option><option value="append">Append additional records</option></select></Field>)}
      <Button variant="primary" disabled={busy || previews.some(p => p.errors.length) || missingChoice} onClick={() => void save()}><Check size={17}/>{busy ? 'Saving…' : 'Save attendance'}</Button>
      <ErrorText>{error}</ErrorText>
    </Panel>}
    <Panel title="Import history" aside={<span className="tag">{history.length} batches</span>}>
      {!history.length ? <Empty>Saved imports will appear here.</Empty> : <><Table headers={['Activity date', 'Source file', 'Imported at', 'Rows', 'Status', 'Actions']} rows={history.slice((page - 1) * 30, page * 30).map(b => [shortDate(b.date), b.file, new Date(b.at).toLocaleString('en-SG', { timeZone: 'Asia/Singapore' }), b.rows, b.status, <span className="actions"><Button onClick={() => setDetails(b)}>View details</Button>{b.status === 'Saved' && <Button onClick={() => { setReplacement(b.date); window.scrollTo({ top: 0 }); document.getElementById('file-upload')?.focus() }}>Replace</Button>}</span>])}/><Paging count={history.length} page={page} setPage={setPage}/></>}
    </Panel>
    {details && <Modal title="Import details" close={() => setDetails(null)}>
      <p>{details.file} · {details.sheet}</p><p>{shortDate(details.date)} · {details.rows} rows · {details.status}</p>
      <Table headers={['Mapped field', 'Source column']} rows={Object.entries(details.mapping).map(([key, col]) => [labels[key as SourceField], col + 1])}/>
      {details.status === 'Saved' && <Button variant="danger" onClick={async () => {
        if (!window.confirm('Delete all records in this saved batch? Daily and cumulative reports will recalculate.')) return
        try { await deleteBatch(db, details); setDetails(null); app.notify('Import deleted.') } catch { setError('Unable to delete the import.') }
      }}>Delete saved batch</Button>}
    </Modal>}
  </>
}

