import Papa from 'papaparse'
import { day, fields, attendance, type Attendance, type Field } from './model'
import { activityKey, aap, boundary, gender, memberKey, norm } from './kpi'

export type Grid = string[][]
export type Sheet = { name: string; grid: Grid }
export type Source = { file: string; fingerprint: string; sheets: Sheet[] }
export type ColumnMap = Partial<Record<Field, number>>
export const labels: Record<Field, string> = {
  registerDate: 'Register Date', activityName: 'Activity Name', memberId: 'Member ID', memberName: 'Member Name',
  status: 'Status', isClient: 'Is Client', withinBoundary: 'Within Boundary', gender: 'Gender', race: 'Race', aapCount: 'AAP participation count',
}
const aliases: Record<Field, string[]> = {
  registerDate: ['register date', 'registration date'], activityName: ['activity name', 'activity', 'programme name'],
  memberId: ['name member id', 'member id', 'memberid'], memberName: ['name', 'member name', 'senior name'],
  status: ['status', 'attendance status'], isClient: ['is client'], withinBoundary: ['within boundary'],
  gender: ['name gender', 'gender'], race: ['name race', 'race'],
  aapCount: ['name aap participated count this year', 'aap participated count this year', 'aap participation count', 'aap count'],
}
const headerKey = (value: string) => norm(value.replace(/[^\p{L}\p{N}]+/gu, ' '))
export function autoMap(headers: string[]): ColumnMap {
  const mapped: ColumnMap = {}
  for (const field of fields) {
    for (const alias of aliases[field]) {
      const matches = headers.flatMap((value, index) => headerKey(value) === alias ? [index] : [])
      if (matches.length === 1) { mapped[field] = matches[0]; break }
    }
  }
  return mapped
}
export function headerIndex(grid: Grid) {
  const index = grid.slice(0, 30).findIndex(row => Object.keys(autoMap(row)).length >= 3)
  return index < 0 ? grid.findIndex(row => row.some(Boolean)) : index
}
export function parseDelimited(text: string): Grid {
  const result = Papa.parse<string[]>(text, { skipEmptyLines: false })
  if (result.errors.some(error => error.type === 'Quotes')) throw new Error('The pasted data or CSV has invalid quoting.')
  return result.data.map(row => row.map(v => v.trim()))
}
export async function fingerprint(data: ArrayBuffer) {
  const bytes = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('')
}
export async function parseSource(file: string, data: ArrayBuffer): Promise<Source> {
  if (data.byteLength > 45 * 1024 * 1024) throw new Error('Split files larger than 45 MB before importing.')
  const hash = await fingerprint(data)
  if (/\.(csv|tsv)$/i.test(file)) return { file, fingerprint: hash, sheets: [{ name: /\.tsv$/i.test(file) ? 'Pasted data' : 'CSV', grid: parseDelimited(new TextDecoder().decode(data)) }] }
  if (!/\.xlsx$/i.test(file)) throw new Error('Choose an XLSX or CSV file.')
  const { default: readWorkbook } = await import('read-excel-file/universal-single-thread')
  const workbook = await readWorkbook(data, { parseNumber: value => value })
  const sheets = workbook.map(({ sheet, data: rows }) => {
    if (rows.length > 250001 || rows.some(row => row.length > 1000)) throw new Error('Split this worksheet before importing.')
    return {
      name: sheet,
      grid: rows.map(row => row.map(value => value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '').trim())),
    }
  })
  if (!sheets.length) throw new Error('The workbook has no worksheets.')
  return { file, fingerprint: hash, sheets }
}
export function exportedDate(value = '') {
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|[ T])/.exec(value)?.[1]
  if (iso && day.safeParse(iso).success) return iso
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|\s)/.exec(value)
  if (local) {
    const date = local[3] + '-' + local[2].padStart(2, '0') + '-' + local[1].padStart(2, '0')
    if (day.safeParse(date).success) return date
  }
  return ''
}
export type Preview = ReturnType<typeof prepare>
export function prepare(grid: Grid, index: number, map: ColumnMap, date: string, group = false, activityDateColumn = -1) {
  const rows: Attendance[] = []
  const issues: { row: number; message: string }[] = []
  const duplicateKeys = new Set<string>()
  const dates: Set<string> = new Set()
  const register: Set<string> = new Set()
  const errors: string[] = []
  let total = 0, excluded = 0, duplicate = 0, invalidDates = 0
  if (map.activityName === undefined || map.status === undefined || (map.memberId === undefined && map.memberName === undefined)) errors.push('Map Activity Name, Status and at least one member identifier.')
  if (new Set(Object.values(map)).size !== Object.values(map).length) errors.push('Map each source column to at most one attendance field.')
  if (group ? activityDateColumn < 0 : !day.safeParse(date).success) errors.push('Confirm an activity date or select the confirmed activity date column.')
  const addIssue = (row: number, message: string) => { if (issues.length < 200) issues.push({ row, message }) }
  for (let i = index + 1; i < grid.length; i++) {
    const cells = grid[i]
    if (!cells.some(value => value.trim())) continue
    total++
    const values: Attendance['values'] = {}
    for (const field of fields) if (map[field] !== undefined) values[field] = cells[map[field]!]?.trim() || ''
    const rd = exportedDate(values.registerDate)
    if (rd) register.add(rd)
    const status = norm(values.status)
    if (status !== 'attended') excluded++
    const rowDate = group ? exportedDate(cells[activityDateColumn]) : date
    if (!rowDate || !day.safeParse(rowDate).success) { invalidDates++; addIssue(i + 1, 'Activity date is missing or invalid'); continue }
    if (!values.activityName) addIssue(i + 1, 'Missing activity name')
    if (!memberKey(values)) addIssue(i + 1, 'Missing member identifier')
    if (!values.status) addIssue(i + 1, 'Missing attendance status')
    if (status && !['attended', 'absent', 'registered', 'cancelled', 'canceled', 'no show'].includes(status)) addIssue(i + 1, 'Unrecognised attendance status')
    if (values.isClient && !boundary(values.isClient)) addIssue(i + 1, 'Unrecognised Is Client value')
    if (values.gender && !gender(values.gender)) addIssue(i + 1, 'Unrecognised gender value')
    if (values.aapCount && aap(values.aapCount) === null) addIssue(i + 1, 'Invalid AAP count')
    const key = JSON.stringify([rowDate, activityKey(values.activityName), memberKey(values), status])
    if (duplicateKeys.has(key)) { duplicate++; addIssue(i + 1, 'Possible duplicate attendance') }
    duplicateKeys.add(key)
    dates.add(rowDate)
    rows.push({ id: 'draft-' + (i + 1), batchId: 'draft', date: rowDate, row: i + 1, values })
  }
  if (group && invalidDates) errors.push(invalidDates + ' rows have an invalid activity date.')
  if (!total) errors.push('There are no data rows.')
  return { rows, issues, errors, total, excluded, duplicate, dates: [...dates].sort(), register: [...register].sort() }
}
export function checkRows(rows: Attendance[]) {
  if (!rows.length || rows.some(row => !attendance.safeParse(row).success)) throw new Error('The import contains missing or invalid rows.')
}

