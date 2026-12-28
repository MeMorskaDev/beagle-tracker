# Beagle — Implementation Plan

## 1. Delivery approach

Build Beagle incrementally. Each phase should leave the application in a working, testable state. Do not treat security, backup and recovery as optional polish.

The phases below are a proposed sequence, not fixed calendar estimates. The developer should estimate effort after a short technical spike.

## 2. Phase 0 — Repository and engineering foundation

### Tasks
- Create public GitHub repository `beagle-tracker`.
- Establish the single-repository structure.
- Initialise TypeScript, React, Vite and Tailwind CSS.
- Configure formatting, linting and type-checking.
- Configure Vitest, React Testing Library and Playwright.
- Add GitHub Actions CI workflow.
- Configure GitHub Pages deployment and Vite base path.
- Add initial README and documentation set.
- Add a minimal app shell with Beagle geometric mark, muted teal accent and system font.

### Acceptance criteria
- Local development server runs.
- CI runs lint, type-check, tests and production build.
- Successful `main` build deploys to the GitHub Pages URL.
- No personal data or secrets exist in repository or build output.

### Phase 0 execution notes

- The existing starter source was retained and repaired rather than replaced. The shell uses the `/beagle-tracker/` Vite base path and provides a small calendar/settings navigation surface with no health-record storage.
- Client-side navigation uses hash URLs so a direct reload of a section works on static GitHub Pages without a server-side SPA fallback.
- PWA/service-worker registration remains in Phase 5 so the eventual cache policy can be implemented and tested alongside offline support, rather than shipping an incomplete cache configuration.
- CI and deployment are gated in one workflow: the Pages artifact is produced only by a passing `main` build. The repository must have GitHub Pages configured to use GitHub Actions.
- This checkout has no Git remote metadata, so remote repository creation, branch protection and a live Pages deployment cannot be verified locally.

### Decisions and risks to resolve before later phases

These are implementation gates, not permission to weaken the documented privacy or data-integrity requirements:

