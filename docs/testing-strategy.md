# Beagle — Testing Strategy and Release Criteria

## 1. Testing principles

The application handles personal data, encryption and offline persistence. Tests must prioritise data integrity, recoverability and security over cosmetic completeness.

A release must be blocked if critical encryption, backup/restore, persistence or migration tests fail.

The selected mobile compatibility baseline is Android 13+ / Chrome for Android 159+. This is not a claim that a physical target device has been certified. The recorded KDF measurements and review decision are in [platform-and-kdf-benchmark.md](platform-and-kdf-benchmark.md); the development-only benchmark UI was removed after approval. If the hardware floor or browser baseline changes, re-measure on the intended least-capable supported phone and record its model, actual OS/browser versions and conditions rather than silently weakening production parameters. Automated desktop Chromium timings are functional tests only, not phone performance evidence or production KDF approval.

## 2. Tooling

- Vitest: unit and integration tests.
- React Testing Library: component behaviour and accessibility-oriented interaction tests.
- Playwright: end-to-end browser journeys.
- GitHub Actions: automated CI on changes to the public repository.

## 3. Unit tests

### Domain and observation rules
- Good and tags are mutually exclusive.
- Selecting Good clears tags.
- Selecting a tag clears Good.
- Multiple tags can be selected.
- Morning and Evening remain independent.
- Clearing one period does not change the other.
- Empty period is represented by no observation.
- Removing the final status and note deletes the observation.

### Date handling
- Month boundaries.
- Year transitions.
- Leap years.
- Monday-first calendar layout.
- Local date and date-only parsing.
- Daylight-saving transitions.
- No off-by-one date shifts caused by UTC conversion.
- Future dates read-only.

### Monthly summary
- Good period count.
- Symptom period count.
- Per-tag occurrence count.
- Unrecorded period count.
- Multi-tag period counts as one symptom period and one occurrence per tag.
- Same tag in Morning and Evening counts twice.
- Historical inactive tag snapshots remain included.
- Note-only periods count as status-unrecorded; future dates contribute to the selected month's total.

Phase 2 automated coverage uses synthetic fixtures and an in-memory repository. Service tests cover delayed completion, serialized edits/deletes, stale failures and retry; component tests cover independent periods, notes, mutual exclusion, confirmation and failure UI. Chromium E2E tests cover native modal keyboard/focus behavior, future-date restrictions, 320px large-text/dark layout, and session retention across navigation but loss on reload. Durable persistence, encrypted storage failures and cross-tab behavior remain Phase 3 gates.

### Configuration
- Valid YAML.
- Invalid YAML.
- Duplicate IDs/codes.
- Missing fields.
- Invalid colours.
- Last-known-good configuration fallback.
- Removed tags remain available for historical display.
- Renames affect new snapshots only.

## 4. Persistence and migration tests

- Create, read, update and delete observations.
- Unique date/period constraint.
- Encrypted payload round-trip.
- No plaintext health fields in stored records.
- Transaction completion before Saved state.
- Rapid edits cannot be overwritten by stale writes.
- Quota/write failure is surfaced.
- Failed write never displays Saved.
- Schema migration preserves records.
- Migration failure does not silently delete or corrupt data.
- Lock waits for pending writes.

Phase 3 adds synthetic Web Crypto and fake-IndexedDB coverage for encrypted round-trips, independently wrapped DEKs, non-exportable unwrapped keys, strict observation validation, ciphertext-only rows, collection uniqueness, transaction completion, stale-writer rejection, record/metadata failure rollback, preservation after wrong-key/corrupt-data/version/migration failures, recovery-key encoding/checksum, credential setup/unlock/recovery/change/regeneration, persisted PIN throttling, appended v1→v2 schema migration, auto-lock timing (including suspended-timer resume), lock-after-pending-writes, and one-active-session Web Locks behaviour. `tests/e2e/storage.spec.ts` uses native Chromium IndexedDB in two tabs and reopens committed records after reload. Chromium E2E covers first-run setup, encrypted-at-rest inspection, reload/unlock persistence, recovery with new PIN, throttling across reload, PIN change, recovery-key replacement, exclusive cross-tab sessions, auto-lock and lock-now flows. Its temporary key-sharing harness exists only in test code and is not a product authentication flow. Real-device full-flow, quota exhaustion and interrupted-migration checks remain release-level device testing; the recorded phone benchmark covers native derivation only.

