import Dexie, { type EntityTable } from 'dexie'
import { z } from 'zod'
import * as m from './model'
import { checkRows, type ColumnMap } from './imports'
import type { Range } from './dates'
import { newCountPrefix } from './new-counts'

export class GlowDB extends Dexie {
  attendance!: EntityTable<m.Attendance, 'id'>
  batches!: EntityTable<m.Batch, 'id'>
  donations!: EntityTable<m.Donation, 'id'>
  closures!: EntityTable<m.Closure, 'id'>
  rules!: EntityTable<m.Rule, 'id'>
  mappings!: EntityTable<m.Mapping, 'id'>
  corrections!: EntityTable<m.Correction, 'id'>
  notes!: EntityTable<m.ReportNote, 'id'>
  reviews!: EntityTable<m.Review, 'id'>
  historical!: EntityTable<m.Historical, 'id'>
  options!: EntityTable<{ id: string; value: m.Settings | string }, 'id'>
  constructor(name: string) {
    super(name)
    this.version(1).stores({
      attendance: 'id,date,batchId', batches: 'id,date,at,[fingerprint+sheet+date]',
      donations: 'id,date', closures: 'id,date', rules: 'id', mappings: 'id,&from', corrections: 'id,recordId,at',
      notes: 'id', reviews: 'id', historical: 'id,[start+end]', options: 'id',
    })
  }
}

export const production = new GlowDB('glow-operations')
export const demo = new GlowDB('glow-operations-demo')

export type ImportPlan = { file: string; hash: string; sheet: string; mapping: ColumnMap; rows: m.Attendance[] }
async function removeAttendance(db: GlowDB, selector: ReturnType<GlowDB['attendance']['toCollection']>) {
  const keys = await selector.primaryKeys()
  await db.corrections.where('recordId').anyOf(keys).delete()
  await db.attendance.bulkDelete(keys)
}
export async function saveImports(db: GlowDB, plans: ImportPlan[], choices: Record<string, 'replace' | 'append'>, expectedCounts?: Record<string, number>) {
  const byDate = new Map<string, ImportPlan[]>()
  for (const plan of plans) {
    checkRows(plan.rows)
    const groups = Map.groupBy(plan.rows, row => row.date)
    for (const [date, rows] of groups) {
      const group = byDate.get(date) ?? []
      group.push({ ...plan, rows })
      byDate.set(date, group)
    }
  }
  await db.transaction('rw', db.attendance, db.batches, db.corrections, async () => {
    for (const [date, group] of byDate) {
      const existing = await db.batches.where('date').equals(date).filter(b => b.status === 'Saved').toArray()
      const matches = new Set<string>()
      for (const plan of group) {
        const signature = JSON.stringify([plan.hash, plan.sheet])
        if (matches.has(signature) || (choices[date] !== 'replace' && existing.some(b => b.fingerprint === plan.hash && b.sheet === plan.sheet))) {
          throw new Error('An identical worksheet is already queued or saved for ' + date + '.')
        }
        matches.add(signature)
      }
      const selector = db.attendance.where('date').equals(date)
      const count = await selector.count()
      if (expectedCounts && (expectedCounts[date] ?? 0) !== count) throw new Error('Records changed while reviewing the import. Check the updated counts and confirm again.')
      if (count && !choices[date]) throw new Error('Choose Replace or Append for ' + date + '.')
      if (choices[date] === 'replace') {
        await removeAttendance(db, selector)
        await db.batches.bulkPut(existing.map(b => ({ ...b, status: 'Replaced' })))
      }
      for (const plan of group) {
        const id = crypto.randomUUID()
        await db.batches.add({ id, date, file: plan.file, fingerprint: plan.hash, sheet: plan.sheet, at: new Date().toISOString(), rows: plan.rows.length, mapping: plan.mapping, status: 'Saved' })
        await db.attendance.bulkAdd(plan.rows.map((row, index) => ({ ...row, id: id + ':' + (index + 1), batchId: id })))
      }
    }
  })
}
export async function deleteBatch(db: GlowDB, batch: m.Batch) {
  await db.transaction('rw', db.attendance, db.batches, db.corrections, async () => {
    await removeAttendance(db, db.attendance.where('batchId').equals(batch.id))
    await db.batches.update(batch.id, { status: 'Deleted' })
  })
}
export async function deleteRange(db: GlowDB, range: Range) {
  await db.transaction('rw', [db.attendance, db.batches, db.corrections, db.donations, db.notes, db.options], async () => {
    await removeAttendance(db, db.attendance.where('date').between(range.start, range.end, true, true))
    await db.batches.where('date').between(range.start, range.end, true, true).filter(b => b.status === 'Saved').modify({ status: 'Deleted' })
    await db.donations.where('date').between(range.start, range.end, true, true).delete()
    await db.notes.where('id').between(range.start, range.end, true, true).delete()
    await db.options.where('id').between(newCountPrefix + range.start, newCountPrefix + range.end, true, true).delete()
  })
}

