# Beagle — Testing Strategy and Release Criteria

## 1. Testing principles

The application handles personal data, encryption and offline persistence. Tests must prioritise data integrity, recoverability and security over cosmetic completeness.

A release must be blocked if critical encryption, backup/restore, persistence or migration tests fail.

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

Use automated accessibility checks where possible, supplemented by manual screen-reader and keyboard testing.

## 11. CI pipeline

On every push or pull request:
1. Install dependencies from lockfile.
2. Lint.
3. Type-check.
4. Run unit and integration tests.
5. Run component tests.
6. Run Playwright end-to-end tests in the configured CI browser.
7. Build production bundle.
8. Validate PWA manifest/service worker output.
9. Run dependency/security checks selected by the maintainer.

Deploy to GitHub Pages only after required checks pass on `main`.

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
