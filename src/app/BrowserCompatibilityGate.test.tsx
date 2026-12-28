import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import BrowserCompatibilityGate from './BrowserCompatibilityGate'

describe('browser compatibility gate', () => {
  it('renders the application when the browser is supported', () => {
    render(
      <BrowserCompatibilityGate
        support={{
          supported: true,
          browser: 'chrome',
          blockingReasons: [],
          notices: [],
        }}
      >
        <p>Synthetic application content</p>
      </BrowserCompatibilityGate>,
    )
    expect(
      screen.getByText('Synthetic application content'),
    ).toBeInTheDocument()
  })

  it('shows a friendly unsupported-browser message without mounting the app', () => {
    render(
      <BrowserCompatibilityGate
        support={{
          supported: false,
          browser: 'firefox',
          blockingReasons: [
            'Beagle is not supported in Firefox. Use Chrome on Android 13+ (Chrome 159+) or desktop Chrome.',
          ],
          notices: [],
        }}
      >
        <p>Synthetic application content</p>
      </BrowserCompatibilityGate>,
    )
    expect(
      screen.getByRole('heading', {
        name: 'This browser is not supported yet',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'not supported in Firefox',
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'has not been opened, changed or reset',
    )
    expect(
      screen.queryByText('Synthetic application content'),
    ).not.toBeInTheDocument()
  })
})
