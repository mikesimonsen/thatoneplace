export const CATEGORIES = ['restaurant', 'cafe', 'bar_club', 'hotel', 'museum', 'outdoors', 'attraction', 'shop', 'other'] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  restaurant: 'Restaurant', cafe: 'Café', bar_club: 'Bar / Club', hotel: 'Hotel',
  museum: 'Museum', outdoors: 'Outdoors', attraction: 'Sight / Landmark', shop: 'Shop', other: 'Other',
}

export interface Place {
  id: string
  name: string
  lat: number
  lng: number
  address?: string
  neighborhood?: string
  city?: string
  country?: string
  category: Category
  tags?: string[] // cuisine / diet / free-form, lowercase
  externalIds: { osm?: string; fsq?: string }
  createdAt: string
}

export interface Visit {
  id: string
  placeId: string
  visitedAt: string // ISO 8601 with offset
  note?: string
  companions: string[]
  photoIds: string[]
  rating?: number
  source: 'app' | 'swarm-import' | 'csv-import'
  importBatch?: string // set on imported visits so a whole import can be undone
  createdAt: string
}

export interface Photo {
  id: string
  visitId: string
  blob: Blob
  thumb?: Blob // small preview for lists; falls back to blob when absent
  width: number
  height: number
  takenAt?: string
}

/** A candidate place from search, before it is saved. */
export interface PlaceCandidate {
  name: string
  lat: number
  lng: number
  address?: string
  city?: string
  country?: string
  category: Category
  tags?: string[]
  osmId?: string
  fsqId?: string
  osmKey?: string // OSM feature key (amenity, tourism, place, …), when known
  distanceM?: number
  /** Set when this candidate is a place already saved in the app. */
  saved?: { placeId: string; visits: number; last: string }
}
