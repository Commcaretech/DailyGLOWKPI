import { exportedDate, parseDelimited } from './imports'
import { norm } from './kpi'
import { donation, statuses, type Donation } from './model'
import { amountInCents } from './reporting'

export type DonationImport = { rows: Donation[]; errors: string[] }

/** Parse a donations CSV with headers: date, amount, category, status, notes.
 * Only date is required. Amount is in SGD (blank unless Recorded).
 * Category defaults to Donation; status defaults to Recorded. */
export function parseDonationsCsv(text: string): DonationImport {
  const grid = parseDelimited(text).filter(row => row.some(cell => cell.trim()))
  const errors: string[] = []
  const rows: Donation[] = []
  if (!grid.length) return { rows, errors: ['The file is empty.'] }
  const headers = grid[0].map(cell => norm(cell))
  const column = (names: string[]) => headers.findIndex(header => names.includes(header))
  const dateAt = column(['date', 'activity date', 'collection date'])
  const amountAt = column(['amount', 'amount (sgd)', 'donation', 'donations', 'collection'])
  const categoryAt = column(['category', 'collection category'])
  const statusAt = column(['status', 'tracking status'])
  const notesAt = column(['notes', 'note', 'remarks'])
  if (dateAt < 0) return { rows, errors: ['Add a date column (header: date). Amount, category, status and notes columns are optional.'] }
  const cell = (row: string[], at: number) => at < 0 ? '' : (row[at] ?? '').trim()
  for (let i = 1; i < grid.length; i++) {
    const row = grid[i]
    const line = i + 1
    const date = exportedDate(cell(row, dateAt))
    if (!date) { errors.push(`Row ${line}: date is missing or invalid.`); continue }
    const statusText = cell(row, statusAt)
    const status = statuses.find(value => norm(value) === norm(statusText)) ?? (statusText ? undefined : 'Recorded')
    if (!status) { errors.push(`Row ${line}: unrecognised status "${statusText}".`); continue }
    const amountText = cell(row, amountAt).replace(/^\$/, '')
    const cents = status === 'Recorded' ? amountInCents(amountText) : null
    if (status === 'Recorded' && cents === null) { errors.push(`Row ${line}: amount is missing or invalid.`); continue }
    const entry = {
      id: crypto.randomUUID(), date, cents,
      category: cell(row, categoryAt) || 'Donation',
      status, notes: cell(row, notesAt),
    }
    const parsed = donation.safeParse(entry)
    if (!parsed.success) { errors.push(`Row ${line}: ${parsed.error.issues[0]?.message ?? 'invalid entry'}.`); continue }
    rows.push(parsed.data)
  }
  return { rows, errors }
}

/** Duplicate key for import matching. The legacy "Cafe donation" category
 * counts as the same collection as "Donation". */
export const donationKey = (entry: Pick<Donation, 'date' | 'category'>) =>
  entry.date + '|' + (norm(entry.category) === 'cafe donation' ? 'donation' : norm(entry.category))
