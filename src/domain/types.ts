export type Period = 'morning' | 'evening'

export type ObservationStatus =
  { kind: 'good' } | { kind: 'symptoms'; tags: TagSnapshot[] }

export interface TagSnapshot {
  id: string
  code: string
  name: string
  colour: string
}

export interface Observation {
  id: string
  date: string
  period: Period
  status?: ObservationStatus
  note?: string
  createdAt: string
  updatedAt: string
}

export interface TagDefinition {
  id: string
  code: string
  name: string
  description: string
  colour: string
  active: boolean
}

export interface TagConfiguration {
  version: number
  tags: TagDefinition[]
}
