# Beagle — User Guide

Beagle is a private, local-first gut-health activity tracker for one person. It records Morning and Evening observations on a calendar and keeps all health data encrypted on the device. There is no account, server, analytics or cloud sync.

## 1. Supported devices and browsers

- **Phone:** Android 13+ with Chrome for Android 159+. The recorded minimum-performance reference device is a moto g82 5G.
- **Desktop:** desktop Chrome for everyday use and backup management.
- Firefox and Samsung Internet are not supported and show a friendly compatibility message. Beagle also checks for Web Crypto, IndexedDB and Web Locks before starting.
- A secure HTTPS connection is required for encryption and installation (GitHub Pages provides HTTPS).

Keep Chrome updated. The app works offline after its first successful load, but installing/updating needs a connection.

## 2. Install Beagle

1. Open the Beagle GitHub Pages URL in Chrome.
2. Follow the first-visit **Installation guide** (or Chrome’s menu → **Add to Home screen** / the address-bar install control).
3. Launch Beagle from the home screen.
4. You can reopen the installation guide later in **Settings → Offline, installation and updates**.

## 3. First-run setup

1. Choose exactly six numeric digits for your PIN and confirm it.
2. Save the generated **recovery key** using **Copy recovery key** or **Download recovery key**, and keep it in a safe place.
3. Tick **I have saved this recovery key in a safe place** and select **Create encrypted tracker**.

The PIN and recovery key both unlock the same encrypted data key. The recovery key is shown only during setup or regeneration. Beagle cannot recover your data if you lose both the PIN and the recovery key.

## 4. Recording observations

- The calendar opens on the current month and always starts weeks on Monday.
- Tap or select a date to open the Morning/Evening editor. Future dates are visible but read-only.
- Each period is independent:
  - **Good** is mutually exclusive with symptom tags.
  - Selecting one or more symptom tags clears **Good**.
  - A period can have only a note, with no status.
- Notes are collapsed initially and reopen automatically when a note already exists.
- Changes save automatically. Wait for **“Saved to encrypted device storage.”** before assuming a change is durable.
- **Clear morning/evening** removes that period without confirmation.
- **Delete day** requires confirmation and removes both periods for that date.
- If saving fails (for example because storage is full), the draft remains in memory, a persistent warning and **Retry** action appear, and **Saved** is never shown. Locking is also blocked until the pending failed change is resolved.
- Calendar cells show Morning then Evening indicators: a larger green `✓` for Good, compact colour-underlined short-code badges for symptom tags, and blank space for unrecorded periods. When both Morning and Evening are Good, the whole day cell receives a soft green background while still showing both check marks. Screen-reader labels announce the full date, both period statuses with tag codes/names, note presence and read-only state.

## 5. Calendar tools

- **Previous month / Next month / Today** navigate months, including year boundaries.
- **ⓘ Tags** opens the legend of current and historical tags with names and colours.
- **Monthly summary** shows Good, symptom, unrecorded and per-tag counts for the selected month. Morning and Evening count separately; note-only periods count as unrecorded status; future dates in the month are included in the total.
- Settings is organized into collapsible sections. Tap a section header to expand it: **Appearance** (open by default), **Symptoms and tags**, **Backup and restore**, **Monthly exports**, **Security and recovery**, **Storage health**, and **Offline, installation and updates**.
- **Settings → Appearance** offers Light, Dark, System and Small/Medium/Large text. Preferences are stored locally and persist across sessions.
- **Settings → Symptoms and tags** lets you add, edit, reorder, activate/deactivate, delete and reset symptom tags. Changes apply immediately and are stored encrypted in the vault. Deactivating or removing a tag does not change historical entries; they keep the code, name and colour recorded at the time.

## 6. Offline use and updates

After the first successful online load:

- The app shell, icons and public default tag configuration are cached for offline use. Custom tags are stored encrypted in the vault and also work offline.
- Unlocking, viewing previous months, editing observations, monthly exports and backup/restore work offline.
- The app never caches observations, notes, backups, PINs, recovery keys or decrypted state in Cache Storage; those stay in encrypted IndexedDB or local files.
- When a new version is waiting, Beagle shows **“A new version of Beagle is ready.”** Select **Restart to update**. Beagle waits for pending saves and will not interrupt an open day editor or a failed unsaved change.
- **Settings → Offline, installation and updates → Check for updates** checks manually. While offline, Beagle keeps using the last cached version.

## 7. Backups, restore and exports

### Full backups

- **Encrypted JSON backup (recommended):** requires a separate backup password of at least 8 characters. The password is never stored; if forgotten, that backup cannot be opened. Encryption uses PBKDF2-HMAC-SHA-256 with 600,000 iterations and AES-256-GCM.
- **Plaintext JSON backup (optional):** readable JSON containing sensitive health information. Use only if you need plaintext portability and store it privately.
- Full backups include all observations, notes, statuses, tag snapshots and tag definitions. They never include your PIN, recovery key, data/session keys, wrapped credentials, backup password, UI preferences or reminder metadata.
- **Settings → Backup and restore** shows the last successful backup and lets you configure or disable reminders (default: every 30 days). Only a successful full-backup export updates the last-backup time; monthly exports do not.

