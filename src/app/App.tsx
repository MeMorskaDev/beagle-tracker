import { useState } from 'react'
import { HashRouter } from 'react-router-dom'
import { ThemeProvider } from './ThemeProvider'
import VaultGate from './VaultGate'
import BrowserCompatibilityGate from './BrowserCompatibilityGate'
import { PwaProvider } from './PwaProvider'
import {
  createWebLocksSessionCoordinator,
  type SessionCoordinator,
} from '../services/security/session-coordinator'
import { VaultService } from '../services/security/vault-service'
import {
  assessBrowserSupport,
  type BrowserSupportResult,
} from '../services/pwa/browser-support'

export interface AppProps {
  coordinator?: SessionCoordinator
  service?: VaultService
  support?: BrowserSupportResult
}

export default function App({
  coordinator: suppliedCoordinator,
  service: suppliedService,
  support: suppliedSupport,
}: AppProps = {}) {
  const [coordinator] = useState(
    () => suppliedCoordinator ?? createWebLocksSessionCoordinator(),
  )
  const [service] = useState(() => suppliedService ?? new VaultService())
  const [support] = useState(() => suppliedSupport ?? assessBrowserSupport())

  return (
    <HashRouter>
      <BrowserCompatibilityGate support={support}>
        <ThemeProvider>
          <PwaProvider>
            <VaultGate service={service} coordinator={coordinator} />
          </PwaProvider>
        </ThemeProvider>
      </BrowserCompatibilityGate>
    </HashRouter>
  )
}
