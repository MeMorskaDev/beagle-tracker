# Beagle — Product Requirements

## 1. Purpose

Beagle is a personal gut-health activity tracker for one user. Its purpose is to make it quick and straightforward to record daily observations and review them in a monthly calendar.

The initial user is the user's wife. The application is primarily used on an Android phone through Chrome. It is not a multi-user product and does not require accounts or a backend.

## 2. Product principles

- Minimalist, whiteboard-inspired interface.
- Clean/light visual surface with subtle borders and restrained decoration.
- Calendar-first interaction.
- Large, clear controls suitable for touch.
- Fast entry with minimal typing.
- Reliable autosave and explicit error reporting.
- Local-first and offline-capable.
- No analytics, advertising, telemetry or external upload of personal records in Phase 1.

## 3. Phase 1 scope

### Included

- Monthly calendar, Monday-first.
- Morning and Evening observation per date.
- Good status or one or more condition tags per period.
- Optional note per period.
- Create, edit and clear observations.
- Monthly summary.
- Tag legend.
- Light, Dark and System themes.
- Small, Medium and Large text settings.
- Six-digit PIN and recovery key.
- Encryption of locally stored health data.
- Encrypted and plaintext full backups.
- Full restore from backup.
- Monthly JSON, CSV and PNG exports.
- PWA installation and offline use.
- Update notification and safe update application.
- Storage health and backup reminders.
- Automated tests and GitHub Pages deployment.

### Explicitly excluded from Phase 1

- Multiple users, accounts, authentication servers or synchronisation.
- Cloud database or backend.
- Daily reminders, push notifications or scheduled health prompts.
- In-app tag administration.
- Full audit/change history.
- Whole-application reset control.
- PDF export.
- Advanced analytics, correlations, predictions or medical advice.
- Sample/demo records.
- Separate hosted staging environment.
- Firefox and Samsung Internet support.

## 4. Observation model and behaviour

Each calendar date has two independent periods:

- Morning
- Evening

Each period's status can be in one of these states:

1. **Good** — represented by a green check mark. Good is mutually exclusive with condition tags.
2. **Symptoms** — one or more configured condition tags, for example `C + D`.
3. **Blank** — neither Good nor condition tags are selected.

A period can have an optional free-text note whether or not Good or condition tags are selected. A note-only period is a valid saved observation; a period with no status and no note has no saved record. Notes belong to the specific Morning or Evening period; there is no day-level note.

### Mutual-exclusion rules

- Selecting Good clears all condition tags for that period.
- Selecting any condition tag clears Good for that period.
- Multiple condition tags may be selected together.
- Morning and Evening are independent.
- A note can be saved without Good or Symptoms status.
- Clearing a period removes its status, tags and note.
- Clearing one period does not affect the other period.

### Editing and deletion

- Tap a date to open a mobile bottom-sheet editor.
- Both Morning and Evening are editable from that editor.
- Notes are collapsed by default. If a note exists, show it expanded when editing.
- Changes autosave immediately; there is no Save button.
- Show a visible save state such as `Saving…`, `Saved` or an explicit error.
- Do not display `Saved` until the IndexedDB transaction has completed successfully.
- Rapid successive edits must not allow an older asynchronous write to overwrite a newer value.
- A period can be cleared without confirmation.
- Deleting the entire day's observations requires confirmation.
- Historical observations are editable without confirmation.
- Today and past dates are editable. Future dates are visible but read-only.

## 5. Calendar and navigation

- Default view is the current month.
- Use a traditional monthly grid.
- Monday is always the first day of the week, regardless of device locale.
- Show month and year.
- Provide Previous month, Next month and Today controls.
- Navigation must work across year boundaries.
- Future months may be browsed; future dates remain read-only.
- Device local date determines Today.
- Date values are stored as ISO calendar dates (`YYYY-MM-DD`); do not convert calendar dates through UTC in a way that can shift the day.
- Date and time display otherwise follows device locale.
- No horizontal scrolling at supported screen sizes.
- Portrait-first, but landscape, tablet and desktop layouts must remain usable.

### Day-cell indicators

Each date cell shows two compact indicators in a fixed order: Morning, then Evening.

