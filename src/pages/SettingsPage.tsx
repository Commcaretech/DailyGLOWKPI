import { useState } from 'react'
import { useApp } from '../context'
import { Button, ErrorText, Field, Modal, Panel, Table } from '../components/ui'
import { categories, closure, closureTypes, rule, settingsSchema, type Closure, type Rule, type Settings } from '../lib/model'
import { clearDB, createBackup, deleteRange, demo, restoreBackup, type Backup } from '../lib/db'
import { encryptBackup, readBackup } from '../lib/backup'
import { download, summarySheet, xlsx } from '../lib/exports'
import { parseDelimited } from '../lib/imports'
import { summaryRows } from '../lib/reporting'
import { norm } from '../lib/kpi'
import { shortDate } from '../lib/dates'
import { seedDemo } from '../lib/demo'
import { checkSync, downloadShared, readLastSyncedAt, uploadShared, type ServerSnapshot, type SyncStatus } from '../lib/sync'

export default function SettingsPage() {
  const app = useApp()
  const { db, data, settings, range, today, demoMode, reporter, notify } = app
  const [form, setForm] = useState(settings)
  const [races, setRaces] = useState(Object.entries(settings.raceMap).map(([from, to]) => from + '=' + to).join('\n'))
  const [ruleForm, setRule] = useState<Rule>({ id: '', pattern: '', category: 'Regular Programme', match: 'exact', enabled: true })
  const [closureForm, setClosure] = useState<Closure>({ id: '', date: today, type: 'Centre Closed', description: '' })
  const [calendar, setCalendar] = useState<Closure[] | null>(null)
  const [backup, setBackup] = useState<Backup | null>(null)
  const [password, setPassword] = useState('')
  const [storage, setStorage] = useState('')
  const [sync, setSync] = useState<{ status: SyncStatus; server: ServerSnapshot | null; hash: string } | null>(null)
  const [syncAt, setSyncAt] = useState(readLastSyncedAt())
  const syncLabel: Record<SyncStatus, string> = { unknown: 'Not checked yet', synced: 'Up to date with the shared workspace', behind: 'The shared workspace has newer records', ahead: 'This device has records not yet shared', conflict: 'Both copies changed — load the shared copy first, then save again', offline: 'Shared workspace unreachable', unavailable: 'Shared workspace unavailable' }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => setForm(current => ({ ...current, [key]: value }))
  const action = async (task: () => unknown, message?: string) => {
    setError(''); setBusy(true)
    try { await task(); if (message) notify(message) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to complete the action.') }
    finally { setBusy(false) }
  }
  async function saveSettings() {
    const values = races.split('\n').filter(line => line.trim()).map(line => line.split('=').map(value => value.trim()))
    if (values.some(pair => pair.length !== 2 || !pair[0] || !pair[1] || ['unknown', 'n/a', 'na', 'unspecified', 'not stated'].includes(norm(pair[0])))) throw new Error('Use one known source value=canonical race per line. Leave unknown values unmapped.')
    const raceMap = Object.fromEntries(values.map(([from, to]) => [norm(from), to]))
    const valid = settingsSchema.parse({ ...form, raceMap })
    if (!window.confirm('Save these settings? KPI configuration changes recalculate historical reports.')) return
    await db.options.put({ id: 'settings', value: valid }); notify('Settings saved.')
  }
  async function loadCalendar(file: File) {
    const grid = parseDelimited(await file.text())
    const head = grid[0].map(norm)
    const date = head.indexOf('date'), kind = head.indexOf('type'), description = head.indexOf('description')
    if (date < 0 || kind < 0) throw new Error('Calendar CSV requires Date and Type columns, with ISO dates and the listed exception types.')
    const rows = grid.slice(1).filter(row => row.some(Boolean)).map(row => closure.parse({ id: row[date], date: row[date], type: row[kind], description: row[description] || '' }))
    if (!rows.length || new Set(rows.map(row => row.date)).size !== rows.length) throw new Error('Use a calendar with unique exception dates.')
    setCalendar(rows)
  }
  return <>
    <Panel title="General">
      <div className="form-grid">{([['organisation', 'Organisation'], ['centre', 'Centre'], ['programme', 'Programme'], ['preparedBy', 'Default prepared by']] as const).map(([key, label]) => <Field key={key} label={label}><input value={form[key]} onChange={e => update(key, e.target.value)}/></Field>)}
        <Field label="Default reporting year"><input type="number" min={1900} max={9999} value={form.year} onChange={e => update('year', Number(e.target.value))}/></Field>
        <Field label="Default print format"><select value={form.format} onChange={e => update('format', e.target.value as Settings['format'])}><option>Landscape</option><option>Portrait</option></select></Field>
        <Field label="Cumulative start"><input type="date" value={form.cumulativeStart} onChange={e => update('cumulativeStart', e.target.value)}/></Field>
        <Field label="Cumulative end"><input type="date" value={form.cumulativeEnd} onChange={e => update('cumulativeEnd', e.target.value)}/></Field>
        <Field label="Time zone"><input readOnly value="Asia/Singapore"/></Field><Field label="Currency"><input readOnly value="SGD"/></Field>
      </div>
      <fieldset><legend>Scheduled working days</legend><div className="actions wrap">{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((name, i) => <label key={name} className="check"><input type="checkbox" checked={form.workingDays.includes(i)} onChange={e => update('workingDays', e.target.checked ? [...form.workingDays, i] : form.workingDays.filter(day => day !== i))}/>{name}</label>)}</div></fieldset>
    </Panel>
    <Panel title="KPI configuration">
      <p className="notice">Changes to these definitions recalculate historical reports.</p>
      <div className="form-grid"><Field label="Inactive AAP threshold"><input type="number" min={0} value={form.threshold} onChange={e => update('threshold', Number(e.target.value))}/></Field>
        <Field label="IB / OB source"><select value={form.boundary} onChange={e => update('boundary', e.target.value as Settings['boundary'])}><option value="isClient">Is Client</option><option value="withinBoundary">Within Boundary</option></select></Field>
        {(['assessmentMethod', 'cafeMethod'] as const).map((key, i) => <Field key={key} label={i === 0 ? 'Assessment counting method' : 'Cafe counting method'}><select value={form[key]} onChange={e => update(key, e.target.value as Settings[typeof key])}><option value="distinct">Distinct members in period</option><option value="daily">Sum of daily unique members</option></select></Field>)}
        <Field label="Percentage display"><select value={form.display} onChange={e => update('display', e.target.value as Settings['display'])}><option>Both</option><option>Count</option><option>Percentage</option></select></Field></div>
      <p className="muted">Yes maps to IB and No to OB. Inactivity uses each member’s highest valid AAP count in their latest observed calendar year within the period.</p>
      <Field label="Known race mappings (source value=canonical race)"><textarea rows={5} value={races} onChange={e => setRaces(e.target.value)}/></Field>
      <p className="muted">Canonical values other than Chinese count as minority. Leave blanks and unknown values unmapped.</p>
      <fieldset><legend>Categories included in programme KPIs</legend><div className="actions wrap">{categories.map(category => <label key={category} className="check"><input type="checkbox" checked={form.included.includes(category)} onChange={e => update('included', e.target.checked ? [...form.included, category] : form.included.filter(c => c !== category))}/>{category}</label>)}</div></fieldset>
      <Button variant="primary" disabled={busy} onClick={() => void action(saveSettings)}>Save reporting settings</Button>
    </Panel>
    <Panel title="Activity classification rules">
      <p className="muted">Saved rules run before default GLOW, SPPB, Tanita and cafe rules. Exact matches take priority over contains rules.</p>
      <div className="form-grid"><Field label="Activity pattern"><input value={ruleForm.pattern} onChange={e => setRule({ ...ruleForm, pattern: e.target.value })}/></Field>
        <Field label="Match type"><select value={ruleForm.match} onChange={e => setRule({ ...ruleForm, match: e.target.value as Rule['match'] })}><option value="exact">Exact</option><option value="contains">Contains</option></select></Field>
        <Field label="Activity category"><select value={ruleForm.category} onChange={e => setRule({ ...ruleForm, category: e.target.value as Rule['category'] })}>{categories.map(category => <option key={category}>{category}</option>)}</select></Field></div>
      <label className="check"><input type="checkbox" checked={ruleForm.enabled} onChange={e => setRule({ ...ruleForm, enabled: e.target.checked })}/> Rule enabled</label>
      <Button variant="primary" disabled={busy || !ruleForm.pattern.trim()} onClick={() => void action(async () => {
        await db.rules.put(rule.parse({ ...ruleForm, id: ruleForm.id || crypto.randomUUID() }))
        setRule({ id: '', pattern: '', category: 'Regular Programme', match: 'exact', enabled: true })
      }, 'Classification rule saved.')}>Save classification rule</Button>
      {data.rules.length > 0 && <Table headers={['Pattern', 'Match', 'Category', 'Enabled', 'Actions']} rows={data.rules.map(item => [item.pattern, item.match, item.category, item.enabled ? 'Yes' : 'No', <div className="actions"><Button onClick={() => setRule(item)}>Edit</Button><Button variant="danger" onClick={() => window.confirm('Remove this rule and recalculate historical reports?') && void action(() => db.rules.delete(item.id), 'Rule removed.')}>Remove</Button></div>])}/>}
    </Panel>
    <Panel title="Closures and holidays">
      <p className="muted">Add verified exceptions. An optional end date repeats the exception weekly on the same weekday.</p>
      <div className="form-grid"><Field label="Start date"><input type="date" value={closureForm.date} onChange={e => setClosure({ ...closureForm, date: e.target.value })}/></Field>
        <Field label="Repeat weekly until"><input type="date" value={closureForm.until || ''} min={closureForm.date} onChange={e => setClosure({ ...closureForm, until: e.target.value || undefined })}/></Field>
        <Field label="Closure type"><select value={closureForm.type} onChange={e => setClosure({ ...closureForm, type: e.target.value as Closure['type'] })}>{closureTypes.map(type => <option key={type}>{type}</option>)}</select></Field>
        <Field label="Description"><input value={closureForm.description} onChange={e => setClosure({ ...closureForm, description: e.target.value })}/></Field></div>
      <Button variant="primary" disabled={busy} onClick={() => void action(async () => {
        if (closureForm.until && closureForm.until < closureForm.date) throw new Error('The repeat end must follow the start date.')
        await db.closures.put(closure.parse({ ...closureForm, id: closureForm.id || closureForm.date }))
        setClosure({ id: '', date: today, type: 'Centre Closed', description: '' })
      }, 'Date exception saved.')}>Save exception</Button>
      <Field label="Import verified holiday or closure CSV"><input type="file" accept=".csv" disabled={busy} onChange={e => { const file = e.target.files?.[0]; if (file) void action(() => loadCalendar(file)); e.target.value = '' }}/></Field>
      {calendar && <div className="notice"><p>{calendar.length} calendar dates ready to save. Matching manual date entries will be replaced.</p><div className="actions"><Button variant="primary" onClick={() => void action(async () => { await db.closures.bulkPut(calendar); setCalendar(null) }, 'Calendar imported.')}>Confirm calendar import</Button><Button onClick={() => setCalendar(null)}>Cancel</Button></div></div>}
      {data.closures.length > 0 && <Table headers={['Date', 'Type', 'Repeat until', 'Description', 'Actions']} rows={[...data.closures].sort((a, b) => a.date.localeCompare(b.date)).map(item => [shortDate(item.date), item.type, shortDate(item.until || ''), item.description, <div className="actions"><Button onClick={() => setClosure(item)}>Edit</Button><Button variant="danger" onClick={() => window.confirm('Remove this date exception?') && void action(() => db.closures.delete(item.id), 'Exception removed.')}>Remove</Button></div>])}/>}
    </Panel>
    <Panel title="Data management">
      <p className="muted">A backup includes all local records and settings for the active workspace. Use an encryption password of at least 12 characters or securely store the plain JSON file.</p>
      <Field label="Backup password"><input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)}/></Field>
      <div className="actions wrap"><Button variant="primary" disabled={busy} onClick={() => void action(async () => {
        if (!password && !window.confirm('Download an unencrypted backup containing identifiable records? Store it securely.')) return
        const value = await createBackup(db)
        const payload = password ? await encryptBackup(value, password) : JSON.stringify(value)
        download(payload, 'glow-' + today + (password ? '.glowbackup' : '.json.backup'), 'application/json')
        await db.options.put({ id: 'lastBackup', value: new Date().toISOString() }); notify('Backup downloaded.')
      })}>Create backup</Button>
      <Button onClick={() => void action(async () => {
        const result = await navigator.storage.estimate()
        setStorage('Origin storage estimate ' + Math.round((result.usage || 0) / 1024) + ' KB used of ' + Math.round((result.quota || 0) / 1024 / 1024) + ' MB available.')
      })}>View storage usage</Button><Button onClick={() => app.go('import')}>View import history</Button></div>
      {storage && <p className="muted">{storage}</p>}
      <Field label="Restore local backup"><input type="file" accept=".glowbackup,.backup,.json" disabled={busy} onChange={e => {
        const file = e.target.files?.[0]
        if (file) void action(async () => setBackup(await readBackup(await file.text(), password)))
        e.target.value = ''
      }}/></Field>
      <div className="actions wrap">
        <Button disabled={busy} onClick={() => void action(() => xlsx([summarySheet(summaryRows(reporter, range, today, settings), settings.display)], 'glow-aggregate'))}>Export selected aggregates</Button>
        <Button disabled={busy} onClick={() => {
          if (!window.confirm('Export identifiable attendance for the selected period? Save it to approved secure storage.')) return
          void action(() => xlsx([{ name: 'Attendance', headers: ['Activity date', 'Activity', 'Member ID', 'Name', 'Status', 'IB', 'Gender', 'Race', 'AAP'], rows: app.records.filter(row => row.date >= range.start && row.date <= range.end).map(row => [row.date, row.values.activityName || '', row.values.memberId || '', row.values.memberName || '', row.values.status || '', row.enrolled, row.sex, row.ethnicity, row.count]) }], 'glow-identifiable'))
        }}>Export identifiable records</Button>
        <Button variant="danger" disabled={busy || range.start > range.end} onClick={() => window.confirm('Delete attendance, donations and notes from ' + range.start + ' through ' + range.end + '?') && void action(() => deleteRange(db, range), 'Selected reporting period deleted.')}>Delete selected reporting period</Button>
        <Button variant="danger" disabled={busy} onClick={() => window.prompt('Type CLEAR to delete every record in this workspace.') === 'CLEAR' && void action(async () => { await clearDB(db); app.go('overview') }, 'Workspace data cleared.')}>Clear all application data</Button>
      </div>
    </Panel>
    <Panel title="Shared workspace (Neon)">
      <p className="muted">The shared copy lives in Neon so every staff device sees the same records. Saving here uploads this device&apos;s workspace; loading replaces it with the shared copy. If someone else saved first, your upload is refused instead of overwriting their work — load the shared copy, then save again.</p>
      {demoMode
        ? <p className="notice">Demo mode never syncs. Exit demo mode to use the shared workspace.</p>
        : <>
          <div className="actions wrap">
            <Button disabled={busy} onClick={() => void action(async () => { setSync(await checkSync(db)); setSyncAt(readLastSyncedAt()) }, 'Shared workspace checked.')}>Check shared workspace</Button>
            <Button variant="primary" disabled={busy || sync?.status === 'conflict'} onClick={() => void action(async () => { await uploadShared(db, settings.preparedBy || 'staff'); setSync(await checkSync(db)); setSyncAt(readLastSyncedAt()) }, 'Saved to the shared workspace.')}>Save to shared workspace</Button>
            <Button disabled={busy || !sync?.server || sync.server.empty} onClick={() => window.confirm('Replace this device\u2019s workspace with the shared copy? Unsaved local changes will be lost.') && void action(async () => { if (sync?.server) { await downloadShared(db, sync.server); setSync(await checkSync(db)); setSyncAt(readLastSyncedAt()) } }, 'Shared workspace loaded.')}>Load shared copy</Button>
          </div>
          {sync && <p className="muted">{syncLabel[sync.status]}{sync.server?.createdAt ? ' — shared copy saved ' + shortDate(sync.server.createdAt.slice(0, 10)) : ''}{syncAt ? ' — last synced ' + shortDate(syncAt.slice(0, 10)) : ''}</p>}
        </>}
    </Panel>
    <Panel title="Demo mode">
      <p className="muted">Demo figures come from fictional attendance in a dedicated browser database.</p>
      <div className="actions wrap">
        {demoMode ? <Button variant="primary" onClick={() => app.setDemo(false)}>Exit demo mode</Button> : <Button variant="primary" disabled={busy} onClick={() => void action(async () => { await seedDemo(); app.setDemo(true) })}>Load Demo Data</Button>}
        <Button variant="danger" disabled={busy} onClick={() => window.confirm('Clear the demo workspace?') && void action(async () => { await clearDB(demo); if (demoMode) app.setDemo(false) }, 'Demo data cleared.')}>Clear Demo Data</Button>
      </div>
    </Panel>
    <Panel title="Privacy and local storage"><p>Records stay in IndexedDB for this browser profile and site address. Browser storage clearing, device loss, private browsing and storage eviction can remove data. Export regular backups to approved secure storage.</p><p>IndexedDB data is neither automatically encrypted nor equivalent to PDPA compliance. Use organisational approval and approved device access controls before importing real attendance. Management exports include aggregate data and any prepared-by name or notes you enter.</p></Panel>
    {error && <div className="settings-error"><ErrorText>{error}</ErrorText><Button variant="quiet" onClick={() => setError('')}>Dismiss</Button></div>}
    {backup && <Modal title="Restore backup preview" close={() => setBackup(null)}>
      <p>Restoring replaces all records in the {demoMode ? 'demo' : 'production'} workspace.</p>
      <Table headers={['Records', 'Count']} rows={[['Attendance', backup.attendance.length], ['Imports', backup.batches.length], ['Donations', backup.donations.length], ['Closures', backup.closures.length], ['Member mappings', backup.mappings.length], ['Corrections', backup.corrections.length], ['Historical lists', backup.historical.length]]}/>
      <Button variant="danger" disabled={busy} onClick={() => void action(async () => {
        await restoreBackup(db, backup); setBackup(null); setPassword(''); app.go('overview')
      }, 'Backup restored.')}>Replace workspace with this backup</Button>
    </Modal>}
  </>
}

