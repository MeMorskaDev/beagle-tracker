# Beagle — Backup, Restore and Export

## 1. Goals

- Provide a dependable manual backup route for device loss or browser storage deletion.
- Keep backup and export processing entirely on the device.
- Support encrypted and plaintext full backups.
- Support monthly JSON, CSV and PNG exports.
- Allow sharing through Android's native share sheet where supported.
- Never upload personal records to a Beagle server; no such server exists.

## 2. Full backup

A full backup contains:
- All observations across all dates.
- Morning and Evening observations.
- All notes.
- Statuses and tag snapshots.
- Historical tag definitions/metadata needed to preserve meaning.
- Backup format version.
- Export timestamp.
- Application metadata/version.
- Required migration/compatibility metadata.

Do not include:
- Application PIN.
- Plaintext DEK or other cryptographic secrets.
- Plaintext recovery key.
- Any server credentials (there are no server credentials in Phase 1).

## 3. Full backup formats

Offer:
- **Encrypted JSON backup — default and recommended.**
- **Plaintext JSON backup — optional, with a prominent sensitive-health-data warning.**

Encrypted backup:
- Encrypt the complete backup payload with AES-256-GCM.
- Use a password-derived key with a unique salt and documented KDF parameters.
- Use a separate backup password. It is not the application PIN or recovery key.
- Ask for the backup password during export.
- Ask for it again during import.
- Never store the backup password.
- A forgotten backup password cannot be recovered.
- Use a unique IV/nonce and authenticated encryption.
- Include format and KDF metadata needed for decryption.

Plaintext backup:
- Valid JSON, human-readable and portable.
- Warn the user that it contains sensitive health information.
- Recommend storing it only in a private, trusted location.

## 4. Restore semantics

Phase 1 supports **full restore/replace**, not merge.

Before restore:
1. Detect backup type automatically.
2. If encrypted, request the backup password and decrypt.
3. Validate the entire file, schema and all records before changing existing data.
4. Show backup timestamp and number of daily records/observations.
5. Explain that restore replaces all current tracker data.
6. Recommend exporting a backup of current data first.
7. Require explicit confirmation.

Atomicity and safety:
- Do not modify current data until validation and decryption are complete.
- Apply restore transactionally where possible.
- If validation, decryption, quota check or transaction fails, leave existing data unchanged.
- Never silently merge or overwrite.
- On success, show a restore confirmation and refresh the calendar.
- Preserve current security credentials unless the backup format explicitly and safely supports a separately designed credential migration. The initial backup should restore observation data, not replace the current app PIN/recovery setup.

## 5. Monthly exports

Monthly exports are available under **Settings → Monthly exports**, with a month selector (Previous/Next/This month) independent of the calendar view. The user can export the selected month in:
- JSON.
- CSV.
- PNG calendar snapshot.

### Monthly JSON

- Includes only observations in the selected month.
- Includes Morning/Evening status, notes and tag snapshots/definitions.
- Include export format version and month identifier.
- Offer encrypted and plaintext JSON using the backup-password approach. Clearly distinguish monthly export from full backup.

### Monthly CSV

- One row per recorded Morning or Evening observation.
- Include date, period, status, tag codes/IDs/names and note fields.
- Use UTF-8.
- CSV is a plaintext interoperability format. Show a sensitive-data warning before export.
- Escape quotes, commas and newlines correctly.
- Do not include empty unrecorded periods unless explicitly useful to spreadsheet analysis; document the chosen behaviour. Recommended: one row per recorded observation, with unrecorded periods represented in summary rather than individual CSV rows.

### Monthly PNG

PNG is a visual calendar snapshot, not a data backup.

Include:
- Beagle geometric branding.
- Month and year.
- Full calendar grid.
- Morning and Evening indicators.
- Tag codes and colours.
- Tag legend.
- Monthly summary.

Exclude:
- Notes.
- PIN, recovery key and all security data.

Rendering:
- Use a light background regardless of the app's active theme.
- High resolution and readable when shared in WhatsApp.
- Generate locally in the browser.
- Do not upload the image to a server.

## 6. Sharing

- Use Web Share API to open Android's native share sheet when supported, for example WhatsApp, email or Drive.
- Check file-sharing capability using `navigator.canShare({ files })` where available.
- Fall back to downloading the file if sharing is unsupported or cancelled.
- GitHub Pages is HTTPS, satisfying secure-context requirements for supported APIs.
- Do not claim a share succeeded unless the browser API resolves successfully.
- Do not automatically send or upload exports anywhere.

## 7. Backup reminders

- Default reminder interval: 30 days.
- Reminder appears nonintrusively on app open when overdue.
- Offer dismiss and export-now actions.
- Allow changing interval or disabling reminders.
- Store last successful backup timestamp and next reminder date.
- Update last-backup timestamp only after a successful file export.
- No push notifications or background reminders.

## 8. Storage health

Settings should show:
- Healthy / Warning / Error.
- Whether persistent storage was granted.
- Approximate storage usage and quota when available.
- Last successful backup.
- Next reminder.

