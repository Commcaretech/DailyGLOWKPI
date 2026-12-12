import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createBackup, GlowDB, saveImports } from '../src/lib/db'
import { canonicalHash, checkSync, downloadShared, uploadShared } from '../src/lib/sync'

const date = '2026-12-07'
const plan = (hash: string, member = 'Member A') => ({
  file: 'fictional.csv', hash, sheet: 'CSV', mapping: {},
  rows: [{ id: 'draft', batchId: 'draft', date, row: 2, values: { memberId: member, status: 'Attended' } }],
})
const databases: GlowDB[] = []
const db = () => { const instance = new GlowDB('glow-sync-test-' + crypto.randomUUID()); databases.push(instance); return instance }
afterEach(async () => { await Promise.all(databases.splice(0).map(database => database.delete())); vi.unstubAllGlobals() })
beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
    clear: () => { values.clear() },
  })
})

const serverWith = (payload: unknown, hash: string) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ empty: false, hash, createdAt: '2026-12-07T00:00:00.000Z', payload }), { status: 200 })))
const serverEmpty = () =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ empty: true }), { status: 200 })))

it('reports synced when local and server copies match, and ahead when only local has data', async () => {
  const live = db()
  serverEmpty()
  expect((await checkSync(live)).status).toBe('synced')
  await saveImports(live, [plan('a')], {})
  expect((await checkSync(live)).status).toBe('ahead')
})

it('reports behind when the server is newer, and synced after downloading it', async () => {
  const source = db(), target = db()
  await saveImports(source, [plan('a')], {})
  const payload = await createBackup(source)
  const hash = await canonicalHash(payload)
  serverWith(payload, hash)
  expect((await checkSync(target)).status).toBe('behind')
  const checked = await checkSync(target)
  await downloadShared(target, checked.server!)
  expect(await target.attendance.count()).toBe(1)
  expect((await checkSync(target)).status).toBe('synced')
})

it('reports conflict when both copies changed from the same base, and refuses the upload', async () => {
  const live = db()
  await saveImports(live, [plan('a')], {})
  const base = await createBackup(live)
  const baseHash = await canonicalHash(base)
  localStorage.setItem('glow-sync-base', baseHash)
  // Server moved on (another device saved), local also changed.
  const other = db()
  await saveImports(other, [plan('b', 'Member B')], {})
  const serverPayload = await createBackup(other)
  const serverHash = await canonicalHash(serverPayload)
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: 'Shared workspace changed' }), { status: 409 }))
  serverWith(serverPayload, serverHash)
  expect((await checkSync(live)).status).toBe('conflict')
  vi.stubGlobal('fetch', fetchMock)
  await expect(uploadShared(live)).rejects.toThrow('changed first')
})

it('uploads with the stored base hash and records the new one', async () => {
  const live = db()
  await saveImports(live, [plan('a')], {})
  const seen: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: unknown, init?: { body?: string }) => {
    seen.push(init?.body ?? '')
    const payload = JSON.parse(init?.body ?? '{}').payload
    return new Response(JSON.stringify({ hash: await canonicalHash(payload) }), { status: 200 })
  }))
  await uploadShared(live)
  expect(JSON.parse(seen[0]).baseHash).toBeNull()
  expect(localStorage.getItem('glow-sync-base')).toBeTruthy()
})
