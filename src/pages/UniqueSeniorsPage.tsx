import { useMemo, useState } from 'react'
import { useApp } from '../context'
import { Button, Empty, ErrorText, Field, Modal, Paging, Panel, Search, StatGrid, Table } from '../components/ui'
import { inRange, monday, monthStart, rangeLabel, shortDate } from '../lib/dates'
import { memberKey, norm, pct, percent } from '../lib/kpi'
import { cumulativeRange } from '../lib/reporting'
import { xlsx } from '../lib/exports'

const tabs = ['Daily', 'Weekly', 'Monthly', 'Cumulative', 'Member History'] as const
export default function UniqueSeniorsPage() {
  const { reporter, settings, range: globalRange, latest, today, data, db, notify, records } = useApp()
  const [tab, setTab] = useState<typeof tabs[number]>('Cumulative')
  const [date, setDate] = useState(latest || today)
  const [query, setQuery] = useState('')
  const [ib, setIb] = useState('')
  const [gender, setGender] = useState('')
  const [race, setRace] = useState('')
  const [inactive, setInactive] = useState('')
  const [programme, setProgramme] = useState('')
  const [conflict, setConflict] = useState(false)
  const [page, setPage] = useState(1)
  const [historyPage, setHistoryPage] = useState(1)
  const [selected, setSelected] = useState('')
  const [mappingFrom, setMappingFrom] = useState('')
  const [mappingTo, setMappingTo] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const range = useMemo(() => tab === 'Cumulative' ? cumulativeRange(settings, today) : tab === 'Member History' ? globalRange : { start: tab === 'Monthly' ? monthStart(date) : tab === 'Weekly' ? monday(date) : date, end: date }, [tab, date, settings, today, globalRange])
  const kpi = useMemo(() => reporter.nullable(range), [reporter, range])
  const members = useMemo(() => (kpi?.members ?? []).filter(m =>
    (!query || norm(m.name + ' ' + m.id + ' ' + m.key).includes(norm(query))) && (!ib || (m.ib || 'Unknown') === ib)
    && (!gender || (m.gender || 'Unknown') === gender) && (!race || (m.race || 'Unknown') === race)
    && (!inactive || (m.inactive === null ? 'Unknown' : m.inactive ? 'Inactive' : 'Active') === inactive) && (!programme || m.programmes.has(programme))
    && (!conflict || m.statuses.size > 1 || m.genders.size > 1 || m.races.size > 1)), [kpi, query, ib, gender, race, inactive, programme, conflict])
  const history = useMemo(() => selected ? records.filter(row => row.key === selected) : [], [records, selected])
  const observed = useMemo(() => new Set(records.map(row => memberKey(row.values))), [records])
  const filter = (setter: (value: string) => void, value: string) => { setter(value); setPage(1) }
  async function mapMember() {
    const from = 'name:' + norm(mappingFrom.replace(/^name:/i, '')), to = 'id:' + norm(mappingTo.replace(/^id:/i, ''))
    if (!observed.has(from) || !observed.has(to) || !reason.trim()) { setError('Enter an observed name-only identity, an existing Member ID and a reason.'); return }
    if (!window.confirm('Link historical name-only records with this Member ID? All reporting periods will recalculate.')) return
    try {
      await db.mappings.put({ id: from, from, to, reason: reason.trim() }); setMappingFrom(''); setMappingTo(''); setReason(''); setError(''); notify('Member mapping saved.')
    } catch { setError('Unable to save this member mapping.') }
  }
  return <>
    <Panel title="Unique senior participation" aside={<span className="tag">Local member data</span>}>
      <div className="tabs">{tabs.map(label => <Button key={label} variant={tab === label ? 'primary' : 'quiet'} onClick={() => { setTab(label); setPage(1) }}>{label}</Button>)}</div>
      {tab !== 'Cumulative' && tab !== 'Member History' && <Field label="Report through date"><input type="date" max={today} value={date} onChange={e => e.target.value && filter(setDate, e.target.value)}/></Field>}
      <p className="muted">{rangeLabel(range)}{kpi && ' · Known race coverage ' + kpi.knownRace + '/' + kpi.unique + ' (' + percent(pct(kpi.knownRace, kpi.unique)) + ')'}</p>
      <StatGrid kpi={kpi} display={settings.display} limit={8}/>
    </Panel>
    <Panel title="Member directory" aside={<Button disabled={!members.length} onClick={async () => {
      if (!window.confirm('Export identifiable member data? Save it only to approved secure storage.')) return
      try { await xlsx([{ name: 'Unique Seniors', headers: ['Member ID', 'Member Name', 'IB status', 'Gender', 'Race', 'AAP'], rows: members.map(m => [m.id, m.name, m.ib, m.gender, m.race, m.highest]) }], 'glow-member-list') } catch { setError('Unable to export members.') }
    }}>Export identifiable list</Button>}>
      <div className="form-grid"><Search label="Search members" value={query} onChange={setQuery}/>
        {([['IB or OB', ib, setIb, ['IB', 'OB', 'Unknown']], ['Gender', gender, setGender, Object.keys(kpi?.genders ?? {})], ['Race', race, setRace, Object.keys(kpi?.races ?? {})], ['Inactivity', inactive, setInactive, ['Inactive', 'Active', 'Unknown']]] as const).map(([title, value, setter, options]) => <Field key={title} label={title}><select value={value} onChange={e => filter(setter, e.target.value)}><option value="">All</option>{options.map(option => <option key={option}>{option}</option>)}</select></Field>)}
        <Field label="Programme"><select value={programme} onChange={e => filter(setProgramme, e.target.value)}><option value="">All</option>{[...new Set(kpi?.members.flatMap(m => [...m.programmes]))].sort().map(name => <option key={name}>{name}</option>)}</select></Field>
      </div>
      <label className="check"><input type="checkbox" checked={conflict} onChange={e => { setConflict(e.target.checked); setPage(1) }}/> Show members with conflicts</label>
      {!members.length ? <Empty>No members match this reporting period and filters.</Empty> : <Table headers={['Member ID', 'Name', 'IB status', 'Gender', 'Race', 'Highest AAP', 'First seen', 'Last seen', 'Attendances', 'Programmes', 'Months', 'Inactivity', 'Quality flags']} rows={members.slice((Math.min(page, Math.ceil(members.length / 30)) - 1) * 30, Math.min(page, Math.ceil(members.length / 30)) * 30).map(m => [
        <Button variant="quiet" onClick={() => { setSelected(m.key); setHistoryPage(1) }}>{m.id || m.key}</Button>, m.name, m.ib || 'Unknown', m.gender || 'Unknown', m.race || 'Unknown', m.highest,
        shortDate(m.first), shortDate(m.last), m.attendances, m.programmes.size, [...m.months].join(', '), m.inactive === null ? 'Unknown' : m.inactive ? 'Inactive' : 'Active',
        [m.statuses.size > 1 ? 'IB/OB' : '', m.genders.size > 1 ? 'Gender' : '', m.races.size > 1 ? 'Race' : ''].filter(Boolean).join(', ') || '—',
      ])}/>}
      <Paging page={Math.max(1, Math.min(page, Math.ceil(members.length / 30)))} setPage={setPage} count={members.length}/>
    </Panel>
    <Panel title="Manual name-to-ID mapping"><p className="muted">Use verified identity information to link an older name-only record to a known Member ID.</p>
      <div className="form-grid"><Field label="Historical member name"><input value={mappingFrom} onChange={e => setMappingFrom(e.target.value)}/></Field><Field label="Verified Member ID"><input value={mappingTo} onChange={e => setMappingTo(e.target.value)}/></Field><Field label="Mapping reason"><input value={reason} onChange={e => setReason(e.target.value)}/></Field></div>
      <Button variant="primary" onClick={() => void mapMember()}>Save member mapping</Button><ErrorText>{error}</ErrorText>
      {data.mappings.length > 0 && <Table headers={['Historical identity', 'Mapped identity', 'Reason', 'Actions']} rows={data.mappings.map(m => [m.from, m.to, m.reason, <Button variant="danger" onClick={async () => {
        if (!window.confirm('Remove this identity mapping and recalculate reports?')) return
        try { await db.mappings.delete(m.id); notify('Mapping removed.') } catch { setError('Unable to remove the mapping.') }
      }}>Remove</Button>])}/>}
    </Panel>
    {selected && <Modal title={'Participation history · ' + selected} close={() => setSelected('')}>
      <Table headers={['Date', 'Activity', 'Category', 'Status', 'IB', 'AAP']} rows={history.slice((historyPage - 1) * 30, historyPage * 30).map(row => [shortDate(row.date), row.values.activityName, row.category, row.values.status, row.enrolled, row.count])}/>
      <Paging page={historyPage} setPage={setHistoryPage} count={history.length}/><p className="muted">{history.filter(row => inRange(row.date, range)).length} records within the selected period.</p>
    </Modal>}
  </>
}

