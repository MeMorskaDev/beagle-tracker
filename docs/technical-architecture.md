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

Phase 2 implements this boundary through `ObservationStore` and an asynchronous `ObservationRepository.replaceAll` contract. The current adapter is explicitly in-memory and demo-only: it does not load or persist observations, and its completion state is “Applied in memory only”, not “Saved”. Session state is owned above routes so navigation does not discard drafts. Writes are serialized across the collection (including day deletion), superseded queued revisions are skipped, and only the current revision can publish completion/error. Failed drafts remain available with Retry. Phase 3 must provide encrypted loading, atomic transaction-backed replacement, cross-tab concurrency and lock coordination before any durable-save claim or real-data use.

The first Phase 3 increment implements the storage side of that contract in `services/storage/encrypted-observation-repository.ts`, but does not activate it in `ObservationProvider`. Explicit initialization refuses to overwrite any existing data. Open reads/decrypts/validates one consistent snapshot and returns both observations and a revision-bound repository. Writes are serialized within an instance and use transactional compare-and-swap across instances/tabs; a stale instance continues to reject writes until its caller reopens/reconciles, rather than automatically overwriting current data. Every replacement re-encrypts the whole small collection with new physical IDs and an authenticated membership manifest. The repository promise resolves after transaction completion. The future session layer must retain drafts and present conflict recovery rather than treat such an error as a normal blind Retry.

Dexie schema version 1 is the initial encrypted-storage foundation. Database open checks the underlying IndexedDB version because Dexie may allow a newer compatible schema while its declared `verno` remains older. Unknown schemas/formats fail closed. Future migrations must append explicit versioned upgrade transactions; failure must preserve the old schema and ciphertext. Key wrapping exists as a low-level Web Crypto operation only: credential policy, atomic setup, unlock/lock and loading into the provider remain pending. Settings storage-health code calls only the browser Storage API and does not open, initialize or unlock a vault.

- Save changes through a single application service/repository path.
- Use a monotonically increasing revision or per-period write queue to prevent stale asynchronous writes from overwriting newer edits.
- Do not show `Saved` until the IndexedDB transaction has completed.
- Handle quota errors, transaction aborts and unavailable storage explicitly.
- Locking must wait for active writes to settle. If a write fails, preserve the unsaved value in memory while the session remains unlocked and show an explicit error; do not silently discard it.

## 7. YAML configuration

Load `config/tags.yaml` as a static asset. Validate it at runtime with a schema:
- Unique permanent IDs.
- Unique short codes within active configuration.
- Required name, description and colour.
- Valid colour syntax.
- No empty or malformed values.

If the newly fetched YAML is invalid, continue with the last known valid configuration cached locally. On a first-ever load with invalid configuration and no valid cache, show a blocking configuration error rather than rendering unusable tag controls.

Configuration changes must not rewrite historical tag snapshots.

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

## 9. Update strategy

- Check for updates at launch and periodically while online.
- Download new app code and YAML configuration in the background.
- Notify the user when an update is ready.
- Apply only after user confirmation or a safe restart.
- Do not interrupt an active edit or pending write.
- If offline, continue using the last successfully cached version.
- Keep database migrations backward-compatible with the update flow and protect data before potentially destructive migration steps.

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
- `ci.yml`: install from lockfile, lint, type-check, unit/integration tests, production build, and any required security checks.
- `deploy.yml`: deploy the validated build to GitHub Pages.

## 11. Browser support and feature detection

Primary support is Android Chrome; desktop Chrome is supported for development/admin and exports. The user-selected compatibility baseline is Android 13+ with Chrome for Android 159+. This is a target, not a claim of completed physical-device certification. Keep Chrome updated; 159 is the pinned minimum, not an alias for the latest release. `config/platform-target.ts` holds the shared target labels. Capability checks, not user-agent parsing, govern availability of the local benchmark.

Feature-detect:
- Web Crypto API.
- IndexedDB.
- Persistent storage API.
- Storage estimate API.
- Web Share API and file sharing.
- PWA install support.

If a non-primary browser is detected, show a friendly unsupported-browser message for Firefox and Samsung Internet in Phase 1. Avoid brittle user-agent-only checks where capability detection is more reliable.

## 12. Performance and reliability

- Keep the initial application bundle small.
- Lazy-load nonessential settings/export screens if useful.
- Avoid remote runtime dependencies and external fonts.
- Render calendar months efficiently; the data volume is expected to be small.
- Do not block the calendar on network access after initial installation.
- Never send personal data to telemetry or third-party services.
- Provide clear recovery/error states for storage, decryption, migration and restore failures.

## 13. Open decisions and implementation notes

1. **Cryptographic KDF parameters:** Use Web Crypto PBKDF2-HMAC-SHA-256 for broad native browser support unless a documented security/performance spike justifies an audited Argon2id WASM implementation. Select and document a work factor based on current OWASP guidance and performance testing on the target Android device. Do not hard-code an arbitrary value without measuring it.
2. **Browser support floor:** The selected baseline is Android 13 / Chrome 159. Record and test a physical minimum-performance device before certifying it; do not claim every phone with those software versions has equivalent performance. The [local KDF benchmark guide](platform-and-kdf-benchmark.md) describes the pending measurements.
3. **Monthly JSON encryption:** The full backup has a defined encrypted/plain choice. For monthly JSON, implement the same encrypted/plain choice. CSV is a plaintext interoperability format and must display a sensitive-data warning before export.
4. **Data volume:** A simple encrypted-record collection is likely sufficient. Do not over-engineer indexing or sync for a single-user local dataset.
5. **Security limitations:** Client-side PIN and encryption protect stored data against casual access to the browser profile/database, but cannot protect against a compromised device, malicious browser extension, XSS, or a determined attacker with control of the running device. Explain this in security documentation.
