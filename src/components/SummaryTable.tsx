import { Table, Button } from './ui'
import { metric, metrics, type Metric } from '../lib/kpi'
import type { SummaryRow } from '../lib/reporting'
import type { Settings } from '../lib/model'

export function SummaryTable({ rows, display, latest, columns, select }: { rows: SummaryRow[]; display: Settings['display']; latest?: string; columns?: Metric[]; select?: (date: string) => void }) {
  const visible = metrics.filter(([key]) => !columns || columns.includes(key))
  return <Table sticky className="numeric" headers={['Month', 'Week', 'Date / Total', 'Reporting status', ...visible.map(([, title]) => title)]}
    styles={rows.map(row => row.kind !== 'day' ? 'row-' + row.kind : row.date === latest ? 'row-latest' : row.status === 'Missing upload' || row.status === 'Future date' ? 'row-muted' : row.status !== 'Imported' ? 'row-closure' : '')}
    rows={rows.map(row => [row.month, row.week, row.date && row.status.startsWith('Imported') && select ? <Button variant="quiet" onClick={() => select(row.date!)}>{row.label}</Button> : row.label, row.status, ...visible.map(([key]) => metric(row.kpi, key, display))])}/>
}

