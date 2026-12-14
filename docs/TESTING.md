# Verification

## Local checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e -- --workers=1
npm audit --omit=dev
```

The Vitest suite covers CaritaHub header mappings, confirmation of activity dates, attendance status, identifier deduplication, cumulative IB/OB rules, known race coverage, AAP year boundaries, assessment separation, closures, donations, historical list reconciliation, transactional replacement and append, and encrypted backup and restore.

Playwright exercises the production build using fictional data. The workflows include XLSX upload, date confirmation, KPI preview, save, management exports, persistence through reload, offline report viewing and CSV import, recorded zero donations, encrypted restore, demo isolation and mobile navigation. It reopens the generated XLSX and checks the seven worksheets and numeric daily attendance. The Chromium print output was reviewed for a full landscape report and a single-page portrait snapshot.

## Synthetic performance benchmark

```sh
npm run build
npm run test:e2e -- tests/browser/performance.spec.ts --workers=1
```

The scripted workload uploads a generated CSV with 150,000 attendance rows across ten dates and 5,000 fictional member identifiers. It times the upload and preview, the IndexedDB save, and navigation to a daily report with the expected 15,000 daily and 150,000 period attendances. This is a development benchmark on one Windows machine, with a local production preview and Chromium. It does not establish the speed of equally large XLSX files, device-specific browser quotas or long-term performance.

Measured on an Intel Core i5-1145G7 in Chromium 160 with one Playwright worker.

| Stage | Elapsed |
| --- | ---: |
| Upload and KPI preview | 4.3 s |
| Save and display confirmation | 15.6 s |
| Open daily report and verify figures | 9.2 s |

The calculation audit passed 21 Vitest tests and five Playwright tests, including month-end cutoffs, unavailable percentages, recurring closure overrides, exact donation amounts and future-dated collections.

## Verification boundaries

- Test inputs were synthetic. A live CaritaHub export and a legacy summary workbook were not supplied.
- Codespaces configuration is included. Verification ran on the local Windows workspace.
- Current Chromium was tested. Other browsers, managed-device policies and hosted builds remain to be verified.
- Operations and Data Quality load saved records from IndexedDB. The XLSX/CSV parser runs in a worker; large preview calculations and report and quality processing can still occupy the main thread.
- The production dependency audit found zero reported vulnerabilities. The full development dependency audit reported four moderate findings in the build-tool dependency tree.

