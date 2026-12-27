import type { Category, Place, Visit } from './types'

export interface MapFilter {
  categories: Set<Category> // empty = all
  fromYear?: number
  toYear?: number
}

export interface PinProps {
  placeId: string
  name: string
  category: Category
  count: number
  last: string // ISO of most recent matching visit
  dates: string // JSON array of ISO strings, newest first (max 20)
}

export interface PinFeature {
  type: 'Feature'
  geometry: { type: 'Point'; coordinates: [number, number] }
  properties: PinProps
}

export const hasLocation = (p: Place) => !(p.lat === 0 && p.lng === 0)

const yearOf = (iso: string) => Number(iso.slice(0, 4))

/** One pin per place, built from the visits that pass the filter. */
export function buildPins(places: Place[], visits: Visit[], f: MapFilter): PinFeature[] {
  const byPlace = new Map<string, string[]>()
  for (const v of visits) {
    const y = yearOf(v.visitedAt)
    if (f.fromYear != null && y < f.fromYear) continue
    if (f.toYear != null && y > f.toYear) continue
    const list = byPlace.get(v.placeId)
    if (list) list.push(v.visitedAt)
    else byPlace.set(v.placeId, [v.visitedAt])
  }
  const out: PinFeature[] = []
  for (const p of places) {
    if (!hasLocation(p)) continue
    if (f.categories.size && !f.categories.has(p.category)) continue
    const dates = byPlace.get(p.id)
    if (!dates) continue
    dates.sort().reverse()
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: { placeId: p.id, name: p.name, category: p.category, count: dates.length, last: dates[0], dates: JSON.stringify(dates.slice(0, 20)) },
    })
  }
  return out
}

export function yearRange(visits: Visit[]): { min: number; max: number } | null {
  if (!visits.length) return null
  const ys = visits.map((v) => yearOf(v.visitedAt))
  return { min: Math.min(...ys), max: Math.max(...ys) }
}

export const CATEGORY_COLORS: Record<Category, string> = {
  restaurant: '#ef4444', cafe: '#a16207', bar_club: '#8b5cf6', hotel: '#3b82f6',
  museum: '#ec4899', outdoors: '#22c55e', attraction: '#f59e0b', shop: '#14b8a6', other: '#6b7280',
}
