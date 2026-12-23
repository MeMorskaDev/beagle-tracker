import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

vi.mock('../config/tag-config', () => ({
  loadTagConfiguration: vi.fn(async () => ({
    config: {
      version: 1,
      tags: [
        {
          id: 'constipation',
          code: 'C',
          name: 'Constipation',
          description: 'Constipation',
          colour: '#9E3D32',
          active: true,
        },
      ],
    },
    source: 'network',
  })),
  TagConfigurationError: class TagConfigurationError extends Error {},
}))

describe('application shell', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', import.meta.env.BASE_URL)
    window.location.hash = ''
  })

  it('shows the monthly calendar and navigates across months', async () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Calendar' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader')).toHaveLength(7)
    expect(await screen.findByText('Constipation')).toBeInTheDocument()

    const monthHeading = screen.getByRole('heading', {
      level: 2,
      name: /\d{4}$/,
    })
    const currentMonth = monthHeading.textContent
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(monthHeading.textContent).not.toBe(currentMonth)

    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(monthHeading.textContent).toBe(currentMonth)
  })

  it('persists theme and text-size preferences from Settings', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))

    fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
    fireEvent.click(screen.getByRole('button', { name: 'Large' }))

    await waitFor(() => {
      expect(document.documentElement).toHaveClass('dark')
      expect(document.documentElement).toHaveAttribute(
        'data-text-size',
        'large',
      )
    })
    expect(window.localStorage.getItem('beagle-theme')).toBe('dark')
    expect(window.localStorage.getItem('beagle-text-size')).toBe('large')
  })
})