1. **Encrypted record concurrency (Phase 3 — resolved):** collection revision compare-and-swap inside the atomic IndexedDB replacement transaction still rejects stale writers, and an exclusive Web Locks lease enforces one active unlocked session across tabs. A second tab cannot unlock until the active tab locks or closes. Stale writers fail explicitly; drafts remain in memory with an explicit error and are never blindly overwritten/retried. This app has no cross-device synchronization.
2. **Key derivation and recovery format (Phase 3 — resolved):** the recorded minimum-performance device is a moto g82 5G (Android 13, Chrome 159.0.8154.112). Four benchmark reports on 2026-12-25 showed 113.1–114.4 ms median native PBKDF2 `deriveKey` latency. The project owner approved PBKDF2-HMAC-SHA-256 at 600,000 iterations; recovery keys use 160 bits encoded as grouped Crockford Base32 with a CRC-16/CCITT-FALSE checksum, as documented in `security-design.md` and `platform-and-kdf-benchmark.md`.
3. **Backup scope (Phase 4 — resolved):** full backups contain all observations (including notes, statuses and historical tag snapshots), current/historical tag definition metadata and format/app/compatibility metadata. They exclude PIN, recovery key, DEK/session keys, wrapped credentials, backup password, UI preferences and reminder metadata. Full restore replaces observations only and preserves current credentials, preferences and reminder settings. See `backup-and-export.md` §11.
4. **Backup KDF and export behavior (Phase 4 — resolved):** backup passwords use the reviewed PBKDF2-HMAC-SHA-256 600,000-iteration KDF with a fresh 128-bit salt and AES-256-GCM with a fresh 96-bit IV; the container records KDF parameters. Monthly encrypted JSON reuses this workflow with a distinct kind/month format. Sharing is used only when `navigator.canShare({ files })` allows it; cancellation/failure falls back to download and the UI only claims share success after the share promise resolves. A successful share resolution or fallback download updates the reminder timestamp; monthly exports do not. See `backup-and-export.md` §11.
5. **Transactional replacement and migration (Phases 3–4 — resolved):** Phase 3 v1→v2 migration and transactional rollback are implemented/tested. Phase 4 restore validates/decrypts before any write, then uses the existing encrypted repository's atomic IndexedDB transaction and revision compare-and-swap, queued through the observation store behind pending writes. Validation/decryption/quota/transaction/conflict failures leave existing observations unchanged and preserve the previous in-memory state. See `backup-and-export.md` §11.
6. **Offline/update cache policy (Phase 5 — resolved):** the service worker precaches only an explicit allowlist of `index.html`, built `assets/**/*.{js,css}`, `config/tags.yaml`, `manifest.webmanifest`, `favicon.svg` and public `icons/*.png`, with no runtime caching routes and a navigation fallback limited to the app base path. Updates use `registerType: 'prompt'` (`skipWaiting: false`, `clientsClaim: true`), show a ready notice, and activate only after user confirmation plus checks for no active day editor, settled pending writes and no failed unsaved state. See [pwa-and-offline.md](pwa-and-offline.md) §3–5.
7. **Note-only summary count (Phase 2 — resolved):** a note-only period counts as unrecorded status while retaining its note. The summary includes all dates in the selected month, including future dates.
8. **Cross-tab lock behavior (Phase 3 — resolved):** one active unlocked session is allowed at a time via Web Locks. A new tab is blocked with an explicit message; locking or closing the active tab releases the lease. This avoids unsaved edits in another tab and preserves drafts in the active session.
9. **CSV spreadsheet safety (Phase 4 — resolved):** cells beginning with `=`, `+`, `-`, `@`, tab or CR are prefixed with one apostrophe before RFC 4180 quoting. This is predictable and prevents spreadsheet formula execution; documented in `backup-and-export.md` §11.
10. **Content Security Policy (Phase 6 — resolved):** production builds inject an early meta policy from `config/content-security-policy.txt`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`. It is injected only for the build because Vite’s development server injects inline scripts and HMR websockets; the deployed build is tested for CSP enforcement and zero violations during setup, editing, Settings and encrypted export. GitHub Pages cannot set arbitrary response headers, so `frame-ancestors`/HSTS-style headers are not available and this limitation is documented. `npm run verify:release` asserts the CSP and public build contents in CI.
11. **Last-known-good tag configuration (Phase 1 — resolved):** storing only validated public tag configuration in browser local storage. A malformed/unavailable update falls back to that copy with a warning; if neither source is valid, the calendar shows a blocking configuration error.

Do not select security parameters or alter backup/recovery semantics implicitly while implementing later phases.

## 3. Phase 1 — Domain model, configuration and calendar

### Tasks
- Implement TypeScript domain types.
- Implement date-only utilities and Monday-first month grid.
- Add `config/tags.yaml` with C, D and A definitions.
- Validate YAML and implement last-known-good fallback.
- Implement calendar navigation and Today.
- Implement responsive calendar cells and Morning/Evening indicators.
- Implement tag legend.
- Implement empty-state welcome hint.
- Add Light/Dark/System theme and text-size setting foundations.

### Acceptance criteria
- Calendar defaults to current month.
- Previous/Next/Today work across year boundaries.
- Monday is first day.
- Future dates are read-only.
- Day cells show Good check or symptom tag codes in Morning/Evening order.
- Invalid YAML does not crash the app.
- Tag snapshots preserve historical labels and colours.

### Phase 1 execution notes

- Added date-only utilities that use device-local calendar fields, Monday-first grids, year/leap-year handling and future-date marking.
- Added typed observation/tag models. A note-only period is valid; status is optional, and an empty status-plus-note period remains absent. The note-only monthly-summary count was subsequently resolved in Phase 2 below.
- Added the three public tag definitions in `config/tags.yaml`, strict YAML validation, a last-known-good local cache and a runtime warning/blocking error path. Vite serves the source YAML in development and emits it as `dist/config/tags.yaml` for static hosting.
- Added current-month navigation, Today, a tag legend, weekend tinting and Light/Dark/System plus Small/Medium/Large persisted preferences.
- No observations are persisted yet. Encryption and data-entry gates remain unchanged.

## 4. Phase 2 — Observation editing and monthly summary

### Tasks
- Implement date bottom-sheet editor.
- Implement independent Morning and Evening records.
- Implement Good/tag mutual exclusion.
- Implement multiple tags.
- Implement period-specific notes and collapsed/expanded behaviour.
- Implement clear-period and confirmed delete-day.
- Implement autosave UI states and stale-write protection.
- Implement monthly summary calculations.
- Add Saturday/Sunday subtle tint.
- Add accessibility labels, keyboard handling and focus states.

### Acceptance criteria
- User can add, edit and clear either period independently.
- Notes persist with the correct period.
- Good and symptoms cannot coexist in one period.
- Autosave never reports success before persistence completes.
- Monthly summary matches all documented counting rules.
- No horizontal scrolling at supported screen sizes.

### Phase 2 execution notes

- Implemented a native modal date bottom sheet with independent Morning/Evening fields, mutually exclusive Good/multi-tag selection, period-specific expandable notes, clear-period and confirmed delete-day actions. Future dates cannot be opened for editing.
- Calendar cells now show Morning then Evening status indicators. Historical snapshots remain readable in the editor, legend and summary; editing a note does not rewrite tag snapshots.
- Added a collapsible monthly summary. Product confirmed that note-only periods count as unrecorded status. All dates in the selected month, including future dates, contribute two possible periods.
- Added a single session-scoped write service with serialized asynchronous repository replacements, revision-based stale-completion protection, retained failed drafts and explicit retry. Deletion uses the same queue, preventing earlier writes from resurrecting cleared records.
- **Security boundary:** this phase uses an in-memory demo repository only. Edits survive Calendar/Settings navigation but disappear on reload. The UI warns to use synthetic data and says “Applied in memory only”, never “Saved”. No observation data is written to local storage, IndexedDB or the network.
- Native modal behavior is supplemented with keyboard focus wrapping, Escape handling and focus restoration. Narrow-screen/large-text layout, independent editing, note reopening, deletion and session-only behavior are covered by Chromium E2E tests; write failures and delayed/outdated completions are covered by unit/component tests.
- **Deferred acceptance:** durable persistence and transaction-backed “Saved” states require Phase 3's encrypted repository and storage-failure tests. The in-memory adapter is not a substitute for that gate. Multi-tab concurrency also remains a Phase 3 design gate.

## 5. Phase 3 — Security and encrypted local persistence

### Tasks
- Design and implement IndexedDB/Dexie schema.
- Implement DEK generation and AES-256-GCM encryption.
- Implement PIN KDF and DEK wrapping.
- Implement recovery-key generation, checksum and key wrapping.
- Implement first-run setup wizard.
- Implement unlock and forgotten-PIN recovery.
- Implement PIN change and recovery-key regeneration.
- Implement retry throttling.
- Implement inactivity lock and Lock now.
- Implement encrypted observation repository.
- Request persistent storage and implement storage health view.
- Add migration framework and failure handling.

### Acceptance criteria
- No plaintext observation data, PIN or recovery key is stored.
- PIN and recovery key both unlock the same data.
- PIN change and recovery-key regeneration preserve all observations.
- Failed authentication does not mutate data.
- Auto-lock and throttling work across reload/background resume.
- IndexedDB failures are visible and never produce false Saved state.
- Security design and KDF parameters are documented and reviewed.

**Gate:** Do not use real personal data until encryption, recovery, persistence and lock tests pass.

### Phase 3 execution notes — storage/encryption foundation increment

- Added Dexie and a versioned ciphertext-only storage foundation. Physical records have fresh opaque random IDs and no date/period/status/tag indexes. A small metadata record holds an opaque vault ID, revision and encrypted manifest, not observation fields or credentials.
- Added Web Crypto AES-256-GCM DEK generation, JSON encryption/decryption and independent DEK wrapping/unwrapping primitives. Each encryption/wrap requests a fresh random 96-bit IV; format, record identity and vault/operation context are authenticated. Normal unwrapping returns a non-exportable session key; authenticated credential rewrapping can explicitly request a short-lived exportable key. PIN/recovery derivation is **not** implemented or implicitly configured.
- Added validation before replacement and after decryption, including unique date/period and observation IDs, valid date-only values, statuses, historical tag snapshots and note-only records. The authenticated manifest verifies the expected collection of physical records before exposing observations.
- Replacements validate/encrypt before the IndexedDB transaction, then atomically compare revisions and replace records/manifest. Completion is acknowledged only after the full Dexie transaction completes. Failed record or metadata writes roll back; no error path resets/deletes the database. Stale cross-tab writers cannot silently overwrite a newer revision.
- Added explicit rejection of unsupported database/payload versions and a versioned migration entry point. The initial schema is v1; there is no released older encrypted format to migrate. Transactional migration rollback is tested, but this is not a claim of compatibility with an earlier production format.
- Added Settings storage health, origin-level usage/quota estimates and an explicit user-triggered persistent-storage request. Unsupported APIs, permission refusal and errors are visible. Permission reduces eviction risk but does not prevent manual clearing or replace backups.
- Added synthetic tests for encryption/key wrapping, input validation, raw ciphertext storage, duplicate prevention, rollback, wrong-key/corrupt-data preservation, unsupported versions, transaction completion and concurrent writers. Chromium also exercises native IndexedDB in two tabs and reopening committed records after reload. Unit tests use fake IndexedDB; real-device quota exhaustion and interrupted migrations still need device-level testing.
- **Activation was gated at this increment:** the application still used the Phase 2 in-memory observation provider until credential setup could atomically associate recoverable wrapped keys with the vault. Existing demo entries were not migrated or silently persisted.
- **Following increments:** recorded the minimum-performance physical device and reviewed the PIN KDF benchmark; agreed the recovery encoding/checksum and one-active-session cross-tab behaviour; implemented credential metadata, setup/unlock/recovery and changes, persisted throttling, session lock coordination and encrypted-provider integration. See the final increment notes below and [Platform baseline and local KDF benchmark](platform-and-kdf-benchmark.md).

### Phase 3 follow-up — platform baseline and benchmark tool

- Recorded the user-selected Android 13+ / Chrome for Android 159+ baseline in shared configuration and the requirements/architecture docs; “latest Chrome” is not used as a moving minimum. Later recorded the minimum-performance moto g82 5G and benchmark results used for production KDF review.
- Added an explicit local Settings KDF benchmark using public synthetic input and native PBKDF2-HMAC-SHA-256. The 600,000-iteration workload comes from OWASP guidance; after physical-device measurement and explicit review it was approved for production credential wrapping on 2026-12-25.
- No real PIN is accepted, no key material is exposed and no benchmark result/browser identification is automatically stored or transmitted. Backgrounding, navigation and Stop invalidate incomplete runs; native operations already in progress must settle before another run begins. Reports do not claim target-device verification.
- Added deterministic service/component tests plus a native Chromium benchmark E2E test. Desktop/CI test results are not presented as Android measurements or used to approve production KDF parameters. After approval, the development-only benchmark tool and its tests were removed from the released UI during the Settings refinement; see [Platform baseline and local KDF benchmark](platform-and-kdf-benchmark.md) for the retained measurements and review record.

### Phase 3 final increment — complete

- **KDF and credentials:** implemented PBKDF2-HMAC-SHA-256 at 600,000 iterations with unique 128-bit salts, AES-256-GCM DEK wrapping, separate PIN/recovery wrappers, credential metadata validation, atomic setup, unlock, forgotten-PIN recovery (sets a new PIN), authenticated PIN change and two-step recovery-key regeneration with saved-key confirmation.
- **Recovery key:** implemented 160-bit random key generation, Crockford Base32 encoding in nine 4-character hyphenated groups, CRC-16/CCITT-FALSE checksum, normalization/validation UX, copy/download, and no plaintext persistence.
- **Throttling:** implemented persisted progressive PIN delays (1–3 none, 4=5s, 5=15s, 6=30s, 7=1m, 8+=5m) in credential metadata; retry state survives reload; successful PIN resets it; wrong recovery keys do not mutate records.
- **Locks and session:** implemented 5-minute default auto-lock (1/5/10/15/30 choices persisted), meaningful-interaction reset, suspended/background resume check, `Lock now`, lock-after-pending-writes with failed-write protection, and one-active-unlocked-session-at-a-time across tabs using Web Locks.
- **Persistence activation:** Dexie schema v2 adds a credentials store via migration; the encrypted observation repository is now active after setup/unlock. The temporary hardcoded demo lock screen was removed. Settings provides PIN change, recovery-key regeneration, auto-lock and storage health (the development-only local benchmark was later removed); the calendar reports durable “Saved to encrypted device storage” only after transaction completion.
- **Verification:** unit/integration tests cover KDF/wrapping, recovery encoding, credential lifecycle, throttling persistence, rollback, migration, auto-lock timing, lock wait on writes, write failures and no plaintext at rest. Chromium E2E covers setup, encryption-at-rest inspection, reload persistence, unlock, recovery with new PIN, persisted throttling, PIN change, recovery-key replacement, exclusive cross-tab session, auto-lock, edit/delete flows and legacy storage concurrency. Full physical-device flow testing is tracked in the Phase 6 release checklist; backups were delivered in Phase 4 below.

**Phase 3 status:** complete. The phase gate (encryption, recovery, persistence and lock tests passing) is met. Real data must still be backed up manually using the Phase 4 backup tools; clearing browser data or losing the device without a backup loses the vault.

## 6. Phase 4 — Backup, restore and exports

### Tasks
- Define versioned full-backup format.
- Implement encrypted JSON backup with separate password.
- Implement plaintext JSON backup with warning.
- Implement full restore with preview and confirmation.
- Validate before replacing data; implement safe transactional replacement.
- Implement monthly JSON and CSV.
- Implement monthly PNG calendar rendering.
- Implement Web Share API and download fallback.
- Implement backup reminders and Settings status.

### Acceptance criteria
- Encrypted backup restores with correct password.
- Wrong password/corrupt file leaves existing data unchanged.
- Full restore replaces only after confirmation.
- Monthly JSON/CSV are scoped to selected month.
- CSV is UTF-8 and one row per recorded period.
- PNG includes calendar, legend and summary; excludes notes.
- Share fallback works.
- Reminder timestamp updates only after successful export.

**Gate:** Backup/restore must pass on a clean browser profile before production use.

### Phase 4 execution notes — complete

- **Full backup format:** added versioned JSON docs (`beagle-backup` format version 1) with all observations, notes, statuses, snapshots, tag definitions, export timestamp, app version and compatibility metadata. Plaintext JSON is inspectable; encrypted JSON uses the separate backup password with PBKDF2-HMAC-SHA-256 (600,000 iterations, unique 128-bit salt), AES-256-GCM (unique 96-bit IV, 128-bit tag), authenticated container AAD and documented KDF metadata. No PIN/recovery/DEK/credentials or password are included.
- **Restore:** automatic encrypted/plaintext detection, strict validation and decryption before preview, timestamp/count/day preview, explicit replacement warning/checkbox confirmation, and transactional observation-only replacement preserving current credentials/preferences/reminder metadata. Malformed, unsupported, monthly-export, wrong-password, corrupt and failed restores leave existing data unchanged. Duplicate identities, invalid dates/statuses/tags, note type/size limits and envelope metadata mismatches are rejected.
- **Monthly exports:** JSON (encrypted or plaintext, clearly marked `monthly-export` with month identifier and scoped observations), CSV (UTF-8, one row per recorded observation, quoted/escaped, formula-prefix safety, unrecorded periods excluded), and local high-resolution Canvas PNG (light background, brand mark, month grid, Morning/Evening indicators, tag colours/legend, summary, notes/security excluded). Monthly exports do not update backup metadata.
- **Sharing:** Web Share API file-capability check, share resolution handling, download fallback for unsupported/cancelled/failed sharing, and no success claim unless share resolves or fallback download succeeds.
- **Reminders/storage:** localStorage reminder metadata with default 30-day interval, configurable enable/interval, app-open nonintrusive overdue banner, dismiss-for-day and export-now link, last-backup/next-reminder display, and timestamp update only after successful full-backup delivery. Storage health now shows Healthy/Warning/Error in addition to persistence policy, usage/quota, last backup and next reminder. Settings shows app version.
- **Verification:** unit/integration tests cover encrypted/plaintext backup round-trips, wrong password/corruption/version/validation failures, monthly JSON scoping/encryption, CSV escaping/UTF-8/formula safety, PNG drawing/content/exclusions, share/download fallbacks, reminder metadata/timestamp rules, store restore serialization/rollback, and component flows. Chromium E2E verifies encrypted backup download, reminder metadata update, monthly CSV/PNG downloads, clean-context wrong-password rejection, confirmed restore and restored data/notes, and that restore does not change backup metadata. Physical Android flow verification is tracked in the Phase 6 release checklist.

**Phase 4 status:** complete. Automated clean-profile Chromium export/restore coverage passes; physical-device flow testing and release hardening remain Phase 6.

## 7. Phase 5 — PWA, offline and update lifecycle

### Tasks
- Configure manifest, icons and service worker.
- Cache application shell and static configuration only.
- Verify offline CRUD and exports.
- Implement install guide and Settings re-entry.
- Implement update checks and ready notification.
- Implement safe update activation after confirmation/restart.
- Ensure active edits and pending writes are not interrupted.
- Add browser compatibility messaging.

### Acceptance criteria
- App is installable on supported Android Chrome.
- After first successful load, all Phase 1 core functions work offline.
- No personal data enters Cache Storage.
- Offline use continues with last valid cached app/config.
- Update application does not interrupt an active edit.
- Unsupported browsers show a friendly message.

### Phase 5 execution notes — complete

- **Manifest, icons and service worker:** added `vite-plugin-pwa` with a standalone manifest (`start_url`/`scope` relative to the `/beagle-tracker/` base), 192/512 any icons, a 512 maskable icon, Apple touch icon and favicon; icons are reproducibly generated from the brand mark geometry. The generated Workbox service worker precaches only the explicit public app-shell allowlist (including `config/tags.yaml`, manifest and icons) with no runtime caching routes, limited navigation fallback, `skipWaiting: false` and `clientsClaim: true`. See [pwa-and-offline.md](pwa-and-offline.md).
- **Offline verification:** production-preview Chromium E2E confirms offline reload/unlock from the cached shell, cached public tag loading, offline observation CRUD, month navigation, offline CSV/PNG and encrypted full-backup downloads, and verifies that Cache Storage contains only allowlisted public files and no synthetic notes, PIN, recovery key or backup password. A build verifier (`npm run verify:pwa`, run in CI) validates manifest fields, icon dimensions and the precache allowlist.
- **Updates and safety:** update checks run at launch, hourly while online, on browser `online`, and manually in Settings. A waiting worker produces a ready notice and confirmation action; activation waits for pending `ObservationStore` writes, blocks while a day editor is open or a write is failed, then sends `SKIP_WAITING` and reloads on controller change. E2E simulates a deployed worker update, verifies the open editor is not interrupted, and confirms activation reload preserves data.
- **Installation and compatibility:** added skippable first-visit installation guidance with PIN/recovery explanation, Settings re-entry, install-prompt capture only on user action and dismiss persistence. Added a capability/UA compatibility gate with friendly unsupported messages for Firefox and Samsung Internet and missing Web Crypto/IndexedDB/Web Locks, plus a non-blocking Service Worker notice; E2E verifies the Firefox message without starting the tracker or touching data.
- **Verification:** added unit/component tests for compatibility detection, update-manager lifecycle/errors, install-guide persistence, provider safety guards and PWA Settings/notice UI, plus the production-preview PWA E2E suite. Physical Android Chrome install, offline and update verification is tracked in the Phase 6 release checklist.

**Phase 5 status:** complete. Automated production-build PWA/offline coverage passes; physical-device flow verification and release hardening remain Phase 6.

## 8. Phase 6 — Hardening, accessibility and release

### Tasks
- Complete unit, integration, component and E2E coverage.
- Test target Android Chrome device(s).
- Test desktop Chrome.
- Test storage quota and persistence-denied scenarios.
- Test migration failure/recovery.
- Complete keyboard and screen-reader review.
- Verify WCAG 2.2 AA target as far as practical.
- Review CSP, dependency footprint and public build contents.
- Verify backup and recovery instructions.
- Prepare release notes and user guide.

### Acceptance criteria
- All release-blocking tests in `testing-strategy.md` pass.
- No critical/high unresolved security defects.
- No data-loss defect remains open.
- No personal data or secrets appear in GitHub or service-worker cache.
- Production deployment succeeds from `main`.
- User can install, unlock, record, export, restore and use Beagle offline.

### Phase 6 execution notes — complete (manual physical sign-off tracked)

- **CSP and security headers:** added `config/content-security-policy.txt` and a build-only Vite `transformIndexHtml` plugin that injects the meta policy immediately before resources load. The policy restricts all resource types to `'self'` (with `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`), has no `unsafe-inline`, `unsafe-eval`, wildcards or remote sources, and was verified against the production preview: inline script injection is blocked and setup, editing, Settings and encrypted backup export complete with zero `securitypolicyviolation` events. Because GitHub Pages cannot set arbitrary response headers, the policy is meta-delivered and `frame-ancestors` is unavailable; this limitation is documented in the release notes/checklist.
- **Accessibility:** updated light palettes (`--muted #5b716c`, `--accent #237463`) and dark primary-button text (`--on-accent`) to meet WCAG AA contrast, removed low-contrast outside-day opacity, aligned focus outlines with the accent colour and added reduced-motion support. Added minimum 44px targets for brand/nav controls, full accessible names for calendar day buttons (date, Morning/Evening status/note presence and read-only state), and consistent responsive text. Automated `@axe-core/playwright` scans with WCAG 2.0/2.1/2.2 A/AA tags pass on setup, recovery key, calendar with expanded legend/summary/export panels, day editor, Settings and dark mode; keyboard tab/navigation, focus, large-text reflow at 320px and touch-target height checks pass. Manual screen-reader and physical-device checks are listed in [release-checklist.md](release-checklist.md).
- **Storage, quota and migration hardening:** added unit tests for storage-health sanitisation/request semantics and high-usage Warning/Healthy states, VaultGate storage/unsupported-version error UI retry, and E2E coverage showing quota failure never reports Saved, retains the draft, blocks locking and succeeds on explicit Retry; persistence-denied `navigator.storage` shows Best effort/Warning and a denial message; a future IndexedDB schema is not downgraded/reset and preserves stored data. Existing v1→v2 migration and aborted-migration rollback tests remain.
- **Dependency and build review:** moved `react` to runtime dependencies, added only `@axe-core/playwright` as a dev dependency, and added `npm audit --omit=dev --audit-level=high` to CI (zero production vulnerabilities; four moderate dev-only transitive advisories in the `vite-plugin-pwa`/`workbox-build`/`glob`/`minimatch` build chain are documented for the next tooling update, with no runtime impact). Added `npm run verify:release` / `scripts/verify-release-build.mjs` to assert CSP equality, strict directives and placement, allowlisted `dist` files, no source maps/env/key/log files, no inline scripts/handlers/styles or remote HTML resources, matching public tag YAML and absence of secret/test markers.
- **Documentation and verification:** added [user-guide.md](user-guide.md), [release-notes.md](release-notes.md) and [release-checklist.md](release-checklist.md); expanded backup/recovery operational instructions and testing-strategy Phase 6 coverage. Automated suite after the Settings refinement: 147 unit/component tests, 25 Chromium E2E tests (including production-preview CSP/axe/hardening/PWA flows and emulated Android Pixel 7 viewport), `verify:pwa` (46 checks) and `verify:release` (101 checks). Physical Android Chrome/desktop Chrome flows, manual screen-reader sign-off and live Pages deployment confirmation require the release owner and are tracked in the checklist.

