import { useState, type FormEvent } from 'react'
import { useTagConfiguration } from '../../app/TagConfigurationProvider'
import type { TagDefinition } from '../../domain/types'

interface TagForm {
  id?: string
  code: string
  name: string
  description: string
  colour: string
  active: boolean
}

const newTagForm: TagForm = {
  code: '',
  name: '',
  description: '',
  colour: '#237463',
  active: true,
}

function colourPickerValue(colour: string): string {
  return /^#[0-9a-f]{6}$/i.test(colour) ? colour.toLowerCase() : '#237463'
}

export default function TagSettingsPanel() {
  const { state, saving, saveError, save, reset, clearSaveError } =
    useTagConfiguration()
  const [form, setForm] = useState<TagForm | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [message, setMessage] = useState('')

  if (state.status === 'loading') {
    return (
      <p className="tag-legend-loading" role="status">
        Loading tag configuration…
      </p>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="configuration-warning" role="alert">
        {state.message}
      </div>
    )
  }

  const tags = state.config.tags

  function beginAdd() {
    clearSaveError()
    setMessage('')
    setDeleteId(null)
    setConfirmReset(false)
    setForm({ ...newTagForm })
  }

  function beginEdit(tag: TagDefinition) {
    clearSaveError()
    setMessage('')
    setDeleteId(null)
    setConfirmReset(false)
    setForm({ ...tag })
  }

  async function persist(nextTags: TagDefinition[], success: string) {
    clearSaveError()
    setMessage('')
    try {
      await save({ version: 1, tags: nextTags })
      setMessage(success)
      return true
    } catch {
      return false
    }
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form || saving) return
    const nextTag: TagDefinition = {
      id: form.id ?? crypto.randomUUID(),
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      description: form.description.trim(),
      colour: form.colour.trim(),
      active: form.id
        ? (tags.find((tag) => tag.id === form.id)?.active ?? form.active)
        : true,
    }
    const nextTags = form.id
      ? tags.map((tag) => (tag.id === form.id ? nextTag : tag))
      : [...tags, nextTag]
    const saved = await persist(
      nextTags,
      form.id
        ? `${nextTag.name} saved to encrypted storage.`
        : `${nextTag.name} added to encrypted storage.`,
    )
    if (saved) setForm(null)
  }

  async function toggleActive(tag: TagDefinition) {
    await persist(
      tags.map((item) =>
        item.id === tag.id ? { ...item, active: !item.active } : item,
      ),
      `${tag.name} ${tag.active ? 'deactivated' : 'activated'}.`,
    )
  }

  async function moveTag(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= tags.length) return
    const next = [...tags]
    ;[next[index], next[target]] = [next[target], next[index]]
    await persist(next, 'Tag order saved in encrypted storage.')
  }

  async function confirmDelete(tag: TagDefinition) {
    const next = tags.filter((item) => item.id !== tag.id)
    const saved = await persist(
      next,
      `${tag.name} removed. Historical entries that used it are unchanged.`,
    )
    if (saved) {
      setDeleteId(null)
      if (form?.id === tag.id) setForm(null)
    }
  }

  async function resetDefaults() {
    clearSaveError()
    setMessage('')
    try {
      await reset()
      setConfirmReset(false)
      setForm(null)
      setDeleteId(null)
      setMessage('Default symptom tags restored.')
    } catch {
      // The provider displays the error.
    }
  }

  return (
    <div className="tag-settings">
      <p className="settings-help">
        Customize the symptom tags offered when recording a period. Changes
        apply to new entries immediately. Deactivating or removing a tag does
        not change or remove historical entries that used it.
      </p>

      {!tags.length && (
        <p className="settings-help">
          No symptom tags are configured. You can still record Good and notes,
          add a tag, or restore the defaults.
        </p>
      )}

      {tags.length > 0 && (
        <ul className="tag-settings-list">
          {tags.map((tag, index) => (
            <li key={tag.id} className="tag-settings-item">
              <div className="tag-settings-summary">
                <span
                  className="tag-swatch"
                  style={{ backgroundColor: tag.colour }}
                  aria-hidden="true"
                />
                <div className="tag-settings-text">
                  <strong>
                    {tag.code}: {tag.name}
                  </strong>
                  <span>
                    {tag.active ? 'Active' : 'Inactive'}
                    {tag.description ? ` — ${tag.description}` : ''}
                  </span>
                </div>
              </div>
              <div className="tag-settings-actions">
                <button
                  type="button"
                  className="today-button"
                  aria-label={`Move ${tag.name} up`}
                  disabled={saving || index === 0}
                  onClick={() => {
                    void moveTag(index, -1)
                  }}
                >
                  Up
                </button>
                <button
                  type="button"
                  className="today-button"
                  aria-label={`Move ${tag.name} down`}
                  disabled={saving || index === tags.length - 1}
                  onClick={() => {
                    void moveTag(index, 1)
                  }}
                >
                  Down
                </button>
                <button
                  type="button"
                  className="today-button"
                  aria-label={`${tag.active ? 'Deactivate' : 'Activate'} ${tag.name}`}
                  aria-pressed={tag.active}
                  disabled={saving}
                  onClick={() => {
                    void toggleActive(tag)
                  }}
                >
                  {tag.active ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  className="today-button"
                  aria-label={`Edit ${tag.name}`}
                  disabled={saving}
                  onClick={() => beginEdit(tag)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="today-button"
                  aria-label={`Delete ${tag.name}`}
                  disabled={saving}
                  onClick={() => {
                    setDeleteId(tag.id)
                    setConfirmReset(false)
                    setMessage('')
                  }}
                >
                  Delete
                </button>
              </div>
              {deleteId === tag.id && (
                <div
                  className="tag-settings-confirm"
                  role="group"
                  aria-label={`Confirm deleting ${tag.name}`}
                >
                  <p>
                    Remove {tag.name}? Historical entries will keep the tag name
                    and colour they recorded.
                  </p>
                  <div className="export-actions">
                    <button
                      type="button"
                      className="primary-button"
                      disabled={saving}
                      onClick={() => {
                        void confirmDelete(tag)
                      }}
                    >
                      Confirm delete {tag.name}
                    </button>
                    <button
                      type="button"
                      className="today-button"
                      disabled={saving}
                      onClick={() => setDeleteId(null)}
                    >
                      Keep {tag.name}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="export-actions tag-settings-toolbar">
        <button
          type="button"
          className="today-button"
          disabled={saving || form !== null}
          onClick={beginAdd}
        >
          Add tag
        </button>
        <button
          type="button"
          className="today-button"
          disabled={saving || confirmReset}
          onClick={() => {
            setConfirmReset(true)
            setDeleteId(null)
            setMessage('')
          }}
        >
          Reset to defaults
        </button>
      </div>

      {confirmReset && (
        <div
          className="tag-settings-confirm"
          role="group"
          aria-label="Confirm resetting symptom tags"
        >
          <p>
            Replace your custom tag list with the three default tags
            (Constipation, Dyspepsia and Apocalypse)? Historical entries are not
            changed.
          </p>
          <div className="export-actions">
            <button
              type="button"
              className="primary-button"
              disabled={saving}
              onClick={() => {
                void resetDefaults()
              }}
            >
              Confirm reset to defaults
            </button>
            <button
              type="button"
              className="today-button"
              disabled={saving}
              onClick={() => setConfirmReset(false)}
            >
              Cancel reset
            </button>
          </div>
        </div>
      )}

      {form && (
        <form className="tag-settings-form" onSubmit={submitForm}>
          <h3>{form.id ? 'Edit tag' : 'Add tag'}</h3>
          <div className="tag-settings-fields">
            <label htmlFor="tag-code">Code</label>
            <input
              id="tag-code"
              className="vault-input"
              value={form.code}
              maxLength={3}
              required
              disabled={saving}
              onChange={(event) =>
                setForm({
                  ...form,
                  code: event.target.value.toUpperCase(),
                })
              }
            />
            <span className="settings-help">
              1 to 3 uppercase letters or numbers, for example C or D2.
            </span>

            <label htmlFor="tag-name">Name</label>
            <input
              id="tag-name"
              className="vault-input"
              value={form.name}
              maxLength={120}
              required
              disabled={saving}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
            />

            <label htmlFor="tag-description">Description (optional)</label>
            <input
              id="tag-description"
              className="vault-input"
              value={form.description}
              maxLength={500}
              disabled={saving}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
            />

            <label htmlFor="tag-colour">Colour</label>
            <input
              id="tag-colour"
              type="color"
              className="tag-colour-picker"
              value={colourPickerValue(form.colour)}
              disabled={saving}
              onChange={(event) =>
                setForm({ ...form, colour: event.target.value })
              }
            />

            <label htmlFor="tag-colour-hex">Hex colour</label>
            <input
              id="tag-colour-hex"
              className="vault-input"
              value={form.colour}
              maxLength={7}
              placeholder="#237463"
              required
              disabled={saving}
              onChange={(event) =>
                setForm({ ...form, colour: event.target.value })
              }
            />
          </div>
          <div className="export-actions">
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? 'Saving…' : form.id ? 'Save tag' : 'Create tag'}
            </button>
            <button
              type="button"
              className="today-button"
              disabled={saving}
              onClick={() => {
                setForm(null)
                clearSaveError()
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {saveError && (
        <p className="vault-error" role="alert">
          {saveError}
        </p>
      )}
      {message && (
        <p className="settings-help backup-result" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
