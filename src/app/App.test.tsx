import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App'

describe('application shell', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', import.meta.env.BASE_URL)
    window.location.hash = ''
  })

  it('renders the calendar shell and navigates to settings', () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { level: 2, name: 'Your calendar is ready' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))

    expect(
      screen.getByRole('heading', { level: 1, name: 'Settings' }),
    ).toBeInTheDocument()
  })
})
