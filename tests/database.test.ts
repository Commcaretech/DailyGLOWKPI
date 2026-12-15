import 'fake-indexeddb/auto'
import { afterEach, expect, it } from 'vitest'
import { backupSchema, createBackup, deleteBatch, GlowDB, restoreBackup, saveImports } from '../src/lib/db'
import { encryptBackup, readBackup } from '../src/lib/backup'
import { saveWorksheetDonation } from '../src/lib/worksheet-edits'

const date = '2026-12-07'
const plan = (hash: string, member = 'Member A') => ({
  file: 'fictional.csv', hash, sheet: 'CSV', mapping: {},
  rows: [{ id: 'draft', batchId: 'draft', date, row: 2, values: { memberId: member, status: 'Attended' } }],
})
const databases: GlowDB[] = []
const db = () => { const instance = new GlowDB('glow-test-' + crypto.randomUUID()); databases.push(instance); return instance }
afterEach(async () => { await Promise.all(databases.splice(0).map(database => database.delete())) })

it('preserves individual collections and distinguishes blank from a recorded zero', async () => {
  const live = db()
  await saveWorksheetDonation(live, date, '0.00')
  const saved = (await live.donations.toArray())[0]
  expect(saved).toMatchObject({ cents: 0, status: 'Recorded' })
  await live.donations.update(saved.id, { notes: 'Synthetic note' })
  await saveWorksheetDonation(live, date, '')
  expect(await live.donations.get(saved.id)).toMatchObject({ cents: null, status: 'Not Yet Recorded', notes: 'Synthetic note' })
  await live.donations.add({ ...saved, id: 'second', cents: 100 })
  await expect(saveWorksheetDonation(live, date, '12.00')).rejects.toThrow('individual entries')
  expect(await live.donations.get('second')).toMatchObject({ cents: 100, status: 'Recorded' })
})

it('blocks identical imports and requires an explicit append or replacement', async () => {
  const live = db()
  await saveImports(live, [plan('a')], {})
  await expect(saveImports(live, [plan('a')], { [date]: 'append' })).rejects.toThrow('identical')
  await expect(saveImports(live, [plan('b')], {})).rejects.toThrow('Choose Replace or Append')
  await saveImports(live, [plan('b', 'Member B')], { [date]: 'append' })
  expect(await live.attendance.count()).toBe(2)
  await saveImports(live, [plan('c', 'Member C')], { [date]: 'replace' }, { [date]: 2 })
  expect((await live.attendance.toArray()).map(r => r.values.memberId)).toEqual(['Member C'])
  expect(await live.batches.filter(b => b.status === 'Replaced').count()).toBe(2)
})
it('rolls back a multi-date transaction and rejects stale counts', async () => {
  const live = db()
  await saveImports(live, [plan('a')], {})
  const second = plan('b')
  second.rows[0].date = '2026-12-06'
  await expect(saveImports(live, [second, plan('a')], { [date]: 'append' })).rejects.toThrow('identical')
  expect(await live.attendance.count()).toBe(1)
  await expect(saveImports(live, [plan('b')], { [date]: 'replace' }, { [date]: 0 })).rejects.toThrow('Records changed')
})
it('validates encrypted backups and restores complete contents', async () => {
  const live = db(), target = db()
  await saveImports(live, [plan('a')], {})
  const data = await createBackup(live)
  const password = 'fictional-password-123'
  const encrypted = await encryptBackup(data, password)
  await expect(readBackup(encrypted, 'wrong')).rejects.toThrow('incorrect')
  await restoreBackup(target, await readBackup(encrypted, password))
  expect(await target.attendance.toArray()).toEqual(data.attendance)
  expect(backupSchema.safeParse({ ...data, version: 99 }).success).toBe(false)
  expect(backupSchema.safeParse({ ...data, batches: [] }).success).toBe(false)
  await expect(restoreBackup(target, { ...data, attendance: [data.attendance[0], data.attendance[0]] })).rejects.toThrow()
  expect(await target.attendance.count()).toBe(1)
  await deleteBatch(target, data.batches[0])
  expect(await target.attendance.count()).toBe(0)
})

