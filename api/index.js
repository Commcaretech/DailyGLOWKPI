import { neon } from '@neondatabase/serverless'

// Vercel serverless API for the shared DailyGLOWKPI workspace.
// Storage: Neon table public.workspace_snapshots (see
// migrations/001_shared_workspace.sql). One row per saved snapshot;
// the latest row is canonical. The payload is the app's backup JSON
// v1 (all tables), validated here before it is stored.
//
//   GET  /api/healthz    -> { "ready": true } (plus a DB round-trip)
//   GET  /api/workspace  -> { empty: true } or latest snapshot
//   PUT  /api/workspace  -> { baseHash, payload } ; 409 on conflict
//
// Optimistic concurrency: the client sends the hash of the snapshot
// it based its edits on. If Neon already holds a newer snapshot with
// a different hash, the upload is rejected so one staff member's work
// never silently overwrites another's.

const sql = () => {
  const url = process.env.DATABASE_URL
  if (!url) throw Object.assign(new Error('DATABASE_URL is not configured'), { status: 500 })
  return neon(url)
}

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

function isValidPayload(value) {
  if (!value || typeof value !== 'object' || value.version !== 1) return false
  const tables = ['attendance', 'batches', 'donations', 'closures', 'rules', 'mappings', 'corrections', 'notes', 'reviews', 'historical', 'options']
  return tables.every(name => Array.isArray(value[name])) && typeof value.createdAt === 'string'
}

async function latestSnapshot(db) {
  const rows = await db`select id, version, created_at, created_by, payload_hash, payload from public.workspace_snapshots order by created_at desc, id desc limit 1`
  return rows[0] ?? null
}

export default async function handler(req) {
  try {
    const url = new URL(req.url)
    const route = url.searchParams.get('__glow_route') || url.pathname.replace(/^\/api\/?/, '')

    if (route === 'healthz') {
      if (req.method !== 'GET') return json(405, { error: 'Method not allowed' })
      await sql()`select 1`
      return json(200, { ready: true })
    }

    if (route === 'workspace') {
      const db = sql()
      if (req.method === 'GET') {
        const row = await latestSnapshot(db)
        if (!row) return json(200, { empty: true })
        return json(200, {
          id: row.id, version: row.version, createdAt: row.created_at,
          createdBy: row.created_by, hash: row.payload_hash, payload: row.payload,
        })
      }
      if (req.method === 'PUT') {
        const body = await req.json().catch(() => null)
        if (!body || !isValidPayload(body.payload)) return json(400, { error: 'Invalid workspace payload' })
        const current = await latestSnapshot(db)
        const baseHash = body.baseHash ?? null
        if (current && baseHash !== current.payload_hash) {
          return json(409, { error: 'Shared workspace changed', serverHash: current.payload_hash, serverUpdatedAt: current.created_at })
        }
        const text = JSON.stringify(body.payload)
        const { createdAt: _createdAt, ...rest } = body.payload
        const hash = await sha256Hex(JSON.stringify(rest))
        if (current && hash === current.payload_hash) return json(200, { hash, unchanged: true })
        const rows = await db`insert into public.workspace_snapshots (version, created_by, payload_hash, payload) values (${body.payload.version}, ${body.createdBy || 'staff'}, ${hash}, ${text}::jsonb) returning id, created_at`
        return json(200, { id: rows[0].id, createdAt: rows[0].created_at, hash })
      }
      return json(405, { error: 'Method not allowed' })
    }

    return json(404, { error: 'Not found' })
  } catch (error) {
    const status = error?.status ?? 500
    return json(status, { error: status === 500 ? 'Shared workspace unavailable' : error.message })
  }
}
