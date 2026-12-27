import { classifyPlaceType } from './placetype'
import { haversineM } from './osm'
import type { PlaceCandidate } from './types'

const KEY = 'thatoneplace.fsqKey'

/** The Foursquare key is stored only in this browser's localStorage. It is never exported, logged or sent anywhere except to Foursquare. */
export const getFsqKey = (): string | null => localStorage.getItem(KEY)
export const setFsqKey = (k: string) => localStorage.setItem(KEY, k.trim())
export const clearFsqKey = () => localStorage.removeItem(KEY)
export const hasFsqKey = () => !!getFsqKey()

export class FsqError extends Error {
  constructor(message: string, readonly status?: number) { super(message) }
  /** Bad/expired/unauthorized key, or out of quota: retrying will not help. */
  get fatal() { return this.status === 401 || this.status === 402 || this.status === 403 }
}

interface FsqCategory { name?: string; short_name?: string; label?: string }
interface FsqPlace {
  fsq_place_id?: string; fsq_id?: string; name?: string; latitude?: number; longitude?: number; distance?: number
  geocodes?: { main?: { latitude: number; longitude: number } }
  location?: { address?: string; locality?: string; region?: string; country?: string; formatted_address?: string; neighborhood?: string[] }
  categories?: FsqCategory[]
}

/** Accepts both the current Places API shape (latitude/longitude on the place) and the older one (geocodes.main). */
export function parseFsq(results: FsqPlace[]): PlaceCandidate[] {
  const out: PlaceCandidate[] = []
  for (const r of results) {
    const lat = r.latitude ?? r.geocodes?.main?.latitude, lng = r.longitude ?? r.geocodes?.main?.longitude
    if (!r.name || lat == null || lng == null) continue
    const cat = r.categories?.[0]
    const { category, tags } = classifyPlaceType(cat?.short_name ?? cat?.name ?? (cat?.label?.split('>').pop() ?? ''))
    out.push({
      name: r.name, lat, lng, category, tags, address: r.location?.address, city: r.location?.locality, country: r.location?.country,
      fsqId: r.fsq_place_id ?? r.fsq_id, distanceM: r.distance,
    })
  }
  return out
}

export interface FsqQuery {
  query?: string
  near?: string // "San Francisco, United States"
  ll?: { lat: number; lng: number }
  radiusM?: number
  limit?: number
}

export async function searchFoursquare(q: FsqQuery): Promise<PlaceCandidate[]> {
  const key = getFsqKey()
  if (!key) throw new FsqError('No Foursquare key set')
  const p = new URLSearchParams()
  if (q.query) p.set('query', q.query)
  if (q.ll) { p.set('ll', `${q.ll.lat},${q.ll.lng}`); if (q.radiusM) p.set('radius', String(Math.min(100000, Math.round(q.radiusM)))) }
  else if (q.near) p.set('near', q.near)
  p.set('limit', String(q.limit ?? 10))
  let res: Response
  try {
    res = await fetch(`https://places-api.foursquare.com/places/search?${p}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${key}`, 'X-Places-Api-Version': '2025-06-17' },
    })
  } catch (e) { throw new FsqError(`Foursquare unreachable: ${(e as Error).message}`) }
  if (!res.ok) {
    const hint = res.status === 401 ? ' (key not accepted)' : res.status === 429 ? ' (rate limited)' : res.status === 402 ? ' (out of free credits?)' : ''
    throw new FsqError(`Foursquare returned ${res.status}${hint}`, res.status)
  }
  const list = parseFsq((await res.json()).results ?? [])
  if (q.ll) for (const c of list) c.distanceM ??= Math.round(haversineM(q.ll.lat, q.ll.lng, c.lat, c.lng))
  return list
}

/** One tiny request to confirm the saved key works. */
export async function testFsqKey(): Promise<{ ok: boolean; detail: string }> {
  try {
    const r = await searchFoursquare({ query: 'coffee', near: 'San Francisco', limit: 1 })
    return { ok: true, detail: r.length ? `working (found ${r[0].name})` : 'working' }
  } catch (e) { return { ok: false, detail: (e as Error).message } }
}
