# Beagle — Data Model and Persistence

## 1. Design goals

- Store one independent observation for each date/period combination.
- Preserve historical tag meaning even after YAML changes.
- Keep calendar dates stable across time zones.
- Encrypt personal data before persistence.
- Support versioned schema migrations and portable backups.

## 2. Core domain types

Illustrative TypeScript types:

```ts
type Period = "morning" | "evening";

type ObservationStatus =
  | { kind: "good" }
  | { kind: "symptoms"; tags: TagSnapshot[] };

interface TagSnapshot {
  id: string;          // permanent stable ID
  code: string;        // e.g. C
  name: string;        // e.g. Constipation
  colour: string;      // colour snapshot at time of recording
}

interface Observation {
  id: string;          // stable unique record ID
  date: string;        // YYYY-MM-DD calendar date
  period: Period;
  status?: ObservationStatus; // absent for a note-only period
  note?: string;
  createdAt: string;   // UTC ISO timestamp
  updatedAt: string;   // UTC ISO timestamp
}
```

A period with no Good/Symptoms status may still have a note. A note-only period is a valid Observation with `status` absent. When both status and note are empty, represent the period by the absence of an Observation record; do not persist empty records solely to represent unrecorded periods.

## 3. Tag YAML

Example `config/tags.yaml`:

```yaml
version: 1
tags:
  - id: constipation
    code: C
    name: Constipation
    description: Constipation
    colour: "#..."
    active: true

  - id: dyspepsia
    code: D
    name: Dyspepsia
    description: Dyspepsia
    colour: "#..."
    active: true

  - id: apocalypse
    code: A
    name: Apocalypse
    description: Apocalypse
    colour: "#..."
    active: true
```

The developer/designer must select actual colour values that meet contrast requirements. The ellipses above are placeholders, not valid production values.

`id` is permanent and unique. Do not reuse a removed ID for a different condition. `active` controls whether a tag is offered for new observations; it does not hide historical snapshots.

## 4. Tag snapshot semantics

When a tag is selected, copy its current ID, code, name and colour into the observation payload.

- Renaming a YAML tag changes new snapshots only.
- Changing a YAML colour changes new snapshots only.
- Removing/deactivating a YAML tag does not remove historical snapshots.
- Historical snapshots remain visible in the calendar and monthly summary.
- The legend should combine current active tags with historical inactive snapshots relevant to the data being viewed.
- If the same tag ID has multiple historical names/colours, preserve the actual snapshot used by each observation. The summary should aggregate by stable tag ID while displaying a sensible label and making historical variations understandable.

## 5. Dates and timestamps

- `date` is a calendar date string in ISO `YYYY-MM-DD` format.
- Do not convert a date-only value to a JavaScript `Date` at UTC midnight and then display it locally; that can shift the day.
- Use date-only arithmetic or a date library with explicit local-calendar semantics.
- The device's local date determines Today.
- `createdAt` and `updatedAt` are UTC ISO timestamps.
- `createdAt` is set once and preserved during edits.
- `updatedAt` changes on every successful edit.
- The observation's date/period identity is unique.

## 6. IndexedDB / Dexie schema

Use Dexie.js and versioned schema migrations.

Suggested physical schema:

```ts
interface EncryptedObservationRecord {
  id: string;          // opaque random ID
  iv: ArrayBuffer;     // AES-GCM IV
  ciphertext: ArrayBuffer;
  formatVersion: number;
}

interface SecurityMetadata {
  id: "security";
  formatVersion: number;
  pinSalt: ArrayBuffer;
  pinWrappedKey: ArrayBuffer;
  pinWrapIv: ArrayBuffer;
  recoverySalt: ArrayBuffer;
  recoveryWrappedKey: ArrayBuffer;
  recoveryWrapIv: ArrayBuffer;
  kdfParameters: object;
  failedAttempts: number;
  nextAllowedAttemptAt?: number;
}
```

This is a starting point, not a requirement to use exactly these table names. The important rule is that observation content is encrypted as a whole before writing. Do not create plaintext indexes on date, status, tag, note or other health-related fields. For the expected small dataset, decrypting the observation collection after unlock and filtering in memory is acceptable.

Security metadata should contain no plaintext PIN or recovery key. The PIN and recovery key wrapping design is described in `security-design.md`.

## 7. Observation uniqueness and updates

Enforce at most one observation per date and period. A suitable domain key is `${date}:${period}`; the physical encrypted record may use a random opaque ID with a unique domain identity inside the ciphertext.

When saving:
- Create `createdAt` only for a new observation.
- Preserve `createdAt` for existing observations.
- Update `updatedAt`.
- Validate that Good and symptom tags are mutually exclusive.
- Validate that symptom status contains at least one valid tag snapshot.
- Allow a note-only observation with no status.
- If status and note are both removed, delete the observation record rather than storing an empty record.

## 8. Monthly summary calculation

For the selected calendar month, iterate every calendar date and both periods.

For each period:
- No observation: increment unrecorded count.
- `kind === "good"`: increment Good count.
- `kind === "symptoms"`: increment symptom-period count once; increment each selected tag's frequency once.

**Open summary rule:** a note-only Observation has no Good/Symptoms status but is still a saved record. Confirm before Phase 2 whether it contributes to the summary's unrecorded-period count; do not infer the count from record existence alone.

A period with C+D therefore contributes:
- one symptom period;
- one C occurrence;
- one D occurrence.

A tag appearing in both Morning and Evening contributes two occurrences.

Do not count tag occurrences as the number of symptom periods. They are separate measures.

## 9. Database versioning and migrations

- Use Dexie versioned schema migrations.
- Migrations must be deterministic and tested.
- Preserve all records and encrypted content.
- A migration must not silently drop or reset data.
- Before a potentially destructive migration, create a recoverable backup or an equivalent safe rollback strategy.
- If migration fails, retain the previous data and show a clear recovery message.
- JSON backup format version is independent of IndexedDB schema version.

## 10. Backup data contract

A complete backup contains:
- Backup format version.
- Export timestamp.
- Application metadata/version.
- All observations for all dates.
- Morning and Evening records.
- Notes.
- Tag snapshots.
- Relevant tag definitions/configuration metadata.
- Any data required to restore the encrypted application state safely.

Do not include the application PIN. Do not include plaintext encryption keys or recovery keys.

See `backup-and-export.md` for encrypted container structure and restore semantics.

## 11. Data retention and deletion

- Clearing a period deletes that period's observation.
- Deleting a day removes both Morning and Evening observations after confirmation.
- No full reset-all feature in Phase 1.
- Removing a tag from YAML does not delete historical observations.
- No audit log is maintained.