### Restoring

1. In **Settings → Backup and restore**, choose a full-backup file.
2. For an encrypted backup, enter the backup password and select **Decrypt and preview**.
3. Review the preview (export time, observation/day counts, symptom tag count and date range).
4. Read the replacement warning, tick the confirmation checkbox and select **Replace all observations and tags**.
5. On success, the calendar refreshes with the restored observations and symptom tag configuration.

Restore replaces observations and the symptom tag configuration together. Your current PIN, recovery key, appearance preferences, auto-lock setting and reminder settings are preserved. Wrong passwords, malformed files, unsupported versions, monthly exports and failed transactions leave existing data unchanged. Export a fresh backup before restoring if you might need your current observations or tags.

### Monthly exports

Open **Settings → Monthly exports** and choose the month with **Previous/Next** or **This month** (the export month is independent of the calendar view). You can create files for the selected month only:

- **Monthly JSON:** encrypted (recommended, uses a separate password) or plaintext with a sensitive-data warning.
- **Monthly CSV:** UTF-8, one row per recorded Morning/Evening observation, with spreadsheet formula characters neutralised.
- **Monthly PNG snapshot:** light-background calendar image with legend and summary; notes and security data are excluded.

Where supported, Beagle opens the device share sheet; otherwise it downloads the file. A share is only reported successful after the browser share action resolves, and cancelled/failed sharing falls back to download.

## 8. Security, lock and recovery

- Observations are encrypted before being written to IndexedDB. Only ciphertext, opaque IDs and wrapped credential metadata are stored.
- Wrong PIN attempts have progressive delays (5s, 15s, 30s, 1m, 5m) that survive reloads. Successful unlock resets the counter.
- Auto-lock defaults to 5 minutes and can be set to 1/5/10/15/30 minutes. Backgrounding does not immediately lock, but elapsed time is checked on resume. **Lock now** is always available in the header and Settings.
- Only one unlocked Beagle tab is allowed at a time. Another tab shows a message until the active tab locks or closes.
- **Change PIN** requires the current PIN and preserves all observations.
- **Regenerate recovery key** requires the current PIN, shows the new key, and invalidates the old key only after you confirm the new key is saved.
- **Forgot PIN? Use recovery key** unlocks with the saved recovery key and requires setting a new PIN. If both are lost, encrypted data cannot be recovered.
- Settings → **Storage health** shows Healthy/Warning/Error, persistence policy, approximate origin usage/quota, last backup and next reminder. Persistent storage is requested during setup and can be requested again from Settings; it reduces automatic eviction risk but does not prevent manual browser-data clearing or backup replacement.

## 9. Troubleshooting

- **“Changes could not be saved. Device storage is full.”** Free space on the device/browser, keep the editor or draft open, then select **Retry**. If a write failed, locking is refused so the draft is not silently lost.
- **“Encrypted storage unavailable” / unsupported version / integrity error.** Existing data has not been reset. Do not clear browser storage. Check again, use a compatible Beagle version if an update is pending, or retain the browser profile and restore from a backup on a working profile if needed.
- **Forgot PIN.** Use the recovery key; if it is also lost, the encrypted data is irrecoverable. Restore a full backup on a fresh profile if you have one.
- **Data missing after clearing browser data or changing device.** Browser storage can be cleared by the user or operating system. Restore from your latest full backup. Persistent storage and reminders are not a substitute for backups.
- **Share sheet unavailable or cancelled.** The file is downloaded instead. Check your device’s Downloads folder.
- **Update does not apply while editing.** Close the day editor and ensure all changes show **Saved**. Updates never discard pending or failed writes.
- **Offline app shows an old version.** Updates need a connection; reconnect, open Beagle and confirm **Restart to update** when offered.

## 10. Privacy and limitations

The public repository and GitHub Pages host application assets only. There is no backend and no telemetry. Local data is encrypted at rest, but a six-digit PIN has low entropy: encryption, the 600,000-iteration KDF, throttling and device security are defence in depth, not a guarantee against a compromised device, malicious browser extension, XSS or someone controlling the unlocked browser. Clearing browser data, eviction under storage pressure or losing the device can lose local data without a backup.

## 11. Accessibility

Beagle targets WCAG 2.2 AA as far as practical: semantic landmarks and labels, visible focus outlines, keyboard operation, large text, light/dark contrast, non-colour status text and 44px primary touch targets. Automated checks run in CI; a manual screen-reader and physical-device checklist is in [release-checklist.md](release-checklist.md).
