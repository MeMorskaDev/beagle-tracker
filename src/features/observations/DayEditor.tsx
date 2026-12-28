import { useEffect, useRef, useState } from 'react'
import { useObservations } from '../../app/ObservationProvider'
import { useOptionalPwaActions } from '../../app/PwaProvider'
import { formatDateLabel, getLocalDateKey } from '../../domain/dates'
import type {
  Observation,
  Period,
  TagConfiguration,
  TagSnapshot,
} from '../../domain/types'

function PeriodEditor({
  date,
  period,
  observation,
  config,
}: {
  date: string
  period: Period
  observation?: Observation
  config: TagConfiguration
}) {
  const { store } = useObservations()
  const label = period === 'morning' ? 'Morning' : 'Evening'
  const [noteOpen, setNoteOpen] = useState(Boolean(observation?.note))
  const status = observation?.status
  const selected = status?.kind === 'symptoms' ? status.tags : []
  const options: TagSnapshot[] = config.tags.filter((tag) => tag.active)
  // Selected historical snapshots take precedence over renamed definitions.
  const tags = [
    ...options.map((tag) => selected.find((old) => old.id === tag.id) ?? tag),
    ...selected.filter(
      (tag) => !options.some((option) => option.id === tag.id),
    ),
  ]

  function toggleTag(tag: TagSnapshot) {
    const next = selected.some((item) => item.id === tag.id)
      ? selected.filter((item) => item.id !== tag.id)
      : [
          ...selected,
          { id: tag.id, code: tag.code, name: tag.name, colour: tag.colour },
        ]
    store.edit(
      date,
      period,
      next.length ? { kind: 'symptoms', tags: next } : undefined,
      observation?.note,
    )
  }

  return (
    <fieldset className="period-editor">
      <legend>{label}</legend>
      <div className="period-options">
        <button
          type="button"
          className="setting-option"
          aria-pressed={status?.kind === 'good'}
          onClick={() =>
            store.edit(
              date,
              period,
              status?.kind === 'good' ? undefined : { kind: 'good' },
              observation?.note,
            )
          }
        >
          Good
        </button>
        {tags.map((tag) => (
          <button
            type="button"
            className="setting-option tag-option"
            key={tag.id}
            aria-label={`${tag.code}: ${tag.name}`}
            title={tag.name}
            aria-pressed={selected.some((item) => item.id === tag.id)}
            onClick={() => toggleTag(tag)}
          >
            <span
              className="tag-swatch"
              style={{ backgroundColor: tag.colour }}
              aria-hidden="true"
            />
            {tag.code}
          </button>
        ))}
      </div>
      <details
        className="period-note"
        open={noteOpen}
        onToggle={(event) => setNoteOpen(event.currentTarget.open)}
      >
        <summary>
          {label} note{observation?.note ? ' (has note)' : ''}
        </summary>
        <label htmlFor={`${period}-note`}>{label} note</label>
        <textarea
          id={`${period}-note`}
          rows={3}
          value={observation?.note ?? ''}
          onChange={(event) =>
            store.edit(date, period, status, event.target.value)
          }
        />
      </details>
      <button
        type="button"
        className="today-button"
        disabled={!observation}
        onClick={() => store.edit(date, period)}
      >
        Clear {label.toLowerCase()}
      </button>
    </fieldset>
  )
}

export function SaveStatus() {
  const { saveState, saveError, store } = useObservations()
  if (saveState === 'error')
    return (
      <div role="alert" className="configuration-warning">
        {saveError ??
          'Changes could not be applied. Your latest edits remain in memory.'}{' '}
        <button type="button" className="today-button" onClick={store.retry}>
          Retry
        </button>
      </div>
    )
  const message =
    saveState === 'saving'
      ? store.mode === 'encrypted'
        ? 'Encrypting and saving…'
        : 'Applying changes…'
      : saveState === 'saved'
        ? 'Saved to encrypted device storage.'
        : saveState === 'session'
          ? 'Applied in memory only — not saved to device.'
          : store.mode === 'encrypted'
            ? 'Ready — changes save to encrypted device storage.'
            : 'Demo ready — no device storage.'
  return (
    <p role="status" className="save-status">
      {message}
    </p>
  )
}

export default function DayEditor({
  date,
  config,
  onClose,
}: {
  date: string
  config: TagConfiguration
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { observations, store } = useObservations()
  const setActiveEdit = useOptionalPwaActions()?.setActiveEdit
  const [confirmDelete, setConfirmDelete] = useState(false)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const restoreDeleteFocus = useRef(false)
  const readOnly = date > getLocalDateKey()

  useEffect(() => {
    if (!setActiveEdit) return
    setActiveEdit(true)
    return () => setActiveEdit(false)
  }, [setActiveEdit])

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const element = dialog.current!
    element.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = previousOverflow
      opener?.focus()
    }
  }, [])

  useEffect(() => {
    if (confirmDelete) cancelButton.current?.focus()
    else if (restoreDeleteFocus.current) {
      const target = deleteButton.current
      if (target && !target.disabled) target.focus()
      else closeButton.current?.focus()
      restoreDeleteFocus.current = false
    }
  }, [confirmDelete])

  function cancelDelete() {
    restoreDeleteFocus.current = true
    setConfirmDelete(false)
  }

  return (
    <dialog
      ref={dialog}
      className="day-editor"
      role={confirmDelete ? 'alertdialog' : 'dialog'}
      aria-labelledby={confirmDelete ? 'delete-title' : 'editor-title'}
      aria-describedby={confirmDelete ? 'delete-description' : 'editor-warning'}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const controls = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), textarea:not(:disabled), summary',
          ),
        ].filter((element) => element.getClientRects().length > 0)
        const first = controls[0]
        const last = controls.at(-1)
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (confirmDelete) cancelDelete()
        else onClose()
      }}
    >
      <header className="editor-heading">
        <h2 id="editor-title">{formatDateLabel(date)}</h2>
        <button
          ref={closeButton}
          type="button"
          className="icon-button"
          aria-label="Close editor"
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <p id="editor-warning" className="settings-help">
        {store.mode === 'encrypted'
          ? 'Changes are encrypted before being saved to this device.'
          : 'Synthetic demo data only. Changes disappear on reload.'}
      </p>
      <SaveStatus />
      {confirmDelete ? (
        <section>
          <h3 id="delete-title">Delete this day?</h3>
          <p id="delete-description">
            Both Morning and Evening statuses and notes will be removed.
          </p>
          <div className="period-options">
            <button
              ref={cancelButton}
              type="button"
              className="today-button"
              onClick={cancelDelete}
            >
              Keep day
            </button>
            <button
              type="button"
              className="today-button"
              onClick={() => {
                store.deleteDay(date)
                cancelDelete()
              }}
            >
              Confirm delete day
            </button>
          </div>
        </section>
      ) : (
        <>
          <fieldset disabled={readOnly} className="editor-periods">
            <legend className="sr-only">Period observations</legend>
            {(['morning', 'evening'] as const).map((period) => (
              <PeriodEditor
                key={period}
                date={date}
                period={period}
                config={config}
                observation={observations.find(
                  (item) => item.date === date && item.period === period,
                )}
              />
            ))}
          </fieldset>
          <button
            ref={deleteButton}
            type="button"
            className="today-button"
            disabled={
              readOnly || !observations.some((item) => item.date === date)
            }
            onClick={() => setConfirmDelete(true)}
          >
            Delete day
          </button>
        </>
      )}
      {readOnly && <p>Future dates are read only.</p>}
    </dialog>
  )
}