- Good: green `✓`.
- Symptoms: show the configured tag codes (for example `C`, `D`, `A`); show all short codes where practical.
- Unrecorded: blank; do not show a question mark or generic dot.
- Do not rely on colour alone to communicate status.
- Do not show a daily completion indicator.
- Saturday and Sunday receive a subtle background tint, without icons or labels, in both themes.

## 6. Tag configuration and legend

Tags can be configured by the user in **Settings → Symptoms and tags** and are stored encrypted inside the vault. `config/tags.yaml` provides the bundled first-run defaults and is used whenever the user has not created a saved override.

Initial default tags:

| ID | Code | Name |
|---|---|---|
| `constipation` | C | Constipation |
| `dyspepsia` | D | Dyspepsia |
| `apocalypse` | A | Apocalypse |

The ID values above are proposed stable identifiers and should be treated as permanent once released. The display name `Apocalypse` is intentional and must not be corrected or replaced.

Each tag definition includes:
- Permanent unique ID.
- Short display code, unique among active tags.
- Display name.
- Optional description.
- Colour.

The period editor shows the short code only, as large selectable chips. It does not show the full descriptions beside every chip.

A small `ⓘ Tags` control near the calendar opens a collapsible legend. The legend shows code, full name and colour. It is generated from the active configuration and must also make historical inactive tags understandable.

### Configuration change semantics

- Users can add, edit, activate/deactivate, reorder, delete and reset symptom tags in Settings.
- Successful tag changes apply immediately to new entries and are stored encrypted in the vault.
- Reset to defaults removes the saved override and restores the bundled YAML defaults.
- Each recorded tag is stored as a snapshot containing ID, code/name and colour at the time of recording.
- Removing or deactivating a tag must not delete historical records or make old tags unintelligible.
- Renaming a tag affects new entries only; existing snapshots retain their historical label.
- Invalid bundled YAML must not break the application. Retain the last known valid configuration and show a clear configuration warning. A valid saved user configuration takes precedence over the bundled YAML.
- Tag IDs must never be reused for a different meaning.

## 7. Monthly summary

A collapsible monthly summary appears below the calendar. It is derived dynamically from the observations in the displayed calendar month.

Show:
- Good periods count.
- Symptom periods count.
- Frequency of each condition tag.
- Unrecorded periods count.

Morning and Evening count as separate periods.

Counting rules:
- A period containing C and D counts as one symptom period, one C occurrence and one D occurrence.
- If C appears in both Morning and Evening, count two C occurrences.
- A day with Morning Good and Evening C contributes one Good period and one symptom period.
- Two blank periods contribute two unrecorded periods.
- A note-only period also contributes one unrecorded period: this count measures missing status, not missing notes.
- Include every date in the selected month, including future dates, in the unrecorded total.
- The summary counts observations in the selected month only.
- Historical tag snapshots must remain represented, including tags no longer active in YAML.

## 8. Settings

A dedicated Settings screen is accessible through a gear icon from the calendar.

Include:
- Appearance: Light / Dark / System.
- Text size: Small / Medium / Large; Medium is default.
- Symptoms and tags: add, edit, reorder, activate/deactivate, delete and reset to defaults.
- Data management: export full backup and import/restore backup.
- Monthly exports: JSON (encrypted/plaintext), CSV and PNG snapshot for an independently selected month (moved to Settings during Phase 6 refinement).
- Security: change PIN.
- Recovery key: instructions and regenerate workflow.
- Inactivity auto-lock timeout.
- Backup reminder interval and enable/disable.
- Storage health/status.
- Application version.

There is no full reset control for observations; reset to defaults only restores default symptom tags.

## 9. Appearance and branding

- Pure minimalist identity: no mascot, paw prints or dog illustration.
- Simple geometric app mark.
- Muted teal primary accent.
- System sans-serif font; no external font download.
- Condition tag colours are independently configurable.
- Good status uses green.
- Maintain readable contrast in light and dark themes.
- Adapt tag colours for dark mode where needed without changing historical tag identity.
- Theme choice persists across sessions.

## 10. Accessibility and responsive behaviour

Target WCAG 2.2 AA.

Requirements:
- Semantic HTML.
- Screen-reader labels for dates, calendar controls, status indicators and tag chips.
- Desktop keyboard navigation.
- Visible focus indicators.
- Sufficient contrast in both themes.
- Selected states must not be communicated by colour alone.
- PIN and tag selection controls must be accessible.
- Touch targets must be sufficiently large.
- Text-size setting must apply consistently.
- No horizontal scrolling on supported viewport sizes.