Request persistent storage during initial setup when supported. If not granted, explain that the browser may evict data under storage pressure. Persistent storage does not protect against deliberate browser-data clearing, device loss, corruption or theft. Manual backups remain necessary.

## 9. Import validation

Validate:
- Recognised format version.
- Valid dates and period values.
- Valid status structure.
- Unique record identities.
- Tag snapshot structure.
- Note type and reasonable size limits.
- No unexpected executable content.
- Decrypted payload integrity.

Reject malformed files without changing current data. Provide an understandable error without exposing sensitive content.

## 10. Acceptance criteria

- Encrypted backup can be exported and restored with the correct password.
- Wrong password leaves current data unchanged.
- Corrupt or unsupported backup leaves current data unchanged.
- Plaintext backup can be inspected as JSON.
- Full restore replaces all observations only after confirmation.
- Monthly JSON and CSV contain only the selected month.
- CSV has one row per recorded period and handles UTF-8 and quoting.
- PNG contains the calendar, legend and summary, excludes notes and uses a light background.
- Web Share API is used where supported; download fallback works.
- Reminder timestamp changes only after successful export.

## 11. Phase 4 implementation decisions and format

These decisions resolve the Phase 4 gates in `implementation-plan.md`.

### Backup scope and restore preservation

- A full backup contains `data.observations` (all observations, Morning/Evening records, notes, statuses and embedded historical tag snapshots) and `data.tagDefinitions` (current public tag definitions, including inactive definitions where configured). If the public tag YAML is unavailable at export time, tag definitions are derived from stored historical snapshots so meaning is still preserved.
- Full backups also contain `format`, `formatVersion` (currently `1`), `kind`, `exportedAt`, `app` (`name: "Beagle"`, `version`), and `compatibility` (`sourceDatabaseVersion` and `observationFormatVersion: 1`). The JSON backup format version is independent of the IndexedDB schema version.
- Full backups never contain the PIN, recovery key, DEK/session key, wrapped-key metadata, backup password, UI preferences or backup-reminder metadata.
- Full restore replaces the observation collection only. The current vault credentials (PIN and recovery wrappers, vault ID, throttling state), theme/text-size preferences, auto-lock preference and backup-reminder settings are preserved. Restore does not merge records and does not update the last-successful-backup timestamp.
- Validation, decryption and preview happen before any change. Replacement uses the existing encrypted repository's atomic Dexie readwrite transaction and revision compare-and-swap. The observation store queues restore behind earlier writes; if validation, decryption, quota, transaction or comparison fails, existing observations remain unchanged and the UI keeps the previous data.

### Encrypted container and KDF

- Encrypted full backups and encrypted monthly JSON use one JSON container format (`format: "beagle-encrypted-container"`, `formatVersion: 1`) with `kind` set to `"full-backup"` or `"monthly-export"`.
- Password derivation reuses the reviewed native Web Crypto parameters: **PBKDF2-HMAC-SHA-256, 600,000 iterations**, with a fresh random **128-bit salt** per export, deriving a non-extractable AES-256-GCM key used only for backup payload encryption/decryption. The container records the KDF algorithm, hash, derived-key type and iterations.
- Payload encryption uses **AES-256-GCM** with a fresh random **96-bit IV** and a 128-bit authentication tag. Additional authenticated data binds the Beagle encryption format version, `"backup-container"`, container format version and `kind`. The inner document must also match the outer `exportedAt`, app name/version and kind envelope metadata.
- A separate backup password is required. New exports require at least 8 characters; import accepts any non-empty password attempt and reports a generic wrong-password-or-damaged-file error. Passwords are never stored, logged or included in files.
- Monthly encrypted JSON uses the same backup-password container workflow but carries the `"monthly-export"` kind and `"beagle-monthly-export"` inner format, plus a `YYYY-MM` month identifier. Plaintext monthly JSON is also a distinct `"beagle-monthly-export"` document. Monthly exports are rejected as full-backup restores.
- Derived files are named `beagle-backup-<UTC timestamp>.encrypted.json` / `.plaintext.json` and `beagle-monthly-<YYYY-MM>.encrypted.json` / `.plaintext.json`.

### Import validation and limits

- Input must be valid JSON with a recognised format and supported format version. Unknown formats, unsupported versions, monthly exports selected for full restore, duplicate observation IDs or date/period identities, invalid dates/periods/statuses/tag snapshots, invalid tag definitions, non-ISO timestamps, and non-string notes are rejected before any data changes.
- Notes are limited to 10,000 characters and must not contain NUL characters. Files are limited to 100,000 observations and 500 tag definitions. Unknown extra fields are stripped rather than executed or stored; React rendering remains escaped.
- Decrypted payload authentication failure, envelope metadata mismatch and tampered ciphertext produce the same generic password/damage error. Error messages never include note content, dates, passwords or keys.

### Monthly CSV

