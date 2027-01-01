# Beagle — PWA, Offline and Update Lifecycle

## 1. Goals

- Install Beagle from supported Chrome as a standalone app.
- Open and use Beagle offline after the first successful load.
- Keep personal observations, notes, backups, PINs, recovery keys and decrypted state out of service-worker caches.
- Download updates in the background, notify the user and activate only after confirmation and a safety check.
- Show a friendly compatibility message instead of starting a broken experience in unsupported browsers.

## 2. Manifest and icons

Beagle uses `vite-plugin-pwa` to generate `manifest.webmanifest` and the service worker. The manifest provides:

- Name, short name, description, language and direction.
- `display: "standalone"` and portrait orientation.
- Relative `start_url` and `scope` (`.`), which resolve to the Vite/GitHub Pages base path `/beagle-tracker/`.
- Theme and background colours matching the app shell.
- 192×192 and 512×512 `any` icons plus a 512×512 `maskable` icon.

PNG icons are committed in `public/icons/` and are generated deterministically by `npm run generate:icons` from the brand mark geometry. `favicon.svg` and `apple-touch-icon.png` are linked from `index.html`.

## 3. Service-worker cache policy

The generated Workbox service worker uses a single precache bucket and **no runtime caching routes**. The precache glob is an explicit allowlist:

| Allowed public file | Purpose |
| --- | --- |
| `index.html` | Application shell and navigation fallback |
| `assets/**/*.{js,css}` | Built application JavaScript and CSS |
| `config/tags.yaml` | Public tag definitions |
| `manifest.webmanifest` | Install manifest |
| `favicon.svg` | Favicon |
| `icons/*.png` | Public application icons |

The navigation fallback is restricted to `/beagle-tracker/` and `/beagle-tracker/index.html`. Only same-origin GET requests for precached public assets are served from Cache Storage. There is no network-first or arbitrary cache route.

Never cached:

- Encrypted or decrypted observations and notes.
- IndexedDB databases or vault metadata.
- Backups, monthly exports or share-sheet files.
- PINs, recovery keys, wrapped keys, DEK/session keys or password inputs.
- User-specific preferences and reminder metadata.

Personal data remains in encrypted IndexedDB (plus the existing small preference/reminder keys in local storage). The service worker never reads or caches those stores.

`npm run verify:pwa` runs after the production build and checks the manifest fields, icon dimensions, link tags, precache allowlist, required public files and `SKIP_WAITING`/`clients.claim` behaviour. CI runs this check before browser tests.

## 4. Offline behaviour

After the first successful online load and service-worker activation:

- The app shell, manifest, icons and public `config/tags.yaml` are available from Cache Storage.
- PIN unlock and recovery work offline because credentials and encryption are local.
- Current and historical months can be viewed and navigated.
- Observations, notes, clears and deletes save to encrypted IndexedDB while offline.
- Monthly JSON/CSV/PNG exports and full backup files are generated locally.
- Backup restore remains local; it does not require a network connection.
- The existing last-known-good tag configuration in local storage remains a second fallback if the cached YAML cannot be used and no encrypted user tag override exists.
- User-customized symptom tags are stored encrypted in the vault and are not present in Cache Storage or plaintext local storage.

Updates require an internet connection. While offline, Beagle keeps using the last successfully cached app and configuration; the Settings PWA panel shows the connection state. The page does not require network access on subsequent launches.

## 5. Update lifecycle

Beagle registers its service worker only in production builds (`registerType: 'prompt'`, `skipWaiting: false`, `clientsClaim: true`).

1. **Check:** registration checks for a new worker at launch, periodically while online (hourly), when the browser returns online, and on demand from **Settings → Offline, installation and updates → Check for updates**.
2. **Download:** a new worker installs in the background. When it reaches the waiting state, the app shows a non-blocking “A new version of Beagle is ready” notice and a **Restart to update** action. **Later** hides the notice until the next update or reload; Settings still reports the waiting update.
3. **Safety check:** before sending `SKIP_WAITING`, Beagle verifies that no day editor is open, waits for pending observation writes with `ObservationStore.waitForPendingWrites`, and refuses activation if a write is in the failed state. The user’s draft and error state are not discarded.
4. **Confirm and activate:** the user clicks **Restart to update** (or the equivalent Settings action). Beagle posts `{ type: 'SKIP_WAITING' }` to the waiting worker and reloads when the new worker claims the page. The update is never applied automatically while the app is open, so an active edit or pending write is not interrupted.
5. **Offline:** if the update check fails, the installed version remains usable and the error is reported without clearing data.

The service worker’s `message` listener exists only to handle `SKIP_WAITING`; it does not call `skipWaiting()` during install.

## 6. Installation guidance

A reusable installation guide explains the website step, Chrome install/Add to Home screen, launching from the home screen, offline behaviour after the first load, and saving the PIN and recovery key.

- It appears as a dismissible first-visit panel in the unlocked app shell unless the app is already running standalone.
- Dismissal is stored in local storage under `beagle:pwa-install-guide-dismissed:v1`; storage failures never block dismissal for the current session.
- It can always be reopened from **Settings → Offline, installation and updates → Installation guide**.
- A captured `beforeinstallprompt` event powers an **Install app** button only when available; otherwise the guide shows manual Chrome instructions. The prompt is never triggered automatically.

## 7. Browser compatibility

The compatibility gate checks required capabilities rather than relying on user-agent sniffing for general support:

- Secure context for Web Crypto.
- Web Crypto API (`crypto.subtle`).
- IndexedDB for encrypted storage.
- Web Locks for single-active-session enforcement.
- Service Workers for offline support are reported as a non-blocking notice when missing.

Firefox and Samsung Internet are explicitly identified as documented unsupported browsers and receive a friendly blocking message with the recommended Chrome baseline. The blocking screen does not open, change or reset stored data. The agreed baseline remains **Android 13 / Chrome 159+** and desktop Chrome; keep Chrome updated.

## 8. Verification

- Unit tests cover compatibility detection, update-manager state transitions, update check timing/errors, `SKIP_WAITING` activation, waiting-update detection, install-guide persistence and standalone detection, provider safety guards (active editor, pending writes, failed writes) and Settings/PWA UI states.
- Chromium E2E against the production preview verifies cache allowlisting and absence of synthetic notes/PIN/recovery key/backup password in Cache Storage; offline reload/unlock/CRUD; offline CSV/PNG/encrypted-backup downloads; simulated worker update notification without interrupting an open editor; confirmed update reload; installation-guide first visit/Settings re-entry; and the Firefox compatibility screen.
- Phase 6 adds production-preview CSP enforcement/zero-violation checks (including service-worker registration under `worker-src 'self'`), accessibility axe scans, quota/persistence/future-schema hardening and Android-device-emulated flows. `npm run verify:release` independently verifies the built CSP and public `dist` contents alongside `verify:pwa`.
- Physical Android Chrome install/offline/update flows and manual screen-reader checks remain owner sign-off items in [release-checklist.md](release-checklist.md).
