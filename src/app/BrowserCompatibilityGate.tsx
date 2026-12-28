import type { ReactNode } from 'react'
import {
  RECOMMENDED_BROWSER_MESSAGE,
  type BrowserSupportResult,
} from '../services/pwa/browser-support'

export default function BrowserCompatibilityGate({
  support,
  children,
}: {
  support: BrowserSupportResult
  children: ReactNode
}) {
  if (support.supported) return <>{children}</>

  return (
    <main className="vault-gate-shell">
      <section
        className="vault-card browser-compatibility"
        role="alert"
        aria-labelledby="browser-compatibility-title"
      >
        <p className="eyebrow">BROWSER COMPATIBILITY</p>
        <h1 id="browser-compatibility-title">
          This browser is not supported yet
        </h1>
        <p className="vault-intro">
          Beagle could not start safely in this browser. Your encrypted data has
          not been opened, changed or reset.
        </p>
        <ul className="browser-compatibility-reasons">
          {support.blockingReasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        <p className="vault-warning">
          {RECOMMENDED_BROWSER_MESSAGE} Open Beagle there to continue.
        </p>
      </section>
    </main>
  )
}
