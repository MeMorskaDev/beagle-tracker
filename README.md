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

Phase 2 adds a date bottom-sheet editor, independent Morning/Evening statuses and notes, multi-tag selection, clear/delete actions, serialized asynchronous demo writes with error/retry states, and a monthly summary. Note-only periods count as unrecorded status. Phase 1 calendar, validated tag configuration and persisted appearance preferences remain available.

**Demo only: use synthetic data.** Observations are held in memory, survive Calendar/Settings navigation and disappear on reload. They are not written to browser storage or sent over the network. The UI reports “Applied in memory only”, not a durable save. Encrypted observation persistence and PIN/recovery are not activated in the application yet; backups and offline support are not implemented. **Do not enter real health information until the Phase 3 security and persistence gate passes.**

Phase 3 has started with a tested, not-yet-activated encrypted-storage foundation: Dexie schema, Web Crypto AES-256-GCM and DEK wrapping primitives, validated encrypted records, atomic replacements and cross-tab stale-write detection. Settings now exposes origin-level storage health and a user-triggered persistent-storage request. PIN/recovery setup, KDF parameters, throttling and lock integration are still pending; browser storage permission does not save demo observations. See the [Phase 3 execution notes](docs/implementation-plan.md#phase-3-execution-notes--first-increment-not-complete) for the activation gates and remaining work.

The agreed mobile baseline is **Android 13+ / Chrome for Android 159+**; physical-device certification is still pending. **Settings → PIN KDF benchmark** runs an opt-in synthetic-input latency test on the current device without accepting a PIN, saving results or approving security parameters. Use the [physical-device benchmark guide](docs/platform-and-kdf-benchmark.md) to collect the measurements required before production KDF selection. Keep Chrome updated; 159 is the requested minimum, not a claim about the latest release.

Security and data-format decisions still requiring explicit review before their respective phases are tracked in [the implementation plan](docs/implementation-plan.md). These include measured key-derivation settings, recovery-key encoding/checksum, encrypted-record concurrency, and the exact scope of backup metadata and tag history.

## Scope and implementation notes

This specification is being delivered incrementally; the application remains at the Phase 2 demo boundary while the Phase 3 storage/security foundation is developed and tested. Future analytics and pattern exploration may be considered later, but should not delay the core tracker.

Where a decision still needs a technical spike or product confirmation, it is explicitly identified in the relevant document under **Open decisions and implementation notes**. The developer must not silently make a choice that weakens security or changes user data semantics.
