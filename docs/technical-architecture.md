# Beagle — Technical Architecture

## 1. Architecture overview

Beagle is a static, client-side Progressive Web App. It has no application server, cloud database or user account system.

```text
Android Chrome / Desktop Chrome
        |
        v
React + TypeScript UI
        |
        +---- Domain logic (dates, observations, summaries, tags)
        |
        +---- Application services
        |        +---- PIN / key management
        |        +---- Encryption
        |        +---- Backup / restore / export
        |        +---- PWA update coordination
        |
        +---- Persistence adapter
                 |
                 v
             IndexedDB
             (Dexie.js; encrypted application payloads)

GitHub Pages serves static assets only:
HTML, JS, CSS, manifest, service worker, icons and public YAML configuration.
```

## 2. Technology stack

| Area | Technology |
|---|---|
| Language | TypeScript |
| UI | React |
| Build | Vite |
| Styling | Tailwind CSS |
| Local database | IndexedDB |
| IndexedDB wrapper | Dexie.js |
| Cryptography | Web Crypto API |
| Tag configuration | YAML |
| PWA | Vite PWA Plugin |
| Hosting | GitHub Pages |
| CI/CD | GitHub Actions |
| Unit/integration tests | Vitest |
| Component tests | React Testing Library |
| End-to-end tests | Playwright |

Pin exact dependency versions through the lockfile. Keep dependencies minimal and actively maintained.

## 3. Suggested repository structure

```text
beagle-tracker/
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── deploy.yml
├── public/
│   ├── icons/
│   ├── favicon.ico
│   └── manifest.webmanifest
├── config/
│   └── tags.yaml
├── src/
│   ├── app/
│   ├── components/
│   ├── pages/
│   ├── features/
│   │   ├── calendar/
│   │   ├── observations/
│   │   ├── summary/
│   │   ├── backup/
│   │   ├── security/
│   │   └── settings/
│   ├── services/
│   │   ├── database/
│   │   ├── encryption/
│   │   ├── storage/
│   │   ├── export/
│   │   └── updates/
│   ├── config/
│   ├── hooks/
│   ├── types/
│   └── utils/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── docs/
│   ├── product-requirements.md
│   ├── technical-architecture.md
│   ├── data-model.md
│   ├── security-design.md
│   ├── backup-and-export.md
│   ├── testing-strategy.md
│   └── implementation-plan.md
├── README.md
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
└── tailwind.config.ts
```

The documentation may be placed at repository root or under `docs/`; keep links in README correct.

## 4. Architectural boundaries

Keep these concerns separate:

1. **Presentation layer:** React components, calendar, editor, settings, dialogs and toasts.
2. **Domain layer:** observation rules, date handling, tag snapshots, monthly calculations and validation. This layer should be testable without React or IndexedDB.
3. **Application services:** use cases such as save observation, clear period, restore backup, change PIN and export month.
4. **Security layer:** key derivation, encryption/decryption, key wrapping, lock state and retry throttling.
5. **Persistence layer:** Dexie repositories and schema migrations.
6. **Configuration layer:** YAML parsing, validation and last-known-good configuration.
7. **PWA/update layer:** service-worker caching and update coordination.

Do not let UI components directly manipulate raw IndexedDB records or cryptographic primitives.

## 5. Persistence and encryption boundary

All personal observation data, including dates, notes, statuses and tag snapshots, must be encrypted before being written to IndexedDB. Avoid leaving plaintext health details in database indexes or metadata.

The database may contain the minimum metadata required to locate encrypted records and manage schema/version information. Treat even timestamps and record counts as potentially sensitive; minimise them.

See `data-model.md` and `security-design.md` for details.

## 6. Autosave consistency

Phase 2 introduced the `ObservationStore` and asynchronous `ObservationRepository.replaceAll` contract. Phase 3 activates encrypted loading and transaction-backed replacement: the `ObservationStore` runs in `encrypted` mode and reports “Saved to encrypted device storage” only after the Dexie transaction completes. Writes are serialized across the collection (including day deletion), superseded queued revisions are skipped, and failed drafts remain available with Retry. Cross-tab writes are prevented by one exclusive unlocked-session lease plus revision compare-and-swap; a stale writer fails explicitly rather than retrying blindly.