- Columns: `date,period,status,tag_ids,tag_codes,tag_names,note,created_at,updated_at`.
- One row per recorded Morning or Evening observation (including note-only periods with `status` set to `note-only`). Unrecorded periods are not emitted as rows; the calendar monthly summary represents them.
- Tag IDs/codes/names are joined with `|` in their snapshot order. Records are sorted by date, then Morning before Evening.
- Formatting is RFC 4180-style: fields containing quotes, commas, CR or LF are double-quoted, embedded quotes are doubled, and rows use CRLF. Files are UTF-8 (`text/csv;charset=utf-8`) without a BOM.
- **Spreadsheet formula safety:** any cell whose first character is `=`, `+`, `-`, `@`, tab or carriage return is prefixed with one apostrophe before quoting. This avoids formula execution at the cost of that visible apostrophe for affected cells; ordinary dates, periods, statuses and timestamps are unaffected.
- The UI shows a plaintext sensitive-data warning and requires acknowledgement before CSV export.

### Monthly PNG

- Generated locally with Canvas 2D at 1400px width and a light `#f5f8f7` background independent of the active app theme.
- Includes the Beagle geometric mark and wordmark, month/year heading, Monday-first full month grid, day numbers, Morning/Evening indicators, Good check or coloured tag-code badges, active plus historical tag legend, and monthly summary with Good/Symptom/Unrecorded counts and per-tag frequencies. The filename is `beagle-<YYYY-MM>.png`.
- Notes, note indicators, PIN, recovery key and all security data are excluded. Footer text states notes and security data are not included.

### Sharing and downloads

- `navigator.canShare({ files })` is checked before calling `navigator.share({ files })`.
- If sharing is unsupported, file sharing returns false, or share rejects, a download fallback is attempted. An `AbortError` (user cancelled) falls back to download and the UI says sharing was cancelled; other share failures say sharing was unavailable and the file was downloaded. The UI only reports share success after the share promise resolves.
- If both share and download fallback fail, no success is reported and the backup timestamp is not updated.
- A resolved share or completed fallback download counts as a successful file export for the last-backup timestamp. Monthly exports do not change backup-reminder metadata.

### Backup reminders and storage health

- Reminder metadata is stored in `localStorage` under `beagle:backup-metadata:v1` and contains only `enabled`, `intervalDays`, `initializedAt`, optional `lastBackupAt`, `nextReminderAt` and optional `dismissedOnDate`. It never contains health data.
- Default interval is 30 days; Settings offers 7, 14, 30, 60 or 90 days and an enable/disable control. Invalid/corrupt stored metadata falls back to defaults without crashing.
- When overdue, a nonintrusive banner appears on app open after unlock with Dismiss and Export backup actions. Dismiss hides it for the rest of the local calendar day; the next day it remains overdue if still not backed up. No push/background reminders are used.
- Only a successful full-backup export updates `lastBackupAt` and recomputes `nextReminderAt = lastBackupAt + intervalDays`.
- Storage health shows Healthy/Warning/Error: Error when storage APIs cannot be read, Warning when persistent storage is not granted/supported or estimated origin usage is at least 85% of quota, otherwise Healthy. It also shows persistence policy, usage/quota estimates, last successful backup and next reminder.

## 12. Operational recovery and verification

The release checklist and [user guide](user-guide.md) contain the owner-facing backup and recovery procedure. The key verification points are:

1. **Before real data entry:** create a full encrypted backup, download/share it to a private location, and record where it is stored. Also save the recovery key separately from the device.
2. **Backup verification:** export an encrypted full backup from **Settings → Backup and restore**; confirm the UI reports success and the last-backup timestamp changes. Plaintext and monthly exports are intentionally not substitutes for a full backup.
3. **Restore rehearsal:** on a clean browser profile (no existing encrypted vault data), set up a temporary vault, select the backup, first try an incorrect backup password (must fail with existing observations unchanged), then decrypt with the correct password, preview the timestamp/counts, tick confirmation and replace. Confirm restored observations and notes appear and that the current PIN/recovery key/preferences/reminder settings are preserved.
4. **Wrong/corrupt/unsupported files:** wrong password, tampered ciphertext, malformed JSON, unsupported version and monthly exports selected for full restore must all fail without changing current observations. Automated coverage exercises these paths.
5. **Forgotten PIN:** use the saved recovery key on the unlock screen and set a new PIN; observations remain because the same DEK is unwrapped. If both PIN and recovery key are lost, encrypted data is irrecoverable; recover from a full backup on a fresh profile.
6. **Failed writes/quota:** a storage-full error leaves the previous committed observations and shows an explicit warning with Retry; the draft remains in memory and locking is refused until resolved. Never clear browser storage in response to an error; free space and retry, or use a compatible version if the error reports an unsupported vault version.
7. **Manual device sign-off:** Android Chrome and desktop Chrome physical flows (export/share/restore) are recorded in [release-checklist.md](release-checklist.md); production-preview Chromium E2E covers the same automated paths in CI.
