import type { Settings } from './model'
import { hasRate, metric, metricCount, metrics, type KPIs, type Metric } from './kpi'
import { currency, monthLabel } from './dates'
import type { reportModel, SummaryRow } from './reporting'

type Value = string | number | Date | null
export type SheetData = { name: string; headers: string[]; rows: Value[][]; rates?: number[] }
export function download(data: BlobPart, name: string, type: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([data], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
export async function xlsx(sheets: SheetData[], name: string) {
  const { default: writeWorkbook } = await import('write-excel-file/browser')
  const pages = sheets.map(sheet => {
    const header = sheet.headers.map(value => ({
      value, type: String, fontWeight: 'bold' as const, textColor: '#FFFFFF',
      backgroundColor: '#245443', alignVertical: 'center' as const, wrap: true, height: 28,
    }))
    const rows = sheet.rows.map(row => row.map((value, index) => {
      if (value instanceof Date) return { value, type: Date, format: 'dd mmm yyyy' }
      if (typeof value === 'number' && (sheet.rates?.includes(index) || sheet.headers[index]?.includes('(SGD)'))) {
        return { value, type: Number, format: sheet.rates?.includes(index) ? '0.0%' : '0.00' }
      }
      return value
    }))
    return {
      sheet: sheet.name, data: [header, ...rows], orientation: 'landscape' as const,
      stickyRowsCount: 1, showGridLines: false,
      autoFilter: sheet.rows.length ? { from: { row: 1, column: 1 }, to: { row: sheet.rows.length + 1, column: sheet.headers.length } } : false,
      columns: sheet.headers.map((label, index) => ({
        width: Math.min(44, Math.max(14, label.length + 4, ...sheet.rows.slice(0, 100).map(row => row[index] instanceof Date ? 14 : String(row[index] ?? '').length + 3))),
      })),
    }
  })
  const blob = await writeWorkbook(pages, { fontFamily: 'Arial', fontSize: 10 }).toBlob()
  download(blob, name + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}
export function summarySheet(rows: SummaryRow[], display: Settings['display'], keys = metrics.map(([key]) => key)): SheetData {
  const columns = metrics.filter(([key]) => keys.includes(key)).flatMap<{ key: Metric; label: string; rate: boolean }>(([key, label]) => {
    if (!hasRate(key) || display === 'Count') return [{ key, label, rate: false }]
    const percentage = { key, label: label + ' (%)', rate: true }
    return display === 'Percentage' ? [percentage] : [{ key, label, rate: false }, percentage]
  })
  return {
    name: 'Monthly Summary', headers: ['Month', 'Week', 'Date / Total', 'Reporting status', ...columns.map(c => c.label)],
    rows: rows.map(row => [row.month, row.week, row.date ? new Date(row.date + 'T00:00:00Z') : row.label, row.status, ...columns.map(({ key, rate }) => rate && hasRate(key) ? row.kpi?.rates[key] ?? null : metricCount(row.kpi, key))]),
    rates: columns.flatMap((c, i) => c.rate ? [i + 4] : []),
  }
}
type Report = ReturnType<typeof reportModel>
export function reportSheets(report: Report, settings: Settings, month: string, warnings: number): SheetData[] {
  const kpiSheet = (name: string, data: KPIs | null): SheetData => ({
    name, headers: ['KPI', 'Count', 'Share of unique seniors'],
    rows: metrics.map(([key, label]) => [label, metricCount(data, key), hasRate(key) ? data?.rates[key] ?? null : null]), rates: [2],
  })
  return [
    { ...kpiSheet('Daily Report', report.daily), rows: [['Activity date', new Date(report.day.start + 'T00:00:00Z')], ['Reporting month', monthLabel(month)], ...kpiSheet('', report.daily).rows] },
    summarySheet(report.summary, settings.display),
    { name: 'Programme Breakdown', headers: ['Programme', 'Attendances', 'Unique', 'IB', 'OB'], rows: (report.daily?.ranking ?? []).map(p => [p.name, p.count, p.members.size, p.ib.size, p.ob.size]) },
    kpiSheet('Weekly Summary', report.weekly),
    kpiSheet('Cumulative Summary', report.overall),
    { name: 'Donations', headers: ['Period', 'Cafe donations (SGD)', 'All collections (SGD)', 'Untracked days'], rows: report.donations.map((d, i) => [['Daily', 'Week to date', 'Month to date', 'Cumulative'][i], d.donation === null ? null : d.donation / 100, d.combined === null ? null : d.combined / 100, d.untracked]) },
    { name: 'Data Completeness', headers: ['Measure', 'Value'], rows: [...report.completeness.map(([key, value]) => [key, value]), ['Unresolved data warnings', warnings], ...report.missing.map(date => ['Missing upload', date])] },
  ]
}
export const reportLines = (title: string, report: Report, settings: Settings) => [
  title, report.day.start, '', ...metrics.map(([key, label]) => label + ': ' + metric(report.daily, key, settings.display)),
  'Daily café donations: ' + (report.donations[0].donation === null ? 'Not recorded' : currency(report.donations[0].donation)),
  '', 'Month to date', ...metrics.slice(0, 3).map(([key, label]) => label + ': ' + metric(report.monthly, key, settings.display)),
  'Cumulative unique seniors: ' + metric(report.overall, 'unique', 'Count'),
  'First annual participation is based on observed AAP counts.' + (report.adjustedNewCounts ? ' This report includes manual adjustments.' : ''),
]
export function png(lines: string[], filename: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1160; canvas.height = 160 + lines.length * 46
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f8faf4'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#183c30'; ctx.fillRect(0, 0, canvas.width, 135)
  lines.forEach((line, i) => {
    ctx.fillStyle = i < 2 ? '#fff' : '#183c30'
    ctx.font = (i === 0 ? 'bold 38' : '29') + 'px system-ui'
    ctx.fillText(line, 58, 58 + i * 46, 1044)
  })
  canvas.toBlob(blob => { if (blob) download(blob, filename + '.png', 'image/png') })
}
export const plainCell = (value: string) => /^[\s\uFEFF]*[=+@-]/.test(value) ? "'" + value : value
export const copyText = (text: string) => navigator.clipboard.writeText(text)

