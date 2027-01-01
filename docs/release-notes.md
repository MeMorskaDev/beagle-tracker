# Beagle — Release Notes

## Version 1.1.0 — Configurable symptom tags

Released: 2027-01-01

### Highlights

- **Symptoms and tags in Settings:** add, edit, reorder, activate/deactivate, delete and reset symptom tags from the app. Tags support a name, 1–3 character code, optional description and colour.
- **Immediate updates:** successful tag changes update the calendar legend, period editor, monthly summary, exports and backup export without reloading.
- **Encrypted custom tags:** user tag configuration is stored inside the encrypted vault. Custom tag names, descriptions and colours are not written to plaintext local storage or IndexedDB.
- **Safe defaults and history:** `config/tags.yaml` remains the bundled first-run default. Existing users continue using the default `Constipation`, `Dyspepsia` and `Apocalypse` tags until they customize. Historical observation snapshots remain unchanged when tags are renamed, deactivated or removed.
- **Backup and restore:** full backups include tag definitions, and full restore replaces observations and tag configuration atomically.
- **Documentation:** README simplified and documentation updated for configurable tags and the new vault schema.

### Compatibility and upgrades

- Existing vaults migrate automatically from IndexedDB schema version 2 to version 3 without resetting data. The migration adds an encrypted settings table.
- No observation schema changes; existing tag snapshots and default tag IDs are preserved.
- Full-backup format version remains 1. Existing backups remain compatible.
- Supported baseline remains Android 13+ / Chrome for Android 159+ and desktop Chrome.
- Release workflow: push a `v1.1.0` tag to run verification and create a GitHub Release from these notes.

## Version 1.0.0 — Initial production release

Beagle is a single-user, local-first, installable PWA for recording Morning and Evening gut-health observations on a calendar.

### Highlights

- **Calendar and observations:** Monday-first monthly calendar, Morning/Evening Good and symptom tags, multi-tag selection, period notes, monthly summary, tag legend with historical snapshots, clear period and confirmed delete day, future dates read-only. Larger Good check marks and colour-underlined symptom badges improve scannability, and a day with both periods Good is highlighted with a soft green cell background while retaining both visible indicators.
- **Encrypted local persistence:** AES-256-GCM encrypted observations in IndexedDB (Dexie schema v2), PBKDF2-HMAC-SHA-256 600,000-iteration PIN and recovery-key wrapping with unique 128-bit salts, 160-bit Crockford Base32 recovery key with CRC-16/CCITT-FALSE checksum, progressive persisted PIN throttling, inactivity auto-lock, manual lock and one active unlocked tab.
- **Backup and recovery:** versioned full backups (encrypted JSON with separate backup password, or plaintext JSON with warning), validated preview and transactional observation-only restore, monthly encrypted/plaintext JSON, UTF-8 formula-safe CSV and light-background PNG snapshots under **Settings → Monthly exports** with an independent month selector, Web Share API with download fallback, backup reminders and storage health.
- **Settings:** organized into collapsible sections (Appearance, Backup and restore, Monthly exports, Security and recovery, Storage health, Offline/installation/updates) to reduce scrolling; the development-only PIN KDF benchmark was removed after production KDF approval.
- **Offline PWA:** standalone manifest, deterministic 192/512/maskable and Apple touch icons, explicit app-shell + public-config precache allowlist, no runtime caching routes, safe confirmed update activation that waits for pending writes and protects active/failed editors, install guidance and friendly unsupported-browser messaging.
- **Hardening:** production Content Security Policy (no inline scripts/styles, eval or remote origins), WCAG 2.2 A/AA automated accessibility checks, keyboard/reflow/44px touch-target checks, release build contents/CSP verification script, production dependency audit in CI.

### Compatibility and data formats

- Supported baseline: Android 13+ / Chrome for Android 159+ and desktop Chrome. Firefox and Samsung Internet are intentionally unsupported.
- IndexedDB schema version: 2 (v1→v2 migration adds the credentials store and preserves existing ciphertext).
- Vault payload format version: 1.
- Full-backup format version: 1; encrypted container format version: 1. There is no earlier released format to migrate.
- Encrypted full backups and encrypted monthly JSON use PBKDF2-HMAC-SHA-256 (600,000 iterations) + AES-256-GCM with a separate backup password.

### Known limitations

- Client-side encryption and a six-digit PIN protect against casual device/browser access; they do not protect against a compromised device, malicious extension, XSS or an attacker controlling the unlocked session.
- Clearing browser data, eviction (even when persistent storage is granted) or losing the device without a full backup loses the vault. Manual backups are required.
- One unlocked tab at a time; there is no cross-device sync or merge restore.
- GitHub Pages cannot set arbitrary HTTP response headers, so the production CSP is delivered as an early `<meta http-equiv="Content-Security-Policy">` policy (the `frame-ancestors` directive cannot be delivered via meta and is not applied). There is no HSTS or custom frame-header configuration.
- `npm audit --omit=dev` reports zero vulnerabilities. The full dev-tooling audit reports four moderate transitive advisories in the build-time `workbox-build`/`glob`/`minimatch` chain pulled by `vite-plugin-pwa`; there is no runtime impact and the suggested fix downgrades `vite-plugin-pwa` to a breaking version, so it is tracked for the next tooling update. No high/critical advisories remain.
- Physical Android Chrome and physical desktop Chrome manual checks are recorded in [release-checklist.md](release-checklist.md) and must be signed off by the owner before entering real personal data. Automated production-preview Chromium checks (including Android Pixel 7 emulation) pass in CI.

### Upgrade notes

This is the first production release. There is no older encrypted format to migrate. Use a fresh browser profile for evaluation and keep the encrypted full backup workflow in place before using real personal observations.

### Verification summary

- `npm run format:check`, `npm run lint`, `npm run typecheck`.
- `npm test`: unit, integration and component tests including encryption, recovery, throttling, migrations, backup/restore, exports, PWA state, accessibility component behaviour and storage-health failure states.
- `npm run build`, `npm run verify:pwa`, `npm run verify:release`.
- `npm run test:e2e`: production-preview and dev-server Chromium journeys covering setup, recovery, throttling, PIN/recovery changes, cross-tab locking, auto-lock, backup/restore, offline CRUD/exports, update lifecycle, CSP enforcement, quota failure, persistence denial, future schema preservation, accessibility scans, keyboard/reflow and emulated Android viewport.
