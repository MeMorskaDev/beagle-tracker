# Beagle — Release Checklist

Use this checklist before deploying or entering real personal data. Automated checks run in CI; items marked **manual** require a human on the target device/browser and cannot be proven by desktop Chromium automation alone.

## 1. Automated gates (must pass on `main`)

Run locally or verify the GitHub Actions run for the release commit:

- [ ] `npm ci` installs from the lockfile cleanly.
- [ ] `npm run format:check`, `npm run lint`, `npm run typecheck`.
- [ ] `npm test` — all unit, integration and component tests pass (161 tests at time of writing), including release-blocking encryption round-trip, PIN/recovery unlock, backup restore, custom encrypted tag configuration, wrong-password/corrupt-backup safety, IndexedDB write-error handling, migration preservation and observation business rules.
- [ ] `npm run build`.
- [ ] `npm run verify:pwa` — manifest, icons, precache allowlist and `SKIP_WAITING`/`clients.claim` checks pass.
- [ ] `npm run verify:release` — production CSP is present and strict, only allowlisted public build files exist, no source maps/env/key/log files and no test fixtures/secrets appear in `dist`.
- [ ] `npm audit --omit=dev --audit-level=high` has no high/critical production findings (currently zero production vulnerabilities; dev-tooling moderates documented in [release-notes.md](release-notes.md)).
- [ ] `npm run test:e2e` — 25 Chromium journeys pass against dev and production preview, including accessibility axe scans (collapsed and expanded Settings sections), CSP violation check, quota failure, persistence-denied storage health, future-schema preservation, emulated Android Pixel 7 viewport, offline CRUD/exports from Settings, safe update activation and backup/restore.
- [ ] GitHub Actions deployment succeeds from `main` and the Pages artifact is the validated `dist`.
- [ ] Release version matches in `package.json`, `package-lock.json`, `src/config/app-meta.ts` and the matching `## Version` section in `docs/release-notes.md`.
- [ ] The `vX.Y.Z` tag is pushed; the Release workflow verifies the build and publishes the GitHub Release from the versioned release-notes section.

## 2. Build contents and privacy review

- [ ] `dist/` contains only `index.html`, `sw.js`, `manifest.webmanifest`, `config/tags.yaml`, `favicon.svg`, `icons/*.png` and built `assets/*.js`/`assets/*.css`.
- [ ] No observations, notes, PINs, recovery keys, wrapped credentials, backup passwords, backup files or `.env` secrets are in the repository, built output, service-worker precache or CI artifacts.
- [ ] Service-worker Cache Storage contains only the public app-shell/config allowlist and no synthetic/real user data (covered by `tests/e2e/pwa.spec.ts`).
- [ ] CSP matches `config/content-security-policy.txt` and contains no `unsafe-inline`, `unsafe-eval`, wildcard or remote origins. Document that `frame-ancestors`/response-header protections are unavailable on GitHub Pages.
- [ ] Dependency footprint review: direct runtime dependencies are `dexie`, `react`, `react-dom`, `react-router-dom`, `yaml`; test-only `@axe-core/playwright` is a dev dependency.

## 3. Manual device and browser checks (owner sign-off)

These checks require a physical target phone and a desktop Chrome install. Record the device model, Android version, Chrome version and date when signing off.

### Android Chrome (target phone, e.g. moto g82 5G / Android 13+ / Chrome 159+)

- [ ] Open the deployed HTTPS URL, load, and install via Chrome install prompt / **Add to Home screen**; launch from home screen in standalone mode.
- [ ] Create PIN and recovery key; save recovery key; confirm setup opens an empty calendar.
- [ ] Add Morning Good and Evening symptom tags plus notes; verify autosave reaches **Saved to encrypted device storage.**
- [ ] Reload/navigate months; lock and unlock; confirm data persists.
- [ ] Test offline: after first successful load, enable airplane mode, reload, unlock, add/edit/delete observations, navigate months, export monthly CSV/PNG from Settings → Monthly exports and an encrypted full backup.
- [ ] Test backup share sheet and download fallback; restore the backup on a clean browser profile after rejecting a wrong password first.
- [ ] Verify update notice when a new build is deployed; confirm activation waits for an open editor/pending/failed save and preserves data after restart.
- [ ] Test auto-lock after configured timeout and on background/resume; test `Lock now`; test wrong-PIN throttling across reload and recovery with the saved recovery key.
- [ ] Test change PIN and recovery-key regeneration preserve observations and invalidate old credentials.
- [ ] Test Settings storage health with persistent storage granted/denied, and confirm a low-storage/write failure never shows Saved and allows retry.
- [ ] Check screen-reader (TalkBack) labels for calendar days, period statuses, tag chips, editor controls, dialogs and Settings (including collapsible section summaries/expanded state and monthly export month controls); check keyboard/switch navigation and large text/dark mode contrast.

### Desktop Chrome

- [ ] Same setup/unlock/edit/backup/export/restore/update flows at desktop width.
- [ ] Keyboard-only navigation through header, calendar, day editor focus trap/restore, Settings controls and confirmation dialogs.
- [ ] Screen-reader smoke check (NVDA on Windows or VoiceOver on macOS): landmarks/headings, calendar table, status announcements and dialog names.
- [ ] No horizontal scrolling at desktop width and at narrow widths (320px) with Large text.

### Physical storage and migration checks

- [ ] Quota exhaustion is surfaced as an explicit error without false Saved state or data replacement; retry succeeds after space is freed (simulated in automated E2E; verify on device if practical).
- [ ] Interrupted/unsupported migration or future schema shows the storage-unavailable error without resetting or downgrading data; recovery path is documented in the [User Guide](user-guide.md#9-troubleshooting).
- [ ] Verify backup/recovery instructions in the [User Guide](user-guide.md): PIN + recovery key, wrong-password safety, clean-profile restore, lost-PIN recovery and irrecoverability when both secrets are lost.

## 4. Sign-off record

| Item | Device / browser | Result | Date | Notes |
| --- | --- | --- | --- | --- |
| Automated CI on `main` | GitHub Actions |  |  |  |
| Android Chrome physical flow |  |  |  |  |
| Desktop Chrome flow |  |  |  |  |
| Screen-reader/keyboard review |  |  |  |  |
| Pages deployment / live URL check |  |  |  |  |

## 5. Publishing a release

1. Confirm the version in `package.json`, `package-lock.json`, `src/config/app-meta.ts` and `docs/release-notes.md` matches.
2. Commit the release changes to `main`.
3. Create and push the annotated tag:

   ```sh
   git tag -a v1.1.0 -m "Beagle v1.1.0"
   git push origin v1.1.0
   ```

4. The **Release** workflow verifies the tagged commit and publishes a GitHub Release using the matching `## Version` section from [release-notes.md](release-notes.md).
