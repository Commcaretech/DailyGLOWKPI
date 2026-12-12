import { createBackup, restoreBackup, type Backup, type GlowDB } from './db'

// Shared-workspace sync for DailyGLOWKPI.
//
// Local IndexedDB stays the working copy (all KPI logic reads it).
// Neon, via the Vercel /api/workspace endpoint, holds the canonical
// snapshot: the app's backup JSON v1. Sync is explicit and safe:
//   - download: only when the local workspace is empty, or staff
//     choose "Load shared copy" after seeing the server is newer.
//   - upload: after a save/import, with the hash of the snapshot the
//     edits were based on. The server rejects the upload (409) if
//     someone else saved first, so work is never silently overwritten.
// Demo mode never syncs. No member data is sent anywhere except the
// shared Neon workspace the staff already use.

export type SyncStatus =
  | 'unknown'
  | 'synced'
  | 'behind'
  | 'ahead'
  | 'conflict'
  | 'offline'
  | 'unavailable'

export type ServerSnapshot = {
  empty: boolean
  id?: string
  version?: number
  createdAt?: string
  createdBy?: string
  hash?: string
  payload?: Backup
}

const baseKey = 'glow-sync-base'
const atKey = 'glow-sync-at'
const store = () => (typeof localStorage !== 'undefined' ? localStorage : null)
export const readBaseHash = () => { try { return store()?.getItem(baseKey) ?? null } catch { return null } }
export const readLastSyncedAt = () => { try { return store()?.getItem(atKey) ?? null } catch { return null } }
function writeSyncState(hash: string | null) {
  try {
    const storage = store()
    if (!storage) return
    if (hash) storage.setItem(baseKey, hash)
    else storage.removeItem(baseKey)
    if (hash) storage.setItem(atKey, new Date().toISOString())
  } catch { /* Sync state is optional. */ }
}

export async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Hash of a backup ignoring createdAt, which createBackup regenerates
 *  on every call — otherwise the same workspace would hash differently
 *  after every download. The server uses the same rule. */
export async function canonicalHash(payload: Backup) {
  const { createdAt: _createdAt, ...rest } = payload
  return sha256Hex(JSON.stringify(rest))
}

export async function fetchLatest(signal?: AbortSignal): Promise<ServerSnapshot> {
  const response = await fetch('/api/workspace', { signal })
  if (!response.ok) throw new Error('Shared workspace unavailable (' + response.status + ')')
  return response.json()
}

export async function localHash(db: GlowDB) {
  return canonicalHash(await createBackup(db))
}

export async function localIsEmpty(db: GlowDB) {
  const [attendance, batches] = await Promise.all([db.attendance.count(), db.batches.count()])
  return attendance === 0 && batches === 0
}

/** Compare local and server copies without changing either. */
export async function checkSync(db: GlowDB): Promise<{ status: SyncStatus; server: ServerSnapshot | null; hash: string }> {
  const hash = await localHash(db)
  let server: ServerSnapshot
  try {
    server = await fetchLatest()
  } catch {
    return { status: 'offline', server: null, hash }
  }
  if (server.empty) return { status: (await localIsEmpty(db)) ? 'synced' : 'ahead', server, hash }
  if (!server.hash) return { status: 'unavailable', server, hash }
  if (server.hash === hash) return { status: 'synced', server, hash }
  const base = readBaseHash()
  if (base === null) return { status: 'behind', server, hash }
  if (base === server.hash) return { status: 'ahead', server, hash }
  return { status: 'conflict', server, hash }
}

/** Replace the local workspace with the server snapshot. */
export async function downloadShared(db: GlowDB, server: ServerSnapshot) {
  if (server.empty || !server.payload) throw new Error('No shared workspace to load yet.')
  await restoreBackup(db, server.payload)
  writeSyncState(server.hash ?? null)
}

/** Upload the local workspace. Throws on 409 (someone saved first). */
export async function uploadShared(db: GlowDB, createdBy = 'staff') {
  const backup = await createBackup(db)
  const response = await fetch('/api/workspace', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ baseHash: readBaseHash(), createdBy, payload: backup }),
  })
  if (response.status === 409) {
    const detail = await response.json().catch(() => ({}))
    throw Object.assign(new Error('The shared workspace changed first. Load the shared copy, then save again.'), { conflict: true, serverHash: detail.serverHash })
  }
  if (!response.ok) throw new Error('Could not save to the shared workspace (' + response.status + ')')
  const result = await response.json()
  writeSyncState(result.hash ?? (await canonicalHash(backup)))
  return result
}