## 5. Security tests

- PIN setup and confirmation.
- PIN change.
- No plaintext PIN persisted.
- PIN-derived key unwraps the DEK.
- Recovery key unwraps the same DEK.
- Recovery-key regeneration invalidates old key and preserves data.
- Wrong PIN does not mutate observation ciphertext.
- Retry throttling at each threshold.
- Retry state survives reload.
- Successful PIN resets retry state.
- Auto-lock after each configured timeout.
- Auto-lock after background/suspended interval.
- Manual Lock now.
- Decrypted state cleared on lock as far as practical.
- No plaintext recovery key in storage/logs.
- Service worker does not cache health data.
- Backup password is not persisted.

The development-only local KDF benchmark used for the Phase 3 review had deterministic service tests, component coverage and a native Chromium E2E test. Those tests and the Settings UI were removed after the production KDF parameters were approved; the physical-device measurements and production review remain recorded in `platform-and-kdf-benchmark.md`. KDF/wrapping behavior for production credentials and backups continues to be covered by encryption, credential, vault-service and backup-service tests.

## 6. Backup and export tests

- Encrypted full backup export/import.
- Plaintext full backup export/import.
- Wrong password.
- Corrupt ciphertext.
- Malformed JSON.
- Unsupported version.
- Restore preview shows timestamp and record count.
- Restore cancellation leaves data unchanged.
- Restore replaces data only after confirmation.
- Failed restore leaves existing data unchanged.
- Monthly JSON filters month correctly.
- Monthly CSV one row per recorded period.
- CSV escaping and UTF-8.
- PNG includes required visual elements.
- PNG excludes notes and security data.
- Share API and download fallback.
- Backup reminder updates only after successful export.

Phase 4 automated coverage includes encrypted/plaintext full-backup round-trips with the production 600,000-iteration backup KDF, wrong-password/corrupt-ciphertext/tampered-envelope rejection, unsupported versions, malformed/duplicate/oversized-note/tag-definition validation, monthly JSON month scoping and encryption, CSV UTF-8/quoting/formula-prefix rules, PNG content/exclusion/light-background checks via an injected Canvas 2D recorder, share/download fallback behaviour including cancelled/failed sharing, reminder metadata scheduling/dismissal/interval/enablement and last-backup-update rules, observation-store restore serialization/failure handling, and component flows for backup warnings, restore preview/confirmation/cancellation, and monthly export panels. Chromium E2E (`tests/e2e/backup.spec.ts`) exports an encrypted backup, checks reminder metadata only after successful delivery, downloads monthly CSV/PNG, restores on a clean browser profile with wrong-password rejection first, confirms replacement, verifies restored notes/status, and confirms restore did not alter backup metadata. Physical Android Chrome export/restore and share-sheet verification remains a release check.

## 7. UI/component tests

- Calendar month navigation.
- Today navigation.
- Day bottom sheet.
- Good/tag chip selection.
- Notes expand/collapse.
- Save state.
- Delete-day confirmation.
- Settings controls persist.
- Light/Dark/System themes.
- Small/Medium/Large text.
- Tag legend.
- Toasts and persistent errors.
- Screen-reader labels and keyboard focus.
- Responsive layout at target phone and desktop viewports.

## 8. End-to-end journeys

At minimum, automate these Playwright journeys:

1. First visit, create PIN and recovery key, open empty calendar.
2. Add Morning Good and Evening symptom tags.
3. Add a note, reload, unlock and verify data persists.
4. Navigate to a previous month and edit an observation.
5. Clear a period and delete a whole day with confirmation.
6. Review monthly summary and compare with known fixture data.
7. Export encrypted backup, clear test profile, restore and verify.
8. Attempt restore with wrong password and verify original data remains.
9. Lock, unlock, test retry throttling and recovery flow.
10. Simulate offline use after initial load and add/edit records.
11. Detect an update and apply it without interrupting an active edit.
12. Test storage failure and ensure no false Saved state.

