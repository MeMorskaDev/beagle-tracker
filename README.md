# Beagle

Beagle is a private, local-first gut-health activity tracker. It records **Morning** and **Evening** observations on a simple calendar, stores everything encrypted on your device, and installs as an offline-ready Progressive Web App (PWA).

## Features

- **Calendar tracker:** Monday-first monthly calendar with independent Morning and Evening entries, Good status, multiple symptom tags, notes, clear-period and confirmed day deletion.
- **Configurable symptom tags:** add, edit, reorder, activate/deactivate, delete and reset tags in **Settings → Symptoms and tags**. Changes apply immediately and are stored encrypted in the vault.
- **Monthly summary:** Good, symptom, unrecorded and per-tag counts for the selected month, including historical tag snapshots.
- **Backups and exports:** encrypted or plaintext full backups with validated preview and atomic restore, plus monthly encrypted/plaintext JSON, formula-safe CSV and PNG calendar snapshots.
- **Security:** AES-256-GCM encrypted storage, six-digit PIN with PBKDF2-HMAC-SHA-256 key derivation, checksummed recovery key, progressive PIN throttling, auto-lock, manual lock and one active unlocked tab.
- **Offline PWA:** installable standalone app on Android and desktop Chrome, explicit app-shell caching, safe confirmed updates and a first-visit install guide.
- **Accessibility:** keyboard operation, visible focus, large text, light/dark themes and WCAG 2.2 A/AA automated checks.

## Supported platforms

- Android 13+ with Chrome for Android 159+
- Desktop Chrome
- Firefox and Samsung Internet are not supported; unsupported browsers receive a compatibility message.
- Development requires Node.js 24 LTS and npm.

## Privacy

Beagle has no backend, accounts, sync or telemetry. Observations, notes and custom tag settings are encrypted before being stored in IndexedDB. GitHub Pages serves only the public application assets. Manual backups are required because clearing browser data or losing the device can lose local records.

## Getting started

```sh
npm ci
npm run dev
```

## Verification

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run verify:pwa
npm run verify:release
npm run test:e2e
```

The production build is deployed to GitHub Pages from `main` after CI passes. Vite uses the `/beagle-tracker/` base path.

## Documentation

- [User guide](docs/user-guide.md)
- [Release notes](docs/release-notes.md)
- [Release checklist](docs/release-checklist.md)
- [Product requirements](docs/product-requirements.md)
- [Technical architecture](docs/technical-architecture.md)
- [Data model](docs/data-model.md)
- [Security design](docs/security-design.md)
- [Backup and export](docs/backup-and-export.md)
- [PWA, offline and updates](docs/pwa-and-offline.md)
- [Testing strategy](docs/testing-strategy.md)
