# Platform baseline and local KDF benchmark

## Agreed compatibility target

- Android **13 or newer**.
- Google Chrome for Android **159 or newer**.
- Desktop Chrome remains the development/admin browser.

This is the user-selected baseline, not a completed device certification. A physical phone model has not yet been recorded or measured. OS/browser versions alone do not establish a minimum hardware-performance floor. Do not claim that all Android 13 phones have passed the release tests.

Keep Chrome updated. Google's [Android stable version-history API](https://versionhistory.googleapis.com/v1/chrome/platforms/android/channels/stable/versions?pageSize=1), consulted on 2026-12-23, listed version 160.0.8195.60. The requested minimum remains 159; it is not a moving alias for “latest”. Do not downgrade a browser just to obtain a benchmark result. Record the actual installed version, and distinguish testing on a newer release from certification of the minimum.

## What is implemented

Open **Settings → PIN KDF benchmark → Run local KDF benchmark**. The benchmark runs native Web Crypto PBKDF2-HMAC-SHA-256 locally, deriving a non-exportable AES-256-GCM key that is immediately discarded. It uses a fixed public synthetic six-digit input and fresh random salts. It does not accept a real PIN, open IndexedDB, read observations, save credentials, or change the encrypted-storage activation state.

The benchmark workload is **600,000 iterations**, with **one unmeasured warm-up and three sequential measured derivations**. This workload comes from the PBKDF2-HMAC-SHA-256 recommendation in the [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#pbkdf2), consulted on 2026-12-23. It is a measurement candidate, **not an approved production KDF policy**, and is not automatically used by setup/unlock. General password-storage guidance alone does not establish the security of this application's six-digit PIN scheme.

Only `deriveKey` latency is timed with the monotonic `performance.now()` clock. Input import, random-salt generation, credential wrapping, IndexedDB I/O and the rest of unlock are not included. The report lists all three samples and their minimum, median and maximum. It does not estimate attack rates or make strength/certification claims.

Reports stay in component memory, are visible/selectable for manual copying, and disappear on navigation or reload. No result, key material or browser identifier is automatically stored, logged, downloaded, copied to the clipboard or transmitted. The manually copyable report includes the browser-reported user agent; user-agent reduction may hide the real Android version or device model. The report always marks target hardware as unverified.

## Run on the actual phone

1. Use the physical Android 13+ phone, not desktop mobile emulation or a spoofed user agent. Record the phone model, Android version and the complete installed Chrome version from **About Chrome** separately.
2. Open Beagle over trusted **HTTPS**, or a properly forwarded localhost development origin. Plain `http://<LAN-IP>` is not a secure context and may not expose Web Crypto. Do not disable browser security checks to run the benchmark.
3. Close heavy background work, leave the tab visible and note battery-saving/thermal conditions. Tap **Run local KDF benchmark**. No PIN entry is needed.
4. Wait for all four derivations. **Stop benchmark** stops scheduling further work, but a native derivation already in progress cannot be cancelled. Leaving Settings, backgrounding the tab or a page-hide event invalidates the run. Interrupted runs do not produce partial reports. Concurrent runs in the same page are rejected.
5. Copy the report manually if needed, then repeat at least twice to check timing variability. Supply the physical-device details and conditions alongside the reports. Do not substitute automated CI/desktop timings for phone measurements.
6. Review usability on the intended least-capable supported hardware and test the complete setup/unlock flow before approving production parameters. Revisit the candidate or supported hardware floor explicitly if necessary; never silently reduce a production work factor to pass a latency target.

## Still gated

No physical-device measurements, production KDF selection or security approval have been recorded yet. Recovery encoding/checksum, credential metadata, atomic setup, unlock/recovery and credential-change UI, throttling, lock coordination and activation of the encrypted observation provider remain pending. The app still accepts synthetic demo observations only. The benchmark does not satisfy the Phase 3 real-data gate by itself.
