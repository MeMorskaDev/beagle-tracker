# Beagle — Security Design

## 1. Security objectives

Beagle stores personal health observations locally in a browser. The security design aims to:
- Require a six-digit PIN to open an existing tracker session.
- Encrypt health data at rest in IndexedDB.
- Provide a recovery route if the PIN is forgotten.
- Avoid storing plaintext PINs, recovery keys or encryption keys.
- Make brute-force attempts slower through progressive throttling.
- Lock after inactivity.
- Keep personal data out of GitHub Pages, service-worker caches and repository history.

This is a local-device security design, not a substitute for a hardened server-side security system.

## 2. Threat model and limitations

Protect against:
- Casual access to the tracker by someone using the same browser/device.
- Casual inspection of IndexedDB contents.
- Accidental exposure through public repository or static hosting.
- Loss of access due to forgotten PIN, provided the recovery key is available.

Not fully protected against:
- Malware or a compromised operating system/browser.
- Malicious browser extensions.
- XSS or compromised application code served from the public repository.
- An attacker controlling the unlocked device.
- A determined attacker who can modify local browser storage and application code.
- Loss of both PIN and recovery key.

Because the app is client-side, a six-digit PIN is not a strong secret by itself. Encryption, KDF cost, throttling and device security work together as defence in depth. Do not describe the app as unbreakable or equivalent to a managed medical-record system.

## 3. Key hierarchy

Use envelope encryption:

1. Generate a cryptographically random Data Encryption Key (DEK), suitable for AES-256-GCM.
2. Encrypt each observation payload using the DEK.
3. Derive a Key Encryption Key (KEK) from the PIN and a unique random salt.
4. Use the PIN KEK to wrap/encrypt the DEK.
5. Generate a separate high-entropy recovery key.
6. Derive a recovery KEK from the recovery key and a separate random salt.
7. Use the recovery KEK to wrap/encrypt the same DEK.

This provides two independent ways to unlock the same data:
- PIN -> PIN KEK -> unwrap DEK.
- Recovery key -> recovery KEK -> unwrap DEK.

Changing the PIN should re-wrap the existing DEK with the new PIN-derived KEK; it should not require re-encrypting all observations. Regenerating the recovery key should similarly replace only the recovery wrapping record, after successful authentication.

Use a distinct random 96-bit IV/nonce for every AES-GCM encryption under a given key. Never reuse an IV with the same key. Store IVs alongside ciphertext. Authenticate format/version metadata as additional authenticated data where practical.

## 4. Algorithms and KDF

- Data encryption: AES-256-GCM through Web Crypto API.
- PIN/recovery key wrapping: AES-256-GCM.
- Random generation: `crypto.getRandomValues`.
- KDF: native Web Crypto PBKDF2-HMAC-SHA-256. Argon2id was not adopted; it would require an audited implementation and target-device review.
- Use a unique random 128-bit salt for each credential-derived key (PIN and recovery key have separate salts).
- Store KDF algorithm and parameters with the wrapping metadata so parameters can be upgraded.
- Selected production parameters (reviewed **2026-12-25**): **PBKDF2-HMAC-SHA-256, 600,000 iterations**, deriving a non-extractable AES-256-GCM wrapping key. The stored metadata records algorithm, hash, derived-key type and iterations; validation accepts only supported parameters and fails closed on unsupported formats.
- Benchmark basis: four runs on the recorded minimum-performance phone (**moto g82 5G, Android 13, Chrome 159.0.8154.112**, normal settings, 70% battery) gave 113.1–114.4 ms median native `deriveKey` latency. The development-only Settings benchmark used for that review was removed after approval; full physical-device flow verification remains a release check. See [Platform baseline and KDF benchmark record](platform-and-kdf-benchmark.md).

A six-digit PIN has low entropy. The KDF increases the cost of offline guessing but does not make the PIN high entropy. The recovery key is the high-entropy alternative.

## 5. PIN requirements

- Exactly six numeric digits.
- Numeric keypad on mobile.
- Require PIN confirmation during setup and change.
- Never store the PIN in plaintext.
- Do not log PINs or include them in analytics, error reports or backups.
- Clear transient PIN input from application state after use where practical.
- Change PIN requires current PIN authentication.
- PIN change re-wraps the DEK and preserves all observations.

## 6. Recovery key

