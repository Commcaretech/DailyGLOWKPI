# GLOW Operations & KPI Reporting System

A local-first application for Tzu Chi SEEN @ Bukit Batok. Staff upload CaritaHub attendance, verify activity dates, review KPIs and export daily management reports. Production starts with an empty workspace. Demo mode uses a separate browser database.

## Run locally

Use Node.js 24 and npm. On Windows PowerShell, use `npm.cmd` if script execution blocks `npm`.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. In GitHub Codespaces, create a codespace from this repository and open the private forwarded port 5173. The dev container installs dependencies and Chromium. Use fictional files in development.

## Verify and preview

```sh
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npm run build
npm run test:e2e
npm run preview
```

The production preview serves the offline-enabled build. Visit it online once and wait for the service worker to take control. IndexedDB is tied to the origin and browser profile. See [privacy and storage](docs/PRIVACY_AND_STORAGE.md).

## Static deployment

Deploy `dist/` over HTTPS. For Vercel, use the Vite preset, build command `npm run build` and output directory `dist`. For GitHub Pages, configure a build workflow that publishes the `dist/` artifact to Pages. Relative asset URLs and hash routes work with repository subpaths. The host serves the application bundle only. Changing the origin requires backing up and restoring local data between deployments.

## Project layout

```text
src/
  components/      Accessible controls, summary table and KPI cards
  pages/           Overview, import, daily report, monthly summary, seniors,
                   assessments, cafe and donations, quality and settings
  lib/             IndexedDB, imports, KPI rules, reporting, quality, exports and backup
  workers/         Browser worker for local XLSX, CSV and paste parsing
  main.tsx         Navigation, reporting period and reactive workspace data
  styles.css       Responsive layout, dark theme and print styles
public/icons/      Local application icon
sample-data/       Fictional CaritaHub CSV and XLSX fixtures
tests/             KPI, database and Playwright coverage
docs/              Staff guide, KPI definitions, privacy and verification
.devcontainer/     GitHub Codespaces development environment
```

- [Staff user guide](docs/USER_GUIDE.md)
- [KPI definitions and assumptions](docs/KPI_DEFINITIONS.md)
- [Privacy and storage](docs/PRIVACY_AND_STORAGE.md)
- [Testing and measured performance](docs/TESTING.md)

