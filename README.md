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
npm run test:e2e
npm run build
```

The GitHub Actions workflow runs these checks and deploys the validated `main` build to GitHub Pages. Enable **Settings → Pages → Build and deployment → GitHub Actions** in the repository settings before the first deployment. Vite is configured for the `/beagle-tracker/` project path.

## Implementation status

Phase 2 adds a date bottom-sheet editor, independent Morning/Evening statuses and notes, multi-tag selection, clear/delete actions, serialized asynchronous writes with error/retry states, and a monthly summary. Note-only periods count as unrecorded status. Phase 1 calendar, validated tag configuration and persisted appearance preferences remain available.

**Phase 3 complete — encrypted local persistence is active.** On first visit Beagle creates an encrypted vault in IndexedDB: a six-digit PIN wraps an AES-256-GCM data key using PBKDF2-HMAC-SHA-256 at 600,000 iterations, and a separate 160-bit checksummed recovery key wraps the same data key. Observation payloads are encrypted before storage; only ciphertext, opaque IDs and wrapped-key metadata are stored. Unlock, forgotten-PIN recovery (which sets a new PIN), PIN change, recovery-key regeneration, progressive persisted retry throttling, 1/5/10/15/30-minute inactivity auto-lock, `Lock now`, and one active unlocked session across tabs are implemented. The temporary demo lock screen was removed.

**Phase 4 complete — backup, restore and monthly exports are available.** Settings provides encrypted JSON backups (default/recommended, with a separate backup password) and optional plaintext JSON backups with a sensitive-data warning, plus full restore with validation, preview, explicit confirmation and transactional observation-only replacement that preserves current PIN/recovery credentials. The calendar offers monthly JSON (encrypted/plaintext), CSV (UTF-8, one row per recorded observation, formula-safe) and local high-resolution PNG calendar snapshots (light background, legend and summary, notes excluded). Native share-sheet use is capability-checked with download fallback; backup reminders, Settings backup status and Storage health status (Healthy/Warning/Error, last backup, next reminder) are active. Clearing browser data, eviction, or losing the device can still lose observations without a manual backup.

The agreed mobile baseline is **Android 13+ / Chrome for Android 159+**. The recorded minimum-performance device is a **moto g82 5G (Android 13, Chrome 159.0.8154.112)**; four benchmark reports showed 113.1–114.4 ms median native PBKDF2 derivation. On 2026-12-25 the project owner approved PBKDF2-HMAC-SHA-256 at 600,000 iterations for production credential wrapping. **Settings → PIN KDF benchmark** remains available for local synthetic-input latency measurement without accepting a PIN, saving results or changing security settings. See [Platform baseline and local KDF benchmark](docs/platform-and-kdf-benchmark.md) for measurements and procedures. Keep Chrome updated; 159 is the requested minimum, not a claim about the latest release.

Security and data-format decisions still requiring explicit review before their respective phases are tracked in [the implementation plan](docs/implementation-plan.md). Phase 3 and Phase 4 gates are resolved; PWA/service-worker cache policy (Phase 5) and CSP/release checks (Phase 6) remain open. Backup format, scope, KDF, CSV formula safety, reminder and storage-health decisions are documented in [backup-and-export.md](docs/backup-and-export.md).

## Scope and implementation notes

This specification is being delivered incrementally; the application now uses encrypted local persistence with Phase 4 manual backups, restore, monthly exports, sharing fallback and backup reminders. PWA/offline lifecycle work (Phase 5) and hardening/release checks (Phase 6) remain. Future analytics and pattern exploration may be considered later, but should not delay the core tracker.

Where a decision still needs a technical spike or product confirmation, it is explicitly identified in the relevant document under **Open decisions and implementation notes**. The developer must not silently make a choice that weakens security or changes user data semantics.