Implemented format:
- **160 bits** of cryptographically secure randomness (20 bytes, above the 128-bit minimum) generated with `crypto.getRandomValues`.
- Encoded with the uppercase **Crockford Base32** alphabet (`0-9A-HJKMNP-TV-Z`, excluding I/L/O/U) as 32 key characters plus a 4-character checksum.
- Checksum: **CRC-16/CCITT-FALSE** (polynomial `0x1021`, initial `0xFFFF`) over the 20 random bytes, encoded into 4 Base32 characters.
- Displayed in **9 groups of 4 characters separated by hyphens** (`XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-CCCC`).
- Validation normalizes lowercase, spaces/omitted hyphens, and Crockford `O→0`/`I,L→1`; it rejects invalid characters, wrong length, non-zero padding bits and checksum mismatches with a generic error.
- The recovery KEK is derived from the canonical 36-character key (no hyphens) with its own random salt using the reviewed PBKDF2 parameters. The key is never stored; only its salt and wrapped DEK are persisted.
- Copy and download actions are provided; the key is displayed only when generated or regenerated. Setup cannot complete until the user confirms it was saved.
- Recovery key must actually unwrap the DEK; it does not merely reset the PIN. Successful recovery requires choosing a new six-digit PIN, which rewraps the same DEK, preserves all observations and resets PIN failure state.
- Regeneration requires current PIN authentication, shows the new key, and updates the recovery wrapper only after confirmation that the new key was saved; the previous key is then invalid. If both PIN and recovery key are lost, the data is irrecoverable, which is explained in setup and Settings.

## 7. PIN retry throttling

Implemented progressive delay:
- Attempts 1–3: no delay.
- Attempt 4: 5 seconds.
- Attempt 5: 15 seconds.
- Attempt 6: 30 seconds.
- Attempt 7: 1 minute.
- Attempt 8+: 5 minutes.

Failure count and `nextAllowedAttemptAt` are persisted in the encrypted vault's credential metadata in IndexedDB, so throttling survives reload and browser restarts. Attempts during a cooldown are rejected without incrementing the counter. A successful PIN authentication resets the counter; wrong recovery keys do not alter PIN retry state but are rejected without mutating data.

Important limitation: local browser state can be modified by a determined attacker. This mechanism is a deterrent against casual repeated guessing, not a tamper-proof lockout. Avoid permanent lockout because it could permanently deny the owner access.

## 8. Auto-lock

Implemented behaviour:
- Default timeout: 5 minutes; persisted preference offers 1, 5, 10, 15 or 30 minutes.
- Reset on meaningful user interaction (`pointerdown`, `keydown`, `touchstart`); activity timers use elapsed wall-clock checks on resume.
- `Lock now` is available in the header and Settings.
- Locking waits for queued/in-flight encrypted writes to settle; if a write failed, the lock is cancelled and the unsaved draft remains in memory with an explicit error.
- Backgrounding does not immediately lock; timeout continues. On visibility resume, the app compares elapsed time with the last interaction and locks if the timeout has elapsed, even if mobile timers were suspended.
- Locking closes the vault connection, releases the cross-tab lease, unmounts the observation provider and drops decrypted observation/key references as far as practical. JavaScript/CryptoKey memory cannot be guaranteed to be erased.
- Cross-tab behaviour: **one active unlocked session at a time**, enforced with an exclusive Web Locks lease that is automatically released on lock, tab close or crash. Another tab attempting unlock is blocked with an explicit message until the active tab locks or closes.

## 9. Encryption at rest

Encrypt all observation payload fields:
- Date.
- Period.
- Status.
- Tag snapshots.
- Notes.
- Creation/update timestamps.

Avoid plaintext database indexes on health data. Since the dataset is small, load/decrypt records after unlock and filter in memory.

Encrypt backup data separately as described in `backup-and-export.md`.

## 10. Web application security

- Use React's normal escaped rendering; never render user notes as raw HTML.
- Avoid `dangerouslySetInnerHTML`.
- Validate and constrain user input.
- Keep dependencies minimal and updated.
- Use a restrictive Content Security Policy compatible with GitHub Pages and the chosen build.
- Avoid third-party scripts, analytics and remote fonts.
- Do not include secrets in source code or build variables.
- Keep service-worker caching limited to static application assets and public tag configuration. The Phase 5 cache policy uses an explicit build-verified allowlist (`index.html`, built JS/CSS, `config/tags.yaml`, manifest, favicon and public icons) with no runtime caching routes; see `pwa-and-offline.md` §3.
- Never cache decrypted records, backup contents or credentials.
- Do not send observation content to logs, telemetry or crash reporting.
- Content Security Policy (Phase 6): production builds inject an early meta policy from `config/content-security-policy.txt` that allows only same-origin resources (`default-src`, `script-src`, `style-src`, `img-src`, `font-src`, `connect-src`, `worker-src`, `manifest-src` = `'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`) with no `unsafe-inline`, `unsafe-eval`, wildcard or remote origins. The meta policy is injected only in production builds because Vite’s dev server uses inline refresh scripts/HMR; `npm run verify:release` checks the built policy and `tests/e2e/hardening.spec.ts` verifies enforcement and zero violations while using the app. GitHub Pages cannot set arbitrary response headers, so `frame-ancestors`/HSTS-style headers are not available; this is a documented deployment limitation.

## 11. Lock and error states

- Decryption/authentication failure must not overwrite data.
- A wrong PIN must not modify encrypted observation records.
- Storage write failures must be explicit.
- If the application cannot decrypt data, retain the ciphertext and offer retry/recovery; never automatically reset the database.
- If a schema migration fails, preserve the prior data and offer a documented recovery path.