## 11. Feedback and destructive actions

Use nonintrusive toast notifications for:
- Successful save.
- Export success.
- Restore success.
- Update available/ready.
- Other routine success states.

Errors must be clear and actionable. Storage failures must produce a persistent warning until resolved.

Use confirmation dialogs only for destructive or irreversible actions, including:
- Deleting all observations for a day.
- Full restore that replaces existing data.
- Regenerating a recovery key, because the old key becomes invalid.

Do not ask for confirmation for routine period edits or clearing one period.

## 12. First use and installation guidance

The first visit starts with an empty calendar; do not seed sample records.

Show a short welcome hint explaining how to add the first entry. It disappears after the first observation is created.

Provide a skippable first-visit installation guide:
1. Open the tracker website.
2. Install through the Android Chrome install prompt or Add to Home Screen.
3. Launch Beagle from the home screen.
4. Explain that the app works offline after its first successful load.
5. Explain PIN and recovery-key setup.

The guide can be revisited from Settings.

## 13. PIN setup and recovery user experience

First-run setup sequence:
1. Welcome and explain that data stays on the device.
2. Create and confirm a six-digit numeric PIN.
3. Generate a recovery key.
4. Display recovery key with copy and download options.
5. Ask the user to confirm they have saved it.
6. Open the tracker.

Forgotten PIN:
- Allow recovery using the recovery key.
- After successful recovery, require the user to set a new PIN.
- If both PIN and recovery key are lost, encrypted data cannot be recovered; explain this plainly.

Recovery-key regeneration requires current PIN or existing recovery-key authentication. Generate a new key, invalidate the old key, and require the user to confirm that the new key has been saved. Existing encrypted records remain unchanged.

## 14. Auto-lock and PIN retry experience

- Default inactivity timeout: 5 minutes.
- Configurable choices: 1, 5, 10, 15 or 30 minutes.
- Provide an immediate `Lock now` action.
- Reset inactivity timer on meaningful user interaction.
- Ensure pending writes complete before locking.
- Backgrounding does not itself immediately lock the app; the inactivity timeout continues.
- Because mobile browsers may suspend timers, compare elapsed timestamps on resume rather than relying only on `setTimeout`.
- Progressive PIN retry delay:
  - Attempts 1–3: no delay.
  - Attempt 4: 5 seconds.
  - Attempt 5: 15 seconds.
  - Attempt 6: 30 seconds.
  - Attempt 7: 1 minute.
  - Attempt 8 and later: 5 minutes.
- Persist retry state across browser restarts.
- Successful authentication resets the failure counter.
- Recovery-key access remains available.

## 15. Backup reminders and storage status

- Default manual backup reminder interval: 30 days.
- On app open, show a nonintrusive reminder when overdue.
- Allow dismissal or immediate export.
- Show last successful backup and next reminder date in Settings.
- Allow the interval to be changed or reminders disabled.
- Update the last-backup timestamp only after a successful export.
- No background notifications.

Storage health screen should show:
- Healthy / Warning / Error status.
- Persistent storage granted or not granted.
- Approximate usage and quota, when browser APIs expose them.
- Last successful backup.
- Next reminder date.

Request persistent storage during initial setup where supported. Warn if not granted or if storage is low. Detect IndexedDB write failures and never claim a save succeeded when it did not.

## 16. Browser and device support

- Primary supported browser: Android Chrome.
- Development/admin and backup use: desktop Chrome.
- User-selected compatibility baseline: Android 13+ with Chrome for Android 159+, supporting required APIs. The recorded minimum-performance benchmark device is a moto g82 5G (Android 13, Chrome 159.0.8154.112); measurements and KDF review are recorded in `platform-and-kdf-benchmark.md`. Do not infer equivalent performance from OS/browser version alone.
- Feature-detect browser APIs and provide graceful fallback where feasible.
- Firefox and Samsung Internet are unsupported in Phase 1; show a friendly compatibility message rather than allowing a broken experience.
- No horizontal scrolling at supported screen sizes.

## 17. Future considerations

Advanced analytics and pattern exploration may be considered after Phase 1. Do not introduce medical interpretation, diagnostic claims or recommendations in the initial release.
