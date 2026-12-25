import {
  getLocalDateKey,
  getMonthGrid,
  formatMonthHeading,
  type CalendarDay,
} from '../../domain/dates'
import { calculateMonthlySummary } from '../../domain/summary'
import type {
  Observation,
  ObservationStatus,
  TagConfiguration,
  TagSnapshot,
} from '../../domain/types'

const WIDTH = 1400
const PADDING = 70
const HEADER_HEIGHT = 120
const WEEKDAY_HEIGHT = 44
const CELL_HEIGHT = 156
const LEGEND_COLUMNS = 4
const SUMMARY_COLUMNS = 3

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const colours = {
  page: '#f5f8f7',
  surface: '#ffffff',
  ink: '#243c38',
  muted: '#647a75',
  line: '#dce7e3',
  accent: '#247a69',
  accentSoft: '#e5f1ed',
  weekend: '#eef5f2',
  outside: '#f8fbfa',
  good: '#2f7d4f',
} as const

export interface MonthlyPngInput {
  year: number
  month: number
  observations: readonly Observation[]
  config: TagConfiguration
  today?: string
  locale?: string
}

export interface MonthlyPngLayout {
  width: number
  height: number
  weeks: CalendarDay[][]
  gridTop: number
  cellWidth: number
  cellHeight: number
  legendTop: number
  legendTags: TagSnapshot[]
  summaryTop: number
  summary: ReturnType<typeof calculateMonthlySummary>
  summaryTagRows: number
  footerTop: number
  monthHeading: string
  monthObservations: Observation[]
}

