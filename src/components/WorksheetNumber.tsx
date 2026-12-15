import { useRef, useState } from 'react'

export function WorksheetNumber({ label, text, decimal = false, manual = false, save, reportError }: {
  label: string; text: string; decimal?: boolean; manual?: boolean;
  save: (value: string) => Promise<void>; reportError: (message: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const cancel = useRef(false)
  return <input className={'worksheet-number' + (decimal ? ' worksheet-currency' : '') + (manual ? ' worksheet-manual' : '')}
    aria-label={label} title={manual ? 'Manually adjusted. Clear the cell to restore the calculated count.' : label}
    inputMode={decimal ? 'decimal' : 'numeric'} size={Math.max(decimal ? 7 : 3, text.length)} value={draft ?? text} readOnly={saving}
    onFocus={event => {
      cancel.current = false
      event.currentTarget.select()
    }}
    onChange={event => setDraft(event.target.value)}
    onKeyDown={event => {
      if (event.key === 'Escape') cancel.current = true
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault()
        event.currentTarget.blur()
      }
    }}
    onBlur={async event => {
      const value = event.currentTarget.value
      if (cancel.current || value === text || saving) { setDraft(null); return }
      reportError('')
      setSaving(true)
      try { await save(value) } catch (cause) {
        reportError(cause instanceof Error ? cause.message : 'Could not save this edit.')
      } finally {
        setDraft(null)
        setSaving(false)
      }
    }}/>
}

