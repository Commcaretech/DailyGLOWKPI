-- DailyGLOWKPI shared workspace (Neon). Run once in the Neon SQL Editor
-- on the branch/database used by Vercel, as the database owner.
-- One row per saved workspace snapshot; the latest row is canonical.
-- The payload is the app's backup JSON v1 (all 11 tables, Zod-validated
-- by the API before it is stored). No member data lives anywhere else
-- in this database.

create table if not exists public.workspace_snapshots (
  id uuid primary key default gen_random_uuid(),
  version integer not null,
  created_at timestamptz not null default now(),
  created_by text not null default 'staff',
  payload_hash text not null,
  payload jsonb not null
);

create index if not exists workspace_snapshots_created_at_idx
  on public.workspace_snapshots (created_at desc);

-- Runtime role used by Vercel (pooled DATABASE_URL). Create it with a
-- generated password first if it does not exist yet:
--   CREATE ROLE glow_app LOGIN PASSWORD '<generated>';
-- Then:
grant connect on database neondb to glow_app;
grant usage on schema public to glow_app;
grant select, insert on public.workspace_snapshots to glow_app;