export const backupSchema = z.object({
  version: z.literal(1), createdAt: z.iso.datetime(),
  attendance: z.array(m.attendance), batches: z.array(m.batch), donations: z.array(m.donation), closures: z.array(m.closure),
  rules: z.array(m.rule), mappings: z.array(m.mapping), corrections: z.array(m.correction), notes: z.array(m.note),
  reviews: z.array(m.review), historical: z.array(m.historical), options: z.array(z.object({ id: z.string(), value: z.union([m.settingsSchema, z.string()]) })),
}).superRefine((data, ctx) => {
  for (const [name, records] of Object.entries(data)) {
    if (Array.isArray(records) && new Set(records.map(record => record.id)).size !== records.length) {
      ctx.addIssue({ code: 'custom', path: [name], message: 'Duplicate IDs' })
    }
  }
  const batches = new Map(data.batches.map(b => [b.id, b]))
  const records = new Map(data.attendance.map(r => [r.id, r]))
  if (data.attendance.some(r => batches.get(r.batchId)?.status !== 'Saved' || batches.get(r.batchId)?.date !== r.date)) {
    ctx.addIssue({ code: 'custom', path: ['attendance'], message: 'An attendance row has an invalid import reference' })
  }
  if (data.corrections.some(c => !records.has(c.recordId))) ctx.addIssue({ code: 'custom', path: ['corrections'], message: 'Invalid correction reference' })
  if (new Set(data.mappings.map(m => m.from)).size !== data.mappings.length || data.mappings.some(m => !m.from.startsWith('name:') || !m.to.startsWith('id:'))) {
    ctx.addIssue({ code: 'custom', path: ['mappings'], message: 'Invalid name-to-ID mapping' })
  }
  if (data.options.some(o => (o.id === 'settings') !== (typeof o.value === 'object'))) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Invalid settings record' })
})
export type Backup = z.infer<typeof backupSchema>
const tableNames = ['attendance', 'batches', 'donations', 'closures', 'rules', 'mappings', 'corrections', 'notes', 'reviews', 'historical', 'options'] as const
export async function createBackup(db: GlowDB): Promise<Backup> {
  return db.transaction('r', db.tables, async () => {
    const values = await Promise.all(tableNames.map(name => db[name].toArray()))
    return backupSchema.parse({ version: 1, createdAt: new Date().toISOString(), ...Object.fromEntries(tableNames.map((name, i) => [name, values[i]])) })
  })
}
export async function restoreBackup(db: GlowDB, value: unknown) {
  const backup = backupSchema.parse(value)
  await db.transaction('rw', db.tables, async () => {
    for (const name of tableNames) {
      await db[name].clear()
      await db.table(name).bulkAdd(backup[name])
    }
  })
}
export async function clearDB(db: GlowDB) {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map(table => table.clear()))
  })
}

