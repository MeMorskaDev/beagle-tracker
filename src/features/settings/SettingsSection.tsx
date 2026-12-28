import type { ReactNode } from 'react'

export default function SettingsSection({
  id,
  title,
  hint,
  open,
  onOpenChange,
  children,
}: {
  id: string
  title: string
  hint: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <details
      id={id}
      className="settings-section"
      open={open}
      tabIndex={-1}
      onToggle={(event) => {
        const next = event.currentTarget.open
        if (next !== open) onOpenChange(next)
      }}
    >
      <summary className="settings-section-summary">
        <span className="settings-section-title">{title}</span>
        <span className="settings-section-hint">{hint}</span>
        <span className="settings-section-chevron" aria-hidden="true" />
      </summary>
      <div className="settings-section-body">{children}</div>
    </details>
  )
}