## 12. Security acceptance criteria

- No plaintext PIN or recovery key in IndexedDB, localStorage, sessionStorage, logs or backups.
- Observation fields are ciphertext at rest.
- Wrong PIN does not modify user data.
- Recovery key unlocks the existing DEK and all existing records.
- PIN change and recovery-key regeneration preserve existing observations.
- Progressive throttling works and survives reload.
- Auto-lock works after foreground inactivity and after suspended/background time.
- Lock waits for pending writes.
- Service worker does not cache personal data.
- Full backup encryption and wrong-password handling pass tests.
- A failed decryption or migration never triggers silent data deletion.

## 13. Phase 3 implementation status and activation boundary

**Phase 3 is complete.** The application now uses the encrypted observation provider after first-run setup or unlock. The earlier temporary demo-only lock screen placeholder was removed. There is no plaintext credential or observation storage and no automatic conversion/reset of existing data.

Implemented safeguards:
- Dexie schema v2 adds a separate `credentials` table; the v1→v2 migration preserves existing vault ciphertext and metadata. Unknown schemas/formats fail closed without resetting data.
- AES-256-GCM uses native Web Crypto with a 128-bit authentication tag and a fresh random 96-bit IV for each operation. Additional authenticated data binds the format version, operation purpose, vault ID and record ID or collection revision.
- Observations, including logical IDs, dates, timestamps, notes and historical snapshots, are encrypted together. Physical storage uses unrelated random UUIDs with no health-field indexes.
- An encrypted manifest authenticates the expected set of physical records. Missing/extra/invalid records and authentication failures are rejected before observations are returned. This does not provide rollback protection against replacement of the entire database with an older consistent copy.
- Atomic whole-collection replacements use revision compare-and-swap to reject stale writers. Validation/encryption occurs before starting the write transaction; no Web Crypto promise is awaited within an active IndexedDB transaction. Storage failures leave prior committed records intact, and “Saved” is shown only after transaction completion.
- Setup atomically commits the vault record, manifest and wrapped PIN/recovery credentials. The DEK is wrapped independently by PIN and recovery KEKs; session operation uses a non-exportable key, while credential changes use a short-lived rewrap operation.
- PIN and recovery-key credentials use the reviewed PBKDF2 parameters and per-credential random salts. PIN change and recovery-key regeneration preserve observations and only replace the relevant wrapping record.
- Recovery-key encoding/checksum, setup wizard with saved-key confirmation, unlock, recovery (with new PIN), credential changes, persisted throttling, inactivity/manual locks, one-active-session cross-tab coordination and encrypted provider activation are implemented with automated coverage.
- Temporary binary plaintext buffers are cleared on a best-effort basis. JavaScript strings/objects and CryptoKey references cannot be guaranteed to be erased from process memory; locking drops application-owned references and unmounts decrypted state.
- Setup requests persistent storage when supported; Settings shows origin storage estimates and allows a user-triggered persistent-storage request. This reduces eviction risk but is not a durability guarantee or backup.

Phase 4 adds encrypted and plaintext manual backups, full restore and monthly exports without changing the vault credential model:

- Full backups exclude PIN, recovery key, DEK/session keys, wrapped credentials, backup password, preferences and reminder metadata. Restore replaces observations only; vault credentials and throttling state remain unchanged.
- Encrypted backups and encrypted monthly JSON use a separate backup password, PBKDF2-HMAC-SHA-256 at 600,000 iterations with a unique 128-bit salt, and AES-256-GCM with a fresh 96-bit IV and authenticated container metadata. KDF parameters are stored in the container for decryption; the password is never stored. Wrong password, tampered ciphertext and envelope mismatches fail closed before any database write.
- Restore validates/decrypts and shows a preview before confirmation, then uses the same atomic encrypted repository transaction and revision compare-and-swap; failures leave existing ciphertext/data unchanged.
- CSV and plaintext JSON/PNG exports are generated locally and warned clearly. CSV formula prefixes are neutralised; PNG excludes notes and security data. Sharing/downloads never upload to a server and only report share success after the browser API resolves.
- Monthly exports do not update the last-backup timestamp; only successful full-backup delivery updates reminder metadata (stored as non-sensitive localStorage metadata).

Phase 5 adds the explicit service-worker cache allowlist and update-safety lifecycle documented in `pwa-and-offline.md`. Phase 6 adds the production meta CSP described above, release-build content/secret verification (`npm run verify:release`), accessibility hardening, quota/persistence/future-schema tests and the user guide/release checklist. A post-Phase-6 refinement organizes Settings into collapsible sections, moves monthly exports into Settings and removes the development-only KDF benchmark UI after approval. Full physical-device end-to-end release testing, live deployment confirmation and manual screen-reader sign-off remain owner gates tracked in `release-checklist.md`; synthetic tests and the recorded KDF measurements do not replace them.
