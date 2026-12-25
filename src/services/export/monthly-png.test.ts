import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Observation, TagConfiguration } from '../../domain/types'
import {
  drawMonthlyPng,
  getMonthlyPngLayout,
  monthlyPngFilename,
  renderMonthlyPng,
  type MonthlyPngInput,
} from './monthly-png'

interface FakeContext {
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  lineJoin: string
  font: string
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
  measureText(text: string): TextMetrics
  fillRect(x: number, y: number, width: number, height: number): void
  strokeRect(x: number, y: number, width: number, height: number): void
  beginPath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  closePath(): void
  stroke(): void
  fill(): void
  arc(x: number, y: number, radius: number, start: number, end: number): void
  fillText(text: string, x: number, y: number): void
  save(): void
  restore(): void
}

function createFakeContext() {
  const texts: string[] = []
  const rects: Array<{
    x: number
    y: number
    width: number
    height: number
    fillStyle: string
  }> = []
  const ctx: FakeContext = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText(text: string) {
      return { width: String(text).length * 10 } as TextMetrics
    },
    fillRect(x, y, width, height) {
      rects.push({ x, y, width, height, fillStyle: this.fillStyle })
    },
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    stroke() {},
    fill() {},
    arc() {},
    fillText(text) {
      texts.push(text)
    },
    save() {},
    restore() {},
  }
  return { ctx, texts, rects }
}

const config: TagConfiguration = {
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
    {
      id: 'dyspepsia',
      code: 'D',
      name: 'Dyspepsia',
      description: 'Dyspepsia',
      colour: '#2F6F9F',
      active: false,
    },
  ],
}

const observations: Observation[] = [
  {
    id: 'png-morning',
    date: '2026-12-15',
    period: 'morning',
    status: { kind: 'good' },
    note: 'Synthetic PNG secret note that must stay out',
    createdAt: '2026-12-15T08:00:00.000Z',
    updatedAt: '2026-12-15T08:00:00.000Z',
  },
  {
    id: 'png-evening',
    date: '2026-12-16',
    period: 'evening',
    status: {
      kind: 'symptoms',
      tags: [
        {
          id: 'constipation',
          code: 'C',
          name: 'Constipation',
          colour: '#9E3D32',
        },
        {
          id: 'dyspepsia',
          code: 'D',
          name: 'Dyspepsia',
          colour: '#2F6F9F',
        },
      ],
    },
    createdAt: '2026-12-16T20:00:00.000Z',
    updatedAt: '2026-12-16T20:00:00.000Z',
  },
  {
    id: 'png-other-month',
    date: '2026-11-30',
    period: 'morning',
    status: { kind: 'good' },
    createdAt: '2026-11-30T08:00:00.000Z',
    updatedAt: '2026-11-30T08:00:00.000Z',
  },
]

const input: MonthlyPngInput = {
  year: 2026,
  month: 12,
  observations,
  config,
  today: '2026-12-25',
  locale: 'en',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('monthly PNG calendar snapshot', () => {
  it('draws a light-browser calendar with branding, indicators, legend and summary', () => {
    const { ctx, texts, rects } = createFakeContext()
    const layout = drawMonthlyPng(
      ctx as unknown as CanvasRenderingContext2D,
      input,
    )
    expect(layout.width).toBe(1400)
    expect(layout.height).toBeGreaterThan(1200)
    expect(layout.weeks.length).toBeGreaterThanOrEqual(4)
    expect(rects[0]).toMatchObject({
      x: 0,
      y: 0,
      width: 1400,
      height: layout.height,
      fillStyle: '#f5f8f7',
    })

    const allText = texts.join('\n')
    expect(allText).toContain('Beagle')
    expect(allText).toContain('Monthly calendar snapshot')
    expect(allText).toContain('December 2026')
    for (const weekday of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      expect(texts).toContain(weekday)
    }
    expect(texts).toContain('15')
    expect(texts).toContain('16')
    expect(allText).toContain('M')
    expect(allText).toContain('E')
    expect(allText).toContain('✓')
    expect(allText).toContain('Tags')
    expect(allText).toContain('C  Constipation')
    expect(allText).toContain('D  Dyspepsia')
    expect(allText).toContain('Monthly summary')
    expect(allText).toContain('Good periods')
    expect(allText).toContain('Symptom periods')
    expect(allText).toContain('Unrecorded periods')
    expect(texts).toContain('60')
    expect(allText).toContain('C Constipation: 1')
    expect(allText).toContain('D Dyspepsia: 1')
    expect(allText).toContain(
      'Generated locally by Beagle. Notes and security data are not included.',
    )
    expect(allText).not.toContain('Synthetic PNG secret note')
    expect(allText).not.toContain('123456')
  })

  it('computes layout for the selected month only', () => {
    const layout = getMonthlyPngLayout(input)
    expect(layout.monthObservations.map((item) => item.date)).toEqual([
      '2026-12-15',
      '2026-12-16',
    ])
    expect(layout.summary.good).toBe(1)
    expect(layout.summary.symptoms).toBe(1)
    expect(layout.summary.unrecorded).toBe(60)
  })

  it('renders a PNG blob through a canvas and rejects unavailable contexts', async () => {
    const { ctx } = createFakeContext()
    const toBlob = vi.fn((callback: (blob: Blob | null) => void) => {
      callback(new Blob(['synthetic-png'], { type: 'image/png' }))
    })
    const originalCreateElement = document.createElement.bind(document)
    const createElement = vi
      .spyOn(document, 'createElement')
      .mockImplementation((tagName: string) => {
        if (tagName !== 'canvas') return originalCreateElement(tagName)
        const canvas = originalCreateElement('canvas')
        Object.defineProperty(canvas, 'getContext', {
          value: vi.fn(() => ctx),
        })
        Object.defineProperty(canvas, 'toBlob', { value: toBlob })
        return canvas
      })
    const blob = await renderMonthlyPng(input)
    expect(blob.type).toBe('image/png')
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png')
    createElement.mockRestore()

    vi.spyOn(document, 'createElement').mockImplementation((tagName) => {
      if (tagName !== 'canvas') return originalCreateElement(tagName)
      const canvas = originalCreateElement('canvas')
      Object.defineProperty(canvas, 'getContext', { value: () => null })
      return canvas
    })
    await expect(renderMonthlyPng(input)).rejects.toThrow(
      'unavailable in this browser',
    )
  })

  it('names the PNG with the selected month', () => {
    expect(monthlyPngFilename(2026, 12)).toBe('beagle-2026-12.png')
  })
})
