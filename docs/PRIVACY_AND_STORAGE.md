# Privacy and storage

Attendance, member identities, corrections, donations and backups are processed in the browser. Dependencies, interface assets and the offline service worker are served from the application origin. There is no backend, account system, tracking or cloud sync. Only small interface preferences use localStorage. Attendance is stored in IndexedDB.

Browser origin, profile and device each define a separate local workspace. Private browsing, disk policies, device loss, browser storage clearing, and storage eviction can remove records. Installing the web app does not create a backup. Check the storage estimate in Settings and keep current backups in approved secure storage.

Browser storage is not automatically encrypted or equivalent to PDPA compliance. Use organisational approval, managed devices and approved access controls before importing real attendance. Anyone with access to the browser profile may have access to local data. Keep member identifiers out of screenshots, demos, management notes and repositories.

Backups include personal data. Password-protected backups use Web Crypto AES-256-GCM and PBKDF2-SHA-256 (600,000 iterations with a random salt). Keep the password separately. Plain backups require an explicit confirmation and must be stored securely. Neither kind of backup uploads automatically.

The service worker caches the application files for offline use after the first successful online visit. Local HTTPS or localhost is required for service workers and Web Crypto. Current evergreen Chromium browsers are the verified target. Codespaces and static hosting should serve only application files. Real data should never be committed or uploaded as a deployment artifact.