**Phase 6 status:** implementation, automated hardening and release documentation complete; manual physical-device/screen-reader sign-off and deployment confirmation are the remaining owner release gates in [release-checklist.md](release-checklist.md).

### Post-Phase-6 Settings refinement

- **Settings layout:** reorganized Settings into collapsible native `<details>` sections — Appearance (open by default), Backup and restore, Monthly exports, Security and recovery, Storage health, and Offline, installation and updates — with summary hints, large touch targets and reduced scrolling. Backup reminder navigation now auto-opens and focuses Backup and restore.
- **Monthly exports:** moved from the Calendar page to **Settings → Monthly exports** with independent Previous/Next/This month controls. Exports still scope to the selected month only; the calendar now focuses on observations, summary and the tag legend.
- **KDF benchmark removal:** removed the development-only PIN KDF benchmark panel, service, unit/component tests and E2E journey after the production KDF parameters were approved and documented. Historical measurements and the review decision remain in [platform-and-kdf-benchmark.md](platform-and-kdf-benchmark.md); `SecuritySettingsPanel` and recovery-key display no longer depend on benchmark styles or code.
- **Calendar readability:** enlarged Good check marks, replaced tiny plain symptom codes with larger compact badges carrying each tag’s colour underline, and tinted the entire day cell with a soft green when both Morning and Evening are Good. Check marks and tag codes remain visible so status is never conveyed by colour alone; accessible names include period status, tag codes and names, note presence and read-only state, with contrast checked by axe scans.
- **Verification:** updated unit/component and E2E suites for collapsible sections, Settings-based monthly exports and calendar status states (147 unit/component tests, 25 Chromium E2E tests including axe scans, all-Good highlighting, backup-reminder section navigation and offline export flows); build, `verify:pwa` and `verify:release` remain green.

## 9. Dependencies and sequencing

- Calendar/domain model should precede observation UI.
- Observation rules should be stable before summary and export logic.
- Encrypted persistence should be implemented before real data entry.
- Backup format should be versioned before release.
- PWA caching must be designed with the privacy boundary from the start.
- Update activation depends on safe persistence and migration behaviour.
- Security and backup gates must pass before real personal records are entered.

## 10. Suggested issue breakdown

Create GitHub issues grouped by phase:
- Foundation and CI/CD.
- Calendar and date utilities.
- Tag YAML and snapshots.
- Observation editor and autosave.
- Monthly summary.
- Themes and accessibility.
- IndexedDB and migrations.
- Encryption and key hierarchy.
- PIN/recovery and lock.
- Full backup and restore.
- Monthly exports and sharing.
- PWA/offline/update.
- Hardening and release.

Each issue should include acceptance criteria and tests. Keep security-sensitive work reviewed before merge.

## 11. Definition of Done

A feature is done when:
- Acceptance criteria are met.
- Unit/component/E2E tests are added at the appropriate level.
- Accessibility and responsive behaviour are considered.
- Errors and edge cases are handled.
- No personal data or secrets are logged or committed.
- Documentation is updated.
- CI passes.
