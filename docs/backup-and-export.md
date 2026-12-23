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

The user can export the currently selected month in:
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