Phase 6 hardening coverage adds production-preview E2E journeys for CSP enforcement/zero-violation core flows, quota failure with retained draft/blocked lock/retry, persistence-denied storage health, future-schema preservation without reset/downgrade, and an emulated Android Pixel 7 touch flow without horizontal overflow. Automated `@axe-core/playwright` WCAG 2.0/2.1/2.2 A/AA scans cover setup, recovery key, calendar with expanded legend/summary, day editor, Settings (collapsed and expanded sections in light/dark themes) and dark mode; keyboard navigation, large-text 320px reflow and 44px touch-target checks run in production preview. Unit/component additions cover storage-health estimation/sanitisation, high-usage Warning/Healthy states and VaultGate storage/unsupported-version error UI with retry. The Settings refinement adds coverage for independent export-month navigation and Settings-based monthly exports in offline E2E flows. Manual physical-device and screen-reader sign-off remains tracked in `release-checklist.md`.

## 9. PWA/offline tests

- Manifest valid.
- Icons render at expected sizes.
- Installability on supported Android Chrome.
- Service worker caches app shell and static YAML.
- App launches offline after initial successful load.
- CRUD works offline.
- Backup and export work offline.
- Personal data is never added to Cache Storage.
- Update notification and safe activation.
- Previous cached app remains usable when offline.

Phase 5 automated coverage includes unit/component tests for browser compatibility detection, update-manager registration/waiting/check/error/skip-waiting flow, install-guide persistence and install-prompt capture, provider guards for active edits, pending writes and failed writes, and PWA Settings/notice UI. `npm run verify:pwa` validates the production manifest, icon dimensions, link tags, precache allowlist and explicit `SKIP_WAITING` activation in CI. Production-preview Chromium E2E (`tests/e2e/pwa.spec.ts`) verifies cache allowlisting and absence of synthetic personal data in Cache Storage, offline reload/unlock/CRUD/month navigation, offline CSV/PNG/encrypted-backup downloads, simulated waiting-worker update notification without interrupting an open editor, confirmed update activation with data persistence, first-visit/Settings installation guide and the Firefox compatibility screen. Production-preview hardening/accessibility suites (`tests/e2e/hardening.spec.ts`, `tests/e2e/accessibility.spec.ts`) add CSP, quota/persistence/future-schema, axe and mobile-emulation coverage. Physical Android Chrome installability, offline/update flows and manual screen-reader checks remain owner sign-off items in `release-checklist.md`; `npm run verify:release` validates the CSP and public build contents in CI.

## 10. Accessibility and visual checks

- WCAG 2.2 AA target.
- Contrast in light and dark themes.
- Focus visible.
- Keyboard navigation.
- Semantic labels for date cells and controls.
- Selected state not conveyed by colour alone.
- Touch target sizing.
- Large text mode.
- No horizontal scrolling on supported viewports.

Use automated accessibility checks where possible, supplemented by manual screen-reader and keyboard testing. Phase 6 runs `@axe-core/playwright` WCAG 2.0/2.1/2.2 A/AA scans across setup/recovery/calendar/editor/Settings in light and dark themes, plus keyboard, reflow and 44px touch-target checks. Contrast was adjusted to meet AA (light muted/accent tokens and dark primary-button text). Manual TalkBack/NVDA/VoiceOver and physical keyboard review remain owner sign-off items in `release-checklist.md`.

## 11. CI pipeline

On every push or pull request:
1. Install dependencies from lockfile.
2. Lint.
3. Type-check.
4. Run unit and integration tests.
5. Run component tests.
6. Run Playwright end-to-end tests in the configured CI browser.
7. Build production bundle.
8. Validate PWA manifest/service worker output (`npm run verify:pwa`).
9. Validate release CSP and public build contents (`npm run verify:release`).
10. Audit production dependencies (`npm audit --omit=dev --audit-level=high`).
11. Run dependency/security checks selected by the maintainer.

Deploy to GitHub Pages only after required checks pass on `main`. Manual physical-device and screen-reader release gates are recorded in `release-checklist.md`.

## 12. Release-blocking criteria

A release must not deploy if any of the following fail:
- Encrypted data round-trip.
- PIN and recovery-key unlock.
- Backup restore.
- Wrong-password/corrupt-backup safety.
- IndexedDB persistence and write-error handling.
- Migration preservation.
- Critical observation business rules.
- Offline CRUD after first load.
- No personal data in service-worker cache or build output.

## 13. Test data

Use synthetic test fixtures only. Never commit real user observations, notes, PINs, recovery keys or backups to the repository or CI artifacts.