The Phase 3 session layer in `src/services/security/vault-service.ts` owns setup, PIN unlock, recovery-key unlock (with new PIN), PIN change and recovery-key replacement. `VaultGate` mounts the encrypted observation repository only after a successful session, waits for pending writes before locking, and unmounts decrypted state on lock/reload. A Web Locks coordinator enforces one active unlocked tab; a second tab is told to wait until the active one locks or closes. Closing/crashing a tab automatically releases the lock.

- Save changes through a single application service/repository path.
- Use a monotonically increasing revision or per-period write queue to prevent stale asynchronous writes from overwriting newer edits.
- Do not show `Saved` until the IndexedDB transaction has completed.
- Handle quota errors, transaction aborts and unavailable storage explicitly.
- Locking must wait for active writes to settle. If a write fails, preserve the unsaved value in memory while the session remains unlocked and show an explicit error; do not silently discard it.

## 7. Tag configuration

Load `config/tags.yaml` as a static asset and use it as the default configuration when the user has no saved override. User tag settings are stored inside the encrypted vault (`settings` table, Dexie schema version 3) and take precedence over the YAML defaults. Validate both sources with the same schema:
- Unique permanent IDs.
- Unique short codes within active configuration.
- Required name, optional description and required colour.
- Valid colour syntax.
- No malformed values.

If the newly fetched YAML is invalid, continue with the last known valid configuration cached locally. A valid encrypted user configuration remains usable even if the YAML cannot be fetched. On a first-ever load with invalid configuration and no valid cache, show a blocking configuration error rather than rendering unusable tag controls.

`TagConfigurationProvider` shares the active configuration across the calendar, editor, legend, exports and Settings. Successful Settings edits apply immediately. Full backup restore replaces observations and tag configuration atomically. Configuration changes must not rewrite historical tag snapshots.

## 8. PWA and offline behaviour

Use Vite PWA Plugin to generate the manifest and service worker.

After the first successful online load:
- App shell and required static assets are cached.
- App opens offline.
- PIN authentication works offline.
- Current and historical months can be viewed offline.
- Observations and notes can be added/edited offline.
- Autosave works offline.
- Backup and restore work offline.
- Monthly exports work offline.
- Updates require an internet connection.

The service worker must cache application assets and public configuration only. It must never cache personal observations, backup files, PINs, recovery keys or decrypted data.

Implemented policy: the generated Workbox service worker uses an explicit precache allowlist of `index.html`, built JavaScript/CSS, `config/tags.yaml`, `manifest.webmanifest`, `favicon.svg` and `icons/*.png`; there are no runtime caching routes and the navigation fallback is limited to the app base path. A build verifier (`npm run verify:pwa`) checks the manifest, icons and precache allowlist, and production-preview E2E tests exercise offline use while asserting that Cache Storage contains no synthetic personal data. See [PWA, offline and update lifecycle](pwa-and-offline.md).

## 9. Update strategy

- Check for updates at launch and periodically while online.
- Download new app code and YAML configuration in the background.
- Notify the user when an update is ready.
- Apply only after user confirmation or a safe restart.
- Do not interrupt an active edit or pending write.
- If offline, continue using the last successfully cached version.
- Keep database migrations backward-compatible with the update flow and protect data before potentially destructive migration steps.

Implemented behaviour: `registerType: 'prompt'` keeps a newly installed worker waiting. Beagle checks at launch, hourly while online, on `online` and manually from Settings; a waiting update shows a ready notice. Confirmation waits for pending observation writes, blocks while the day editor is open or a write is in the failed state, then sends `SKIP_WAITING` and reloads on controller change. Update checks while offline leave the cached version running.

## 10. GitHub Pages and CI/CD

- Public repository: `beagle-tracker`.
- GitHub Pages URL: `https://<github-username>.github.io/beagle-tracker/`.
- Configure Vite `base` path correctly for the repository subpath.
- One repository contains source, YAML, docs, tests and workflows.
- Every push/merge to `main` runs CI.
- Deployment runs only after required CI checks succeed.
- Production-only hosted environment; no staging site.
- Do not include personal data or secrets in build artifacts.

