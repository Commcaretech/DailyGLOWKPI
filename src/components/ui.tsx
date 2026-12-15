import { useEffect, useRef, useState, type ReactNode, type ComponentProps } from 'react'
import { ArrowLeft, ArrowRight, CircleAlert, Inbox, X } from 'lucide-react'
import { metric, metricCount, metrics, type KPIs } from '../lib/kpi'
import type { Settings } from '../lib/model'

export function Button({ variant = 'secondary', className = '', ...props }: ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'danger' | 'quiet' }) {
  return <button type="button" {...props} className={'button ' + variant + ' ' + className}/>
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}
export function Panel({ title, aside, children, className = '' }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={'panel ' + className}>{title && <div className="panel-title"><h2>{title}</h2>{aside}</div>}{children}</section>
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty"><Inbox size={24} aria-hidden="true"/><p>{children}</p></div>
}
export function ErrorText({ children }: { children: ReactNode }) {
  return children ? <p className="error" role="alert"><CircleAlert size={17}/>{children}</p> : null
}
export function Table({ headers, rows, styles, sticky = false, className = '' }: { headers: string[]; rows: ReactNode[][]; styles?: string[]; sticky?: boolean; className?: string }) {
  return <div className={'table-scroll' + (sticky ? ' sticky' : '') + (className ? ' ' + className : '')} tabIndex={0} aria-label={headers.join(', ')}><table><thead><tr>{headers.map((h, i) => <th scope="col" key={i}>{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i} className={styles?.[i]}>{row.map((cell, j) => <td key={j}>{cell ?? '—'}</td>)}</tr>)}</tbody></table></div>
}
export function Paging({ count, page, setPage, size = 30 }: { count: number; page: number; setPage: (p: number) => void; size?: number }) {
  if (count <= size) return null
  return <div className="paging"><span>{(page - 1) * size + 1}–{Math.min(page * size, count)} of {count.toLocaleString()}</span><Button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ArrowLeft size={15}/></Button><Button aria-label="Next page" disabled={page * size >= count} onClick={() => setPage(page + 1)}><ArrowRight size={15}/></Button></div>
}
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} onCancel={close} aria-label={title}><header><h2>{title}</h2><Button aria-label="Close dialog" variant="quiet" onClick={close}><X size={18}/></Button></header><div className="dialog-content">{children}</div></dialog>
}
export function StatGrid({ kpi, display = 'Both', limit = 10, previous }: { kpi: KPIs | null; display?: Settings['display']; limit?: number; previous?: KPIs | null }) {
  return <div className={'stat-grid ' + (limit === 3 ? 'three' : '')}>{metrics.slice(0, limit).map(([key, label]) => {
    const value = metricCount(kpi, key)
    const baseline = metricCount(previous ?? null, key)
    const diff = value !== null && baseline !== null ? value - baseline : null
    const rate = kpi?.rates[key as keyof KPIs['rates']]
    return <article key={key} className="stat"><span>{label}</span><strong>{metric(kpi, key, display === 'Both' ? 'Count' : display)}</strong>
      {display === 'Both' && rate !== undefined && <small>{rate === null ? 'N/A' : (rate * 100).toLocaleString('en-SG', { maximumFractionDigits: 1 }) + '% of unique seniors'}</small>}
      {diff !== null && <small>{diff > 0 ? '+' : ''}{diff} vs prior period</small>}
    </article>
  })}</div>
}
export function Search({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [input, setInput] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => onChange(input), 220)
    return () => clearTimeout(timer)
  }, [input, onChange])
  return <Field label={label}><input type="search" value={input} onChange={e => setInput(e.target.value)} placeholder={label}/></Field>
}

