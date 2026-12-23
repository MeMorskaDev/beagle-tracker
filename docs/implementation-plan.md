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

1. **Encrypted record concurrency (Phase 3):** the design forbids plaintext date indexes while also requiring unique date/period observations. Decide how the write service serializes or detects conflicting edits across tabs/devices without exposing health fields in IndexedDB. A per-tab queue alone does not protect two tabs.
2. **Key derivation and recovery format (Phase 3):** benchmark PBKDF2-HMAC-SHA-256 on the minimum supported Android Chrome device before choosing/storing work factors; set the support floor. Specify recovery-key alphabet, grouping, checksum algorithm and validation UX before release.
3. **Backup scope (Phase 4):** reconcile “all data required to restore safely” with restore preserving the current PIN/recovery credentials. Specify treatment of UI preferences, backup reminder metadata, historical tag snapshots/definitions and app configuration. Observation restore must not overwrite current security credentials.
4. **Backup KDF and export behavior (Phase 4):** document and measure the separate backup-password KDF; clarify whether monthly encrypted JSON reuses the same backup-password workflow. Confirm what the UI does if native sharing is cancelled and ensure it never implies a send succeeded.
5. **Transactional replacement and migration (Phases 3–4):** define recoverable rollback behavior for quota exhaustion, interrupted restore and schema migration. Validation must finish before replacement, and failure must leave current records unchanged.
6. **Offline/update cache policy (Phase 5):** explicitly allowlist the app shell and public YAML, test that backup/user data and decrypted state never enter Cache Storage, and define safe activation while writes are pending.
7. **Note-only summary count (Phase 2):** resolved: a period may save a note with no Good/Symptoms status. Confirm whether that saved period counts as unrecorded in the monthly summary before implementing summary calculations.
8. **Cross-tab lock behavior (Phase 3):** define whether locking in one open tab must lock all tabs, and how unsaved edits in another tab are handled. Clearing decrypted state in only one tab may not meet the user’s expectation of a locked app.
9. **CSV spreadsheet safety (Phase 4):** CSV quoting prevents malformed columns but does not prevent spreadsheet formula execution. Specify safe handling of note/tag values beginning with formula characters while retaining a predictable export format.
10. **Content Security Policy (Phase 6):** choose a CSP compatible with Vite assets and the eventual service worker. GitHub Pages does not provide arbitrary response-header configuration, so a meta policy may be needed and must be tested against the deployed build.
11. **Last-known-good tag configuration (Phase 1):** resolved by storing only validated public tag configuration in browser local storage. A malformed/unavailable update falls back to that copy with a warning; if neither source is valid, the calendar shows a blocking configuration error.

Do not select security parameters or alter backup/recovery semantics implicitly while implementing Phase 0.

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
- Added typed observation/tag models. A note-only period is valid; status is optional, and an empty status-plus-note period remains absent. The note-only monthly-summary count is still open for Phase 2.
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