Suggested workflows:
- `ci.yml`: install from lockfile, format/lint/type-check, unit/integration/component tests, production build, PWA manifest/service-worker verification, release build/CSP/content verification, production dependency audit, Playwright E2E, then deploy from `main` after all checks pass.
- `deploy.yml`: deploy the validated build to GitHub Pages.

Production builds inject a strict meta Content Security Policy from `config/content-security-policy.txt` via a Vite `transformIndexHtml` build plugin (development server scripts/HMR intentionally remain outside the production policy). `scripts/verify-release-build.mjs` (`npm run verify:release`) checks the CSP, allowlisted `dist` files, absence of source maps/secrets/test fixtures and inline code. GitHub Pages cannot set arbitrary response headers, so the policy is meta-delivered and `frame-ancestors` is unavailable.

## 11. Browser support and feature detection

Primary support is Android Chrome; desktop Chrome is supported for development/admin and exports. The user-selected compatibility baseline is Android 13+ with Chrome for Android 159+. This is a target, not a claim of completed physical-device certification. Keep Chrome updated; 159 is the pinned minimum, not an alias for the latest release. `config/platform-target.ts` holds the shared target labels. Capability checks, not user-agent parsing, govern runtime availability of browser APIs. The development-only KDF benchmark used for the 2026-12-25 review was removed from Settings after approval; the historical record remains in `platform-and-kdf-benchmark.md`.

Feature-detect:
- Web Crypto API.
- IndexedDB.
- Persistent storage API.
- Storage estimate API.
- Web Share API and file sharing.
- PWA install support.

If a non-primary browser is detected, show a friendly unsupported-browser message for Firefox and Samsung Internet in Phase 1. Avoid brittle user-agent-only checks where capability detection is more reliable.

Implemented: the compatibility gate blocks Firefox and Samsung Internet with a friendly message and checks required capabilities (secure context/Web Crypto, IndexedDB and Web Locks). Missing Service Workers produce a non-blocking offline notice. The gate never opens, changes or resets stored data, and settings show the current compatibility baseline.

## 12. Performance and reliability

- Keep the initial application bundle small.
- Lazy-load nonessential settings/export screens if useful.
- Avoid remote runtime dependencies and external fonts.
- Render calendar months efficiently; the data volume is expected to be small.
- Do not block the calendar on network access after initial installation.
- Never send personal data to telemetry or third-party services.
- Provide clear recovery/error states for storage, decryption, migration and restore failures.

## 13. Open decisions and implementation notes

1. **Cryptographic KDF parameters (resolved 2026-12-25):** production credential wrapping uses native Web Crypto PBKDF2-HMAC-SHA-256 with 600,000 iterations and unique 128-bit salts, deriving non-extractable AES-256-GCM wrapping keys. The project owner reviewed four benchmark reports on the recorded moto g82 5G and approved these parameters; physical-device flow sign-off is tracked in [release-checklist.md](release-checklist.md). See [the benchmark record](platform-and-kdf-benchmark.md).
2. **Browser support floor (recorded):** the baseline remains Android 13 / Chrome 159+. The recorded minimum-performance device is a moto g82 5G (Android 13, Chrome 159.0.8154.112). Do not assume every phone with those versions has equivalent performance; revisit the hardware floor or parameters explicitly if it changes.
3. **Monthly JSON encryption:** The full backup has a defined encrypted/plain choice. For monthly JSON, implement the same encrypted/plain choice. CSV is a plaintext interoperability format and must display a sensitive-data warning before export.
4. **Data volume:** A simple encrypted-record collection is likely sufficient. Do not over-engineer indexing or sync for a single-user local dataset.
5. **Security limitations:** Client-side PIN and encryption protect stored data against casual access to the browser profile/database, but cannot protect against a compromised device, malicious browser extension, XSS, or a determined attacker with control of the running device. Explain this in security documentation.
6. **Content Security Policy (resolved Phase 6):** production builds inject the strict meta policy from `config/content-security-policy.txt` (same-origin resources only, no inline scripts/styles/eval/remote origins). GitHub Pages cannot set arbitrary headers, so `frame-ancestors` is unavailable; the built policy is verified by `npm run verify:release` and production-preview E2E.
