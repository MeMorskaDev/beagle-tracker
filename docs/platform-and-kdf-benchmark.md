# Platform baseline and KDF benchmark record

## Agreed compatibility target and recorded device

- Android **13 or newer**.
- Google Chrome for Android **159 or newer**.
- Desktop Chrome remains the development/admin browser.
- Recorded minimum-performance device: **moto g82 5G**, Android **13**, Chrome **159.0.8154.112** (supplied from About Chrome and confirmed by the project owner as the least-capable supported phone).

This records one tested hardware floor; it does not certify every phone with those software versions. Keep Chrome updated. Google's [Android stable version-history API](https://versionhistory.googleapis.com/v1/chrome/platforms/android/channels/stable/versions?pageSize=1), consulted on 2026-12-23, listed version 160.0.8195.60. The requested minimum remains 159; it is not a moving alias for “latest”. Do not downgrade a browser just to obtain a benchmark result.

## Recorded measurements and KDF review

The native benchmark was run on the physical moto g82 5G at normal settings with 70% battery, tab foregrounded. Four reports were collected on 2026-12-25 (one initial plus three repeats):

| Report | Measured at (UTC) | Min (ms) | Median (ms) | Max (ms) |
|---|---|---:|---:|---:|
| 1 | 2026-12-25T14:35:26.624Z | 112.70 | 113.20 | 113.70 |
| 2 | 2026-12-25T14:56:38.611Z | 112.90 | 113.50 | 114.30 |
| 3 | 2026-12-25T14:57:03.426Z | 113.30 | 114.40 | 116.50 |
| 4 | 2026-12-25T14:57:27.130Z | 113.00 | 113.10 | 114.30 |

The reports contain only public synthetic input and native `deriveKey` latency. User-agent reduction reports `Android 10; K` and `Chrome/159.0.0.0`; the physical device and operating-system/browser details above were supplied separately as required.

**Security review decision (2026-12-25):** the project owner approved **PBKDF2-HMAC-SHA-256 with 600,000 iterations** deriving non-extractable AES-256-GCM wrapping keys for production PIN and recovery-key credentials. The parameters are stored in credential metadata, and the implementation validates supported algorithms/parameters and fails closed on unsupported formats. Observed median derivation latency was 113.1–114.4 ms on the recorded device; this measurement covers native `deriveKey` only, not complete setup/unlock latency. Full physical-device flow testing remains part of release verification.

## Benchmark tool used for the 2026-12-25 review (historical)

The benchmark was a development-only tool in Settings during Phase 3. It has been removed from the released Settings UI after the production parameters were approved; the historical measurements above and the review decision remain the reference record. Re-measurement on a future hardware baseline or browser floor requires explicitly reintroducing the benchmark tool from an earlier commit or using an equivalent local measurement harness, then reviewing the production parameters rather than silently weakening the work factor.

The tool ran native Web Crypto PBKDF2-HMAC-SHA-256 locally, deriving a non-exportable AES-256-GCM key that was immediately discarded. It used a fixed public synthetic six-digit input and fresh random salts. It did not accept a real PIN, open IndexedDB, read observations, save credentials, or change encrypted-storage state.

The benchmark workload is **600,000 iterations**, with **one unmeasured warm-up and three sequential measured derivations**. Only `deriveKey` latency is timed with the monotonic `performance.now()` clock. Input import, random-salt generation, credential wrapping, IndexedDB I/O and the rest of unlock are not included. Reports stayed in component memory, were visible/selectable for manual copying, and disappeared on navigation or reload. No result, key material or browser identifier was automatically stored, logged, downloaded, copied to the clipboard or transmitted. The report always marked target hardware as unverified by the browser itself.

Production setup and unlock use the reviewed KDF parameters. The PIN is six numeric digits; its KEK and the separate recovery-key KEK each use a unique random 128-bit salt and wrap the same AES-256-GCM DEK.

## Re-running the historical procedure

1. Use the physical target phone, not desktop mobile emulation or a spoofed user agent. Record the phone model, Android version and complete installed Chrome version from **About Chrome** separately.
2. Open the benchmark harness over trusted **HTTPS**, or a properly forwarded localhost development origin. Plain `http://<LAN-IP>` is not a secure context and may not expose Web Crypto. Do not disable browser security checks to run the benchmark.
3. Close heavy background work, leave the harness visible and note battery-saving/thermal conditions. No PIN entry is needed.
4. Wait for all four derivations. Stop only prevents scheduling further work; a native derivation already in progress cannot be cancelled. Backgrounding the tab or a page-hide event invalidates the run. Interrupted runs do not produce partial reports. Concurrent runs in the same page are rejected.
5. Copy the report manually if needed, then repeat at least twice to check timing variability. Supply the physical-device details and conditions alongside the reports. Do not substitute automated CI/desktop timings for phone measurements.
6. If the supported hardware floor or browser baseline changes, review the production parameters explicitly rather than silently weakening the work factor.

## Security review status

The Phase 3 KDF question is resolved for the recorded device and baseline. Recovery-key encoding/checksum, credential metadata, atomic setup, unlock/recovery, credential changes, persisted throttling, inactivity/manual locks, exclusive cross-tab session coordination and encrypted observation persistence are implemented with automated coverage. Backup/export, offline service-worker policy, CSP and automated hardening are complete; physical-device end-to-end sign-off and live deployment confirmation are tracked in [release-checklist.md](release-checklist.md).