function monthPrefix(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-`
}

function legendTags(
  config: TagConfiguration,
  monthObservations: readonly Observation[],
): TagSnapshot[] {
  const active: TagSnapshot[] = config.tags
    .filter((tag) => tag.active)
    .map((tag) => ({
      id: tag.id,
      code: tag.code,
      name: tag.name,
      colour: tag.colour,
    }))
  const history = monthObservations.flatMap((item) =>
    item.status?.kind === 'symptoms' ? item.status.tags : [],
  )
  return [...active, ...history].filter(
    (tag, index, all) =>
      all.findIndex(
        (other) =>
          other.id === tag.id &&
          other.code === tag.code &&
          other.name === tag.name &&
          other.colour === tag.colour,
      ) === index,
  )
}

export function getMonthlyPngLayout(input: MonthlyPngInput): MonthlyPngLayout {
  const { year, month, observations, config, today, locale } = input
  const prefix = monthPrefix(year, month)
  const monthObservations = observations
    .filter((item) => item.date.startsWith(prefix))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.period === b.period ? 0 : a.period === 'morning' ? -1 : 1),
    )
  const weeks = getMonthGrid(year, month, today ?? getLocalDateKey())
  const cellWidth = (WIDTH - PADDING * 2) / 7
  const gridTop = PADDING + HEADER_HEIGHT + WEEKDAY_HEIGHT
  const gridBottom = gridTop + weeks.length * CELL_HEIGHT
  const tags = legendTags(config, monthObservations)
  const legendRows = Math.max(1, Math.ceil(tags.length / LEGEND_COLUMNS))
  const legendHeight = 34 + legendRows * 42
  const legendTop = gridBottom + 34
  const summary = calculateMonthlySummary(monthObservations, year, month)
  const summaryTagRows = Math.max(
    1,
    Math.ceil(summary.tags.length / LEGEND_COLUMNS),
  )
  const summaryTop = legendTop + legendHeight + 26
  const summaryHeight = 34 + 92 + summaryTagRows * 30
  const footerTop = summaryTop + summaryHeight + 22
  const height = footerTop + 34 + PADDING
  return {
    width: WIDTH,
    height,
    weeks,
    gridTop,
    cellWidth,
    cellHeight: CELL_HEIGHT,
    legendTop,
    legendTags: tags,
    summaryTop,
    summary,
    summaryTagRows,
    footerTop,
    monthHeading: formatMonthHeading(year, month, locale),
    monthObservations,
  }
}

function contrastText(colour: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(colour)
  if (!match) return colours.ink
  const value = Number.parseInt(match[1], 16)
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map(
    (channel) => {
      const normalized = channel / 255
      return normalized <= 0.03928
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4
    },
  )
  const luminance =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  return luminance > 0.45 ? '#172421' : '#ffffff'
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let shortened = text
  while (
    shortened.length > 1 &&
    ctx.measureText(`${shortened}…`).width > maxWidth
  ) {
    shortened = shortened.slice(0, -1)
  }
  return `${shortened}…`
}

function drawBrand(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const centerX = x + 28
  const centerY = y + 28
  const radius = 27
  ctx.save()
  ctx.strokeStyle = colours.accent
  ctx.fillStyle = colours.accent
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let index = 0; index < 6; index += 1) {
    const angle = (-90 + index * 60) * (Math.PI / 180)
    const pointX = centerX + radius * Math.cos(angle)
    const pointY = centerY + radius * Math.sin(angle)
    if (index === 0) ctx.moveTo(pointX, pointY)
    else ctx.lineTo(pointX, pointY)
  }
  ctx.closePath()
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(centerX - 12, centerY)
  ctx.lineTo(centerX + 12, centerY)
  ctx.moveTo(centerX, centerY - 12)
  ctx.lineTo(centerX, centerY + 12)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(centerX, centerY, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawPeriodStatus(
  ctx: CanvasRenderingContext2D,
  status: ObservationStatus | undefined,
  x: number,
  centerY: number,
  cellRight: number,
): void {
  if (!status) return
  if (status.kind === 'good') {
    ctx.fillStyle = colours.good
    ctx.font = '700 24px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('✓', x, centerY + 1)
    return
  }
  ctx.font = '700 16px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  let badgeX = x
  let index = 0
  for (; index < status.tags.length; index += 1) {
    const tag = status.tags[index]
    const badgeWidth = Math.max(30, ctx.measureText(tag.code).width + 18)
    if (badgeX + badgeWidth > cellRight - 8) break
    ctx.fillStyle = tag.colour
    ctx.fillRect(badgeX, centerY - 13, badgeWidth, 26)
    ctx.fillStyle = contrastText(tag.colour)
    ctx.fillText(tag.code, badgeX + badgeWidth / 2, centerY + 1)
    badgeX += badgeWidth + 6
  }
  if (index < status.tags.length) {
    ctx.fillStyle = colours.muted
    ctx.textAlign = 'left'
    ctx.fillText(`+${status.tags.length - index}`, badgeX, centerY + 1)
  }
}

function drawLayout(
  ctx: CanvasRenderingContext2D,
  layout: MonthlyPngLayout,
): void {
  const { width, height, weeks, gridTop, cellWidth, cellHeight } = layout
  const contentWidth = width - PADDING * 2
  ctx.save()
  ctx.fillStyle = colours.page
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'alphabetic'

  drawBrand(ctx, PADDING, PADDING)
  ctx.textAlign = 'left'
  ctx.fillStyle = colours.ink
  ctx.font = '700 40px system-ui, sans-serif'
  ctx.fillText('Beagle', PADDING + 72, PADDING + 42)
  ctx.fillStyle = colours.muted
  ctx.font = '400 19px system-ui, sans-serif'
  ctx.fillText('Monthly calendar snapshot', PADDING + 72, PADDING + 70)
  ctx.textAlign = 'right'
  ctx.fillStyle = colours.ink
  ctx.font = '650 42px system-ui, sans-serif'
  ctx.fillText(layout.monthHeading, width - PADDING, PADDING + 46)
  ctx.fillStyle = colours.muted
  ctx.font = '400 19px system-ui, sans-serif'
  ctx.fillText(
    'No notes are included in this image',
    width - PADDING,
    PADDING + 74,
  )
  ctx.textAlign = 'left'

  // Weekday headings
  const weekdaysTop = PADDING + HEADER_HEIGHT
  WEEKDAYS.forEach((label, column) => {
    const x = PADDING + column * cellWidth
    ctx.fillStyle = column >= 5 ? colours.accentSoft : colours.surface
    ctx.fillRect(x, weekdaysTop, cellWidth, WEEKDAY_HEIGHT)
    ctx.fillStyle = colours.muted
    ctx.font = '700 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(label, x + cellWidth / 2, weekdaysTop + 30)
  })
  ctx.textAlign = 'left'

  const byDatePeriod = new Map<string, Observation>()
  for (const observation of layout.monthObservations) {
    byDatePeriod.set(`${observation.date}:${observation.period}`, observation)
  }

  weeks.forEach((week, row) => {
    week.forEach((day, column) => {
      const x = PADDING + column * cellWidth
      const y = gridTop + row * cellHeight
      const right = x + cellWidth
      ctx.fillStyle = !day.inDisplayedMonth
        ? colours.outside
        : day.isWeekend
          ? colours.weekend
          : colours.surface
      ctx.fillRect(x, y, cellWidth, cellHeight)
      ctx.strokeStyle = colours.line
      ctx.lineWidth = 1
      ctx.strokeRect(x, y, cellWidth, cellHeight)

      ctx.fillStyle = day.inDisplayedMonth ? colours.ink : colours.muted
      ctx.font = day.isToday
        ? '800 24px system-ui, sans-serif'
        : '650 22px system-ui, sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(String(day.day), x + 12, y + 32)
      if (day.isToday) {
        ctx.fillStyle = colours.accent
        ctx.fillRect(x + 10, y + 38, 22, 3)
      }

      ;(['morning', 'evening'] as const).forEach((period, index) => {
        const centerY = y + 76 + index * 44
        ctx.fillStyle = colours.muted
        ctx.font = '700 15px system-ui, sans-serif'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillText(period === 'morning' ? 'M' : 'E', x + 12, centerY)
        const observation = byDatePeriod.get(`${day.date}:${period}`)
        drawPeriodStatus(ctx, observation?.status, x + 42, centerY, right)
      })
    })
  })

  // Tag legend
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = colours.ink
  ctx.font = '700 26px system-ui, sans-serif'
  ctx.fillText('Tags', PADDING, layout.legendTop + 24)
  if (!layout.legendTags.length) {
    ctx.fillStyle = colours.muted
    ctx.font = '400 19px system-ui, sans-serif'
    ctx.fillText('No tags configured.', PADDING, layout.legendTop + 58)
  }
  const legendColumnWidth = contentWidth / LEGEND_COLUMNS
  layout.legendTags.forEach((tag, index) => {
    const column = index % LEGEND_COLUMNS
    const row = Math.floor(index / LEGEND_COLUMNS)
    const x = PADDING + column * legendColumnWidth
    const y = layout.legendTop + 36 + row * 42
    ctx.fillStyle = tag.colour
    ctx.fillRect(x, y, 18, 18)
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'
    ctx.lineWidth = 1
    ctx.strokeRect(x, y, 18, 18)
    ctx.fillStyle = colours.ink
    ctx.font = '600 19px system-ui, sans-serif'
    ctx.fillText(
      fitText(ctx, `${tag.code}  ${tag.name}`, legendColumnWidth - 36),
      x + 26,
      y + 16,
    )
  })

  // Monthly summary
  ctx.fillStyle = colours.ink
  ctx.font = '700 26px system-ui, sans-serif'
  ctx.fillText('Monthly summary', PADDING, layout.summaryTop + 24)
  const cards = [
    { label: 'Good periods', value: layout.summary.good },
    { label: 'Symptom periods', value: layout.summary.symptoms },
    { label: 'Unrecorded periods', value: layout.summary.unrecorded },
  ]
  const cardGap = 14
  const cardWidth =
    (contentWidth - cardGap * (SUMMARY_COLUMNS - 1)) / SUMMARY_COLUMNS
  cards.forEach((card, index) => {
    const x = PADDING + index * (cardWidth + cardGap)
    const y = layout.summaryTop + 38
    ctx.fillStyle = colours.surface
    ctx.fillRect(x, y, cardWidth, 84)
    ctx.strokeStyle = colours.line
    ctx.lineWidth = 1
    ctx.strokeRect(x, y, cardWidth, 84)
    ctx.fillStyle = colours.muted
    ctx.font = '500 18px system-ui, sans-serif'
    ctx.fillText(card.label, x + 16, y + 30)
    ctx.fillStyle = colours.ink
    ctx.font = '700 34px system-ui, sans-serif'
    ctx.fillText(String(card.value), x + 16, y + 68)
  })

  if (!layout.summary.tags.length) {
    ctx.fillStyle = colours.muted
    ctx.font = '400 19px system-ui, sans-serif'
    ctx.fillText('No symptom tags recorded.', PADDING, layout.summaryTop + 152)
  }
  layout.summary.tags.forEach((frequency, index) => {
    const column = index % LEGEND_COLUMNS
    const row = Math.floor(index / LEGEND_COLUMNS)
    const x = PADDING + column * legendColumnWidth
    const y = layout.summaryTop + 150 + row * 30
    const variant = frequency.variants[0]
    if (variant) {
      ctx.fillStyle = variant.colour
      ctx.fillRect(x, y - 14, 14, 14)
    }
    const labels = frequency.variants
      .map((item) => `${item.code} ${item.name}`)
      .join(' / ')
    ctx.fillStyle = colours.ink
    ctx.font = '500 18px system-ui, sans-serif'
    ctx.fillText(
      fitText(ctx, `${labels}: ${frequency.count}`, legendColumnWidth - 34),
      x + 22,
      y,
    )
  })

  ctx.fillStyle = colours.muted
  ctx.font = '400 18px system-ui, sans-serif'
  ctx.fillText(
    'Generated locally by Beagle. Notes and security data are not included.',
    PADDING,
    layout.footerTop + 22,
  )
  ctx.restore()
}

export function drawMonthlyPng(
  ctx: CanvasRenderingContext2D,
  input: MonthlyPngInput,
): MonthlyPngLayout {
  const layout = getMonthlyPngLayout(input)
  drawLayout(ctx, layout)
  return layout
}

export async function renderMonthlyPng(input: MonthlyPngInput): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Monthly PNG rendering is unavailable in this browser.')
  }
  const layout = getMonthlyPngLayout(input)
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Monthly PNG rendering is unavailable in this browser.')
  }
  drawMonthlyPng(ctx, input)
  return new Promise<Blob>((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('The calendar image could not be created.'))
      return
    }
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('The calendar image could not be created.'))
    }, 'image/png')
  })
}

export function monthlyPngFilename(year: number, month: number): string {
  return `beagle-${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}.png`
}
