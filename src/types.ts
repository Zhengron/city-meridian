export interface Size {
  length: number
  width: number
  height: number
}

export interface Suggestion extends Size {
  id: 's' | 'm' | 'l' | 'xl'
  name: string
}

export type GroupId =
  | 'road'
  | 'terrain'
  | 'zone'
  | 'park'
  | 'home'
  | 'office'
  | 'civic'
  | 'industry'
  | 'logistics'
  | 'port'

export interface Flags {
  access: 'vehicle' | 'either' | 'sea' | 'none'
  home?: boolean
  talent?: boolean
  office?: boolean
  retail?: boolean
  school?: boolean
  clinic?: boolean
  fire?: boolean
  leisure?: boolean
  buffer?: boolean
  factory?: boolean
  noise?: boolean
  power?: boolean
  rd?: number
  logistics?: boolean
  cold?: boolean
  hub?: boolean
  yard?: boolean
  dispatch?: boolean
  berth?: boolean
  waterPark?: boolean
  expectZone?: string
}

export interface Cap {
  residents?: number
  jobs?: number
  retail?: number
  freight?: number
  seats?: number
  clinic?: number
  leisure?: number
  output?: number
  throughput?: number
  sea?: number
  pcu?: number
}

export interface CatalogItem {
  id: string
  name: string
  group: GroupId
  summary: string
  floorHeight: number
  heightScales: boolean
  min: Size
  max: Size
  limitNote: string
  anchor: Size
  cap: Cap
  speed: number
  suggestions: Suggestion[]
  flags: Flags
}

export interface Place {
  id: string
  catalogId: string
  name: string
  x: number
  z: number
  length: number
  width: number
  height: number
  rot: number
}

export interface Poly {
  id: string
  catalogId: string
  name: string
  width: number
  height: number
  points: Pt[]
}

export interface Pt {
  x: number
  z: number
}

export interface Terrain {
  cols: number
  rows: number
  cell: number
  cells: number[]
}

export interface City {
  schema: 1
  name: string
  clockMin: number
  terrain: Terrain
  objects: Place[]
  roads: Poly[]
  rivers: Poly[]
  zones: Place[]
}

export interface Built {
  floors: number
  residents: number
  jobs: number
  retail: number
  freight: number
  seats: number
  clinic: number
  leisure: number
  output: number
  throughput: number
  sea: number
  pcu: number
}

export interface Link {
  from: string
  to: string
  kind: 'commute' | 'shop' | 'school' | 'clinic' | 'leisure' | 'ship' | 'deliver' | 'sea'
  amount: number
  minutes: number
}

export interface BuildingReport {
  id: string
  open: boolean
  floors: number
  residents: number
  effectiveResidents: number
  jobs: number
  retail: number
  freight: number
  seats: number
  clinic: number
  leisure: number
  output: number
  throughput: number
  sea: number
  alerts: string[]
  zoneId: string | null
  zoneName: string
  outbound: Link[]
  inbound: Link[]
}

export interface ZoneReport {
  id: string
  name: string
  catalogId: string
  area: number
  residents: number
  jobs: number
  output: number
  throughput: number
  expressMin: number | null
  alerts: number
}

export interface Kpis {
  population: number
  jobDemand: number
  jobMatched: number
  jobFill: number
  shopFill: number
  schoolFill: number
  clinicFill: number
  leisureFill: number
  output: number
  shipped: number
  shipFill: number
  freightNeed: number
  delivered: number
  deliverFill: number
  sea: number
  longCommute: number
  alerts: number
}

export interface SimResult {
  buildings: Record<string, BuildingReport>
  zones: Record<string, ZoneReport>
  links: Link[]
  kpis: Kpis
}
