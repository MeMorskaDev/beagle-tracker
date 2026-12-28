# Beagle — Developer Specification

Beagle is a small, single-user, mobile-first gut-health activity tracker. It is designed primarily for an Android phone, accessed through Chrome and installable as a Progressive Web App (PWA). The application records Morning and Evening observations for each calendar day, with a minimalist calendar as its primary interface.

## Documents

1. [Product requirements](docs/product-requirements.md)
2. [Technical architecture](docs/technical-architecture.md)
3. [Data model](docs/data-model.md)
4. [Security design](docs/security-design.md)
5. [Backup and export](docs/backup-and-export.md)
6. [Testing strategy](docs/testing-strategy.md)
7. [Implementation plan](docs/implementation-plan.md)
8. [PWA, offline and update lifecycle](docs/pwa-and-offline.md)
9. [User guide](docs/user-guide.md)
10. [Release notes](docs/release-notes.md)
11. [Release checklist](docs/release-checklist.md)

## Product principles

- Simple, calm, minimalist and easy to use on a phone.
- The calendar is the primary interface; the user should be able to understand recent patterns at a glance.
- Morning and Evening are independent observations.
- Autosave every change and clearly communicate persistence status.
- Personal health data stays on the user's device. GitHub Pages serves application assets only.
- Protect stored data with encryption, PIN access and a recovery mechanism.
- Offline use is a first-class requirement after the first successful online load.
- Prefer dependable, understandable behaviour over feature breadth.

## Technology baseline

TypeScript, React, Vite, Tailwind CSS, IndexedDB with Dexie.js, Web Crypto API, YAML configuration, Vite PWA Plugin, GitHub Pages, GitHub Actions, Vitest, React Testing Library and Playwright.

## Deployment and repository

- Repository: `beagle-tracker`
- Visibility: Public
- Hosting: GitHub Pages
- URL: `https://<github-username>.github.io/beagle-tracker/`
- One repository contains application code, configuration, documentation, tests and workflows.
- Every change merged into `main` triggers CI. Deployment proceeds only when required checks pass.
- Production-only hosted environment. Development and verification happen locally and in CI; no hosted staging environment.

## Important privacy boundary

The public repository and GitHub Pages deployment must never contain personal records, notes, PINs, encryption keys, recovery keys or backups. The public `config/tags.yaml` file contains only tag definitions and presentation metadata.

## Development

Requirements: Node.js 24 LTS and npm (the Vite toolchain requires a modern Node.js release).

```sh
npm ci
npm run dev
```

Engineering checks:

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

The GitHub Actions workflow runs these checks (including a production dependency audit) and deploys the validated `main` build to GitHub Pages. Enable **Settings → Pages → Build and deployment → GitHub Actions** in the repository settings before the first deployment. Vite is configured for the `/beagle-tracker/` project path. PWA icon source generation is available with `npm run generate:icons`. Production builds inject a strict Content Security Policy from `config/content-security-policy.txt`; `verify:release` checks the CSP and public build contents. Manual physical Android/desktop Chrome sign-off is tracked in [release-checklist.md](docs/release-checklist.md).

## Implementation status

Phase 2 adds a date bottom-sheet editor, independent Morning/Evening statuses and notes, multi-tag selection, clear/delete actions, serialized asynchronous writes with error/retry states, and a monthly summary. Note-only periods count as unrecorded status. Phase 1 calendar, validated tag configuration and persisted appearance preferences remain available.

**Phase 3 complete — encrypted local persistence is active.** On first visit Beagle creates an encrypted vault in IndexedDB: a six-digit PIN wraps an AES-256-GCM data key using PBKDF2-HMAC-SHA-256 at 600,000 iterations, and a separate 160-bit checksummed recovery key wraps the same data key. Observation payloads are encrypted before storage; only ciphertext, opaque IDs and wrapped-key metadata are stored. Unlock, forgotten-PIN recovery (which sets a new PIN), PIN change, recovery-key regeneration, progressive persisted retry throttling, 1/5/10/15/30-minute inactivity auto-lock, `Lock now`, and one active unlocked session across tabs are implemented. The temporary demo lock screen was removed.

