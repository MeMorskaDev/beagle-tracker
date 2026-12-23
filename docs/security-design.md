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
- KDF: Prefer native Web Crypto PBKDF2-HMAC-SHA-256 for compatibility and offline operation. Argon2id may be considered only after an audited implementation and target-device performance/security review.
- Use a unique random salt for each credential-derived key.
- Store KDF algorithm and parameters with the wrapping metadata so parameters can be upgraded.
- Choose PBKDF2 iteration count using current OWASP guidance and benchmark it on the target Android device. The chosen value must make derivation meaningfully expensive while keeping unlock usable. Document the selected value and date of security review.
- Do not invent a fixed KDF value without validation.

The selected compatibility baseline is Android 13+ / Chrome for Android 159+. A physical hardware floor and production KDF work factor are still unmeasured/unapproved. Settings provides a local, opt-in synthetic-input benchmark at 600,000 PBKDF2-HMAC-SHA-256 iterations (one warm-up, three timed derivations), based on current OWASP guidance. This is a performance candidate only; it neither configures setup/unlock nor satisfies the security gate. Reports remain in memory and do not certify hardware. See [Platform baseline and local KDF benchmark](platform-and-kdf-benchmark.md) for the procedure, privacy boundary and remaining review requirements.

A six-digit PIN has low entropy. The KDF increases the cost of offline guessing but does not make the PIN high entropy. Recovery key is the high-entropy alternative.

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

- Generate at least 128 bits of cryptographically secure entropy.
- Display as uppercase human-readable alphanumeric groups separated by hyphens.
- Include a checksum to detect common transcription errors.
- Provide copy and download options.
- Display the key only when generated or regenerated; do not store plaintext.
- Confirm that the user has saved it before completing first-run setup.
- Recovery key must actually unwrap the DEK; it must not merely reset the PIN.
- Recovery key is independent of the application PIN.
- Regeneration requires current PIN or existing recovery-key authentication.
- Regeneration invalidates the previous recovery key and creates a new wrapper for the same DEK.
- Require confirmation that the new key has been saved.
- If both PIN and recovery key are lost, the data is irrecoverable. Explain this during setup and in Settings.

## 7. PIN retry throttling

Progressive delay:
- Attempts 1–3: no delay.
- Attempt 4: 5 seconds.
- Attempt 5: 15 seconds.
- Attempt 6: 30 seconds.
- Attempt 7: 1 minute.
- Attempt 8+: 5 minutes.

Persist failure count and next allowed attempt time across browser restarts. A successful authentication resets the counter.

Important limitation: local browser state can be modified by a determined attacker. This mechanism is a deterrent against casual repeated guessing, not a tamper-proof lockout. Avoid permanent lockout because it could permanently deny the owner access.

## 8. Auto-lock

- Default timeout: 5 minutes.
- Choices: 1, 5, 10, 15 or 30 minutes.
- Reset on meaningful user interaction.
- Provide `Lock now`.
- Wait for in-flight writes before clearing decrypted state and locking.
- Backgrounding does not immediately lock; timeout continues.
- Mobile browsers may suspend JavaScript timers. On resume, compare current time with last meaningful interaction and lock if the timeout elapsed.
- Clear decrypted observation data from application memory on lock as far as practical.
- Do not rely solely on a timer callback.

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
- Keep service-worker caching limited to static application assets and public tag configuration.
- Never cache decrypted records, backup contents or credentials.
- Do not send observation content to logs, telemetry or crash reporting.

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

The first increment provides low-level AES-256-GCM primitives and an encrypted Dexie observation repository, not a complete authentication/session system. Normal application observation editing still uses the in-memory demo provider. There is no production unlock bypass or automatic conversion of demo records to device storage.

Implemented storage safeguards:
- AES-256-GCM uses native Web Crypto with a 128-bit authentication tag and a fresh random 96-bit IV for each operation. Additional authenticated data binds the format version, operation purpose, vault ID and record ID or collection revision.
- Observations, including their logical IDs, dates, timestamps, notes and historical snapshots, are encrypted together. Physical storage uses unrelated random UUIDs with no health-field indexes.
- An encrypted manifest authenticates the expected set of physical records. Missing/extra/invalid records and authentication failures are rejected before observations are returned. This does not provide rollback protection against replacement of the entire database with an older consistent copy.
- Atomic whole-collection replacements use revision compare-and-swap to reject stale writers across tabs. Validation/encryption occurs before starting the write transaction; no Web Crypto promise is awaited within an active IndexedDB transaction. Storage failures leave prior committed records intact.
- Setup-only DEKs are exportable solely to support wrapping. Ordinary unwrapping returns a non-exportable session key; an explicit short-lived rewrap operation is available for the future authenticated credential-change flow. No key material is persisted by these primitives. The future setup flow must commit wrapped credentials and vault initialization atomically before accepting records.
- Temporary binary plaintext buffers are cleared on a best-effort basis. JavaScript strings/objects and CryptoKey references cannot be guaranteed to be erased from process memory; the future lock lifecycle must drop application-owned references and decrypted state.
- Settings can inspect origin storage estimates and request persistent storage on a user gesture. This is a browser eviction preference, not a guarantee of durability or a working encrypted session.

Not implemented/reviewed yet: PIN/recovery KDF policy and metadata, recovery-key encoding/checksum, setup/unlock/recovery UI, credential changes, persisted retry throttling, inactivity/manual/cross-tab locks, and activation of the encrypted observation provider. No production KDF iteration count or recovery format has been selected. The target Android benchmark and security review remain release gates. Synthetic tests are not a substitute for independent review or device testing.
