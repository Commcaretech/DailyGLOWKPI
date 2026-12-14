# Privacy and storage

Attendance, member identities, corrections, donations and backups are processed in the browser. Dependencies, interface assets and the offline service worker are served from the application origin. There is no account system or tracking. In shared mode, the workspace is also stored in Neon (see below) and synced between staff devices through the Vercel API; demo mode never syncs. Only small interface preferences use localStorage. Attendance is stored in IndexedDB.

Browser origin, profile and device each define a separate local workspace. Private browsing, disk policies, device loss, browser storage clearing, and storage eviction can remove records. Installing the web app does not create a backup. Check the storage estimate in Settings and keep current backups in approved secure storage.

Browser storage is not automatically encrypted or equivalent to PDPA compliance. Use organisational approval, managed devices and approved access controls before importing real attendance. Anyone with access to the browser profile may have access to local data. Keep member identifiers out of screenshots, demos, management notes and repositories.

Backups include personal data. Password-protected backups use Web Crypto AES-256-GCM and PBKDF2-SHA-256 (600,000 iterations with a random salt). Keep the password separately. Plain backups require an explicit confirmation and must be stored securely. Neither kind of backup uploads automatically.

## Shared workspace (Neon)

Production deployments use a shared Neon workspace so all staff devices see the same records. The Vercel API (`api/index.js`) stores whole-workspace snapshots — the same backup JSON v1 the app already validates — in `public.workspace_snapshots` (`migrations/001_shared_workspace.sql`). The runtime database role (`glow_app`) can only select and insert snapshots. Uploads carry the hash of the snapshot they were based on and are refused with a conflict if someone else saved first, so one device never silently overwrites another. A device with an empty local workspace loads the shared copy on first open; otherwise sync is explicit from Settings → Shared workspace. Anyone who can open the deployed URL can read and write the shared workspace, so keep Vercel Deployment Protection on for real data. Neon access itself is separate from the app: only the `glow_app` role's pooled connection string belongs in Vercel (`DATABASE_URL`), never in the repository.

The service worker caches the application files for offline use after the first successful online visit. Local HTTPS or localhost is required for service workers and Web Crypto. Current evergreen Chromium browsers are the verified target. Codespaces and static hosting should serve only application files. Real data should never be committed or uploaded as a deployment artifact.