**Phase 4 complete — backup, restore and monthly exports are available.** Settings provides encrypted JSON backups (default/recommended, with a separate backup password) and optional plaintext JSON backups with a sensitive-data warning, plus full restore with validation, preview, explicit confirmation and transactional observation-only replacement that preserves current PIN/recovery credentials. **Settings → Monthly exports** provides monthly JSON (encrypted/plaintext), CSV (UTF-8, one row per recorded observation, formula-safe) and local high-resolution PNG calendar snapshots (light background, legend and summary, notes excluded) for a selected month. Native share-sheet use is capability-checked with download fallback; backup reminders, Settings backup status and Storage health status (Healthy/Warning/Error, last backup, next reminder) are active. Clearing browser data, eviction, or losing the device can still lose observations without a manual backup.

The agreed mobile baseline is **Android 13+ / Chrome for Android 159+**. The recorded minimum-performance device is a **moto g82 5G (Android 13, Chrome 159.0.8154.112)**; four benchmark reports showed 113.1–114.4 ms median native PBKDF2 derivation. On 2026-12-25 the project owner approved PBKDF2-HMAC-SHA-256 at 600,000 iterations for production credential wrapping. The development-only PIN KDF benchmark used for that review was removed from Settings after approval; the historical measurements, method and review record remain in [Platform baseline and local KDF benchmark](docs/platform-and-kdf-benchmark.md). Keep Chrome updated; 159 is the requested minimum, not a claim about the latest release.

**Phase 5 complete — PWA, offline use and update lifecycle are available.** Beagle provides a standalone installable manifest with 192/512 and maskable icons, a production service worker that precaches only the explicit public app-shell allowlist (including `config/tags.yaml`, manifest and icons) and never caches observations, notes, backups, PINs, recovery keys or decrypted state. After the first successful load, unlock, calendar navigation, observation CRUD, monthly exports and encrypted backups work offline using the last cached app/config. Settings offers offline/update status, manual update checks, install guidance and connection state; a waiting update is announced and activates only after confirmation, with pending writes awaited and active/failed edits protected. A skippable first-visit installation guide can be reopened from Settings, and unsupported browsers (including Firefox/Samsung Internet or missing required capabilities) receive a friendly compatibility screen. `npm run verify:pwa` validates the production manifest/service worker, and production-preview Playwright tests cover offline and update flows.

**Phase 6 complete — hardening and release preparation are available.** Production builds ship a strict Content Security Policy (`config/content-security-policy.txt`, injected by Vite and checked by `npm run verify:release`) with no inline scripts/styles, `eval` or remote origins; `verify:release` also restricts `dist` to allowlisted public files and scans for secrets/test fixtures. Light/dark palettes meet WCAG contrast targets, focus indicators and 44px primary touch targets are improved, reduced-motion is respected, and calendar day labels announce Morning/Evening statuses, note presence and read-only state. Automated axe-core WCAG 2.2 A/AA scans, keyboard/reflow/touch-target checks, quota-failure (no false Saved, retained draft, blocked lock, retry), persistence-denied storage health, future-schema preservation and emulated Android Pixel 7 flows pass in the production-preview E2E suite. Documentation now includes a [user guide](docs/user-guide.md), [release notes](docs/release-notes.md) and [release checklist](docs/release-checklist.md); physical Android/desktop Chrome and screen-reader sign-off remain manual release gates recorded there. Settings is organized into collapsible sections, monthly exports live under **Settings → Monthly exports** with their own month selector, and the development-only PIN KDF benchmark has been removed from the released UI.

Security and data-format decisions tracked in [the implementation plan](docs/implementation-plan.md) are resolved for Phases 3–6, including CSP. Backup format, scope, KDF, CSV formula safety, reminder and storage-health decisions are documented in [backup-and-export.md](docs/backup-and-export.md); the PWA cache allowlist, update safety and install/compatibility behaviour are documented in [pwa-and-offline.md](docs/pwa-and-offline.md). Manual release sign-off lives in [release-checklist.md](docs/release-checklist.md).

## Scope and implementation notes

This specification is being delivered incrementally; the application now uses encrypted local persistence with manual backups, restore, monthly exports, sharing fallback, backup reminders, PWA installation/offline caching, safe update activation, compatibility messaging and Phase 6 hardening (CSP, accessibility, release build verification and documentation). Future analytics and pattern exploration may be considered later, but should not delay the core tracker.

Where a decision still needs a technical spike or product confirmation, it is explicitly identified in the relevant document under **Open decisions and implementation notes**. The developer must not silently make a choice that weakens security or changes user data semantics.
