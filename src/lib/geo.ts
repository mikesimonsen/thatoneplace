import { db } from './db'

export interface Area { city?: string; neighborhood?: string; country?: string; address?: string }

interface ReverseFeature { properties: { street?: string; housenumber?: string; city?: string; locality?: string; county?: string; district?: string; suburb?: string; country?: string } }

export function parseReverse(features: ReverseFeature[]): Area {
  const p = features[0]?.properties
  if (!p) return {}
  const city = p.city ?? p.locality ?? p.county
  const address = p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : undefined
  return { address, city, neighborhood: p.district ?? p.suburb ?? (p.city && p.locality && p.locality !== p.city ? p.locality : undefined), country: p.country }
}

export async function reverseGeocode(lat: number, lng: number): Promise<Area> {
  const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=1`)
  if (!res.ok) throw new Error(`reverse geocode ${res.status}`)
  return parseReverse((await res.json()).features ?? [])
}

const TRIED_KEY = 'thatoneplace.geoTried'
const tried = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(TRIED_KEY) ?? '[]')) } catch { return new Set() } }

/**
 * Fill in missing city / neighborhood / country for places that have coordinates, a few at a time, politely.
 * Existing values are never overwritten. Places already tried (even if empty) are not retried.
 */
let enriching: Promise<number> | null = null

export function enrichPlaces(max = 25, delayMs = 1100): Promise<number> {
  // one run at a time, so the service never gets more than one request per delay
  return (enriching ??= run(max, delayMs).finally(() => (enriching = null)))
}

async function run(max: number, delayMs: number): Promise<number> {
  if (!navigator.onLine) return 0
  const seen = tried()
  const todo = (await db.places.toArray()).filter((p) => !(p.lat === 0 && p.lng === 0) && (!p.city || !p.country) && !seen.has(p.id)).slice(0, max)
  let done = 0
  for (const p of todo) {
    try {
      const a = await reverseGeocode(p.lat, p.lng)
      await db.places.update(p.id, {
        city: p.city ?? a.city, neighborhood: p.neighborhood ?? a.neighborhood, country: p.country ?? a.country,
      })
      seen.add(p.id); done++
      localStorage.setItem(TRIED_KEY, JSON.stringify([...seen]))
    } catch { break } // offline or rate-limited: stop quietly, try next launch
    await new Promise((r) => setTimeout(r, delayMs))
  }
  return done
}
