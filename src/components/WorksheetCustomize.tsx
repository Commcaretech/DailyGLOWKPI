import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button, ErrorText, Field, Modal } from './ui'
import { inRange, shortDate, type Range } from '../lib/dates'
import { metrics, norm } from '../lib/kpi'
import { day } from '../lib/model'
import { worksheetMetrics, type WorksheetLayout } from '../lib/worksheet-layout'

export function WorksheetCustomize({ value, range, close, save }: {
  value: WorksheetLayout; range: Range; close: () => void; save: (layout: WorksheetLayout) => Promise<void>
}) {
  const [draft, setDraft] = useState(value)
  const [extra, setExtra] = useState('')
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function addDate() {
    if (!day.safeParse(extra).success || !inRange(extra, range)) {
      setError('Choose a date in the displayed month.')
      return
    }
    if (draft.extraDates.includes(extra)) {
      setError('That date is already listed.')
      return
    }
    setDraft({ ...draft, extraDates: [...draft.extraDates, extra].sort() })
    setExtra('')
    setError('')
  }

  function addColumn() {
    const name = label.trim()
    if (!name || [...metrics.map(([, title]) => title), ...draft.custom.map(column => column.label), 'Date'].some(title => norm(title) === norm(name))) {
      setError('Enter a unique column name.')
      return
    }
    setDraft({ ...draft, custom: [...draft.custom, { id: crypto.randomUUID(), label: name, values: {} }] })
    setLabel('')
    setError('')
  }

  return <Modal title="Customize summary" close={close}>
    <div className="worksheet-customize">
      <fieldset><legend>Reporting dates</legend>
        <label className="check"><input type="checkbox" checked={draft.allDates} onChange={event => setDraft({ ...draft, allDates: event.target.checked })}/> Show every date in the month</label>
        <div className="actions wrap"><Field label="Extra reporting date"><input type="date" min={range.start} max={range.end} value={extra} onChange={event => setExtra(event.target.value)}/></Field>
          <Button disabled={!extra} onClick={addDate}><Plus size={16}/> Add date</Button>
        </div>
        {draft.extraDates.filter(date => inRange(date, range)).map(date => <div className="worksheet-option-row" key={date}>
          <span>{shortDate(date)}</span><Button variant="quiet" aria-label={'Remove ' + shortDate(date)} onClick={() => setDraft({ ...draft, extraDates: draft.extraDates.filter(key => key !== date) })}><Trash2 size={15}/></Button>
        </div>)}
      </fieldset>
      <fieldset><legend>Reporting columns</legend>
        <div className="worksheet-column-options">{metrics.map(([key, title]) => <label key={key} className="check"><input type="checkbox" checked={draft.columns.includes(key)} onChange={event => {
          setDraft({ ...draft, columns: event.target.checked ? [...draft.columns, key] : draft.columns.filter(column => column !== key) })
        }}/>{title}</label>)}</div>
        <Button variant="quiet" onClick={() => setDraft({ ...draft, columns: worksheetMetrics })}>Show all reporting columns</Button>
      </fieldset>
      <fieldset><legend>Custom columns</legend>
        <p className="muted">Add a text column and enter a value for each date on the summary.</p>
        <div className="actions wrap"><Field label="New column name"><input maxLength={36} value={label} onChange={event => setLabel(event.target.value)} placeholder="e.g. Event notes"/></Field>
          <Button disabled={!label.trim()} onClick={addColumn}><Plus size={16}/> Add column</Button>
        </div>
        {draft.custom.map(column => <div className="worksheet-option-row" key={column.id}>
          <span>{column.label}</span><Button variant="quiet" aria-label={'Remove ' + column.label} onClick={() => {
            if (Object.keys(column.values).length && !window.confirm('Remove this column and its entries from all months? This takes effect when you save the layout.')) return
            setDraft({ ...draft, custom: draft.custom.filter(item => item.id !== column.id) })
          }}><Trash2 size={15}/></Button>
        </div>)}
      </fieldset>
      <ErrorText>{error}</ErrorText>
      <div className="actions"><Button variant="primary" disabled={saving} onClick={async () => {
        setSaving(true)
        setError('')
        try { await save(draft); close() } catch { setError('Could not save the layout. Try again.') } finally { setSaving(false) }
      }}>Save layout</Button><Button disabled={saving} onClick={close}>Cancel</Button></div>
    </div>
  </Modal>
}

