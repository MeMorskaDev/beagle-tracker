import { useState } from 'react'
import { HashRouter } from 'react-router-dom'
import { ThemeProvider } from './ThemeProvider'
import VaultGate from './VaultGate'
import {
  createWebLocksSessionCoordinator,
  type SessionCoordinator,
} from '../services/security/session-coordinator'
import { VaultService } from '../services/security/vault-service'

export interface AppProps {
  coordinator?: SessionCoordinator
  service?: VaultService
}

export default function App({
  coordinator: suppliedCoordinator,
  service: suppliedService,
}: AppProps = {}) {
  const [coordinator] = useState(
    () => suppliedCoordinator ?? createWebLocksSessionCoordinator(),
  )
  const [service] = useState(() => suppliedService ?? new VaultService())

  return (
    <HashRouter>
      <ThemeProvider>
        <VaultGate service={service} coordinator={coordinator} />
      </ThemeProvider>
    </HashRouter>
  )
}
