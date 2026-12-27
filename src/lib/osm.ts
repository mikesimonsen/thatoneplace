import type { Category, PlaceCandidate } from './types'
import { tagsFromOsm } from './tags'
import { norm } from './search'

type Tags = Record<string, string | undefined>

export function categoryFromTags(t: Tags): Category {
  const amenity = t.amenity, tourism = t.tourism, shop = t.shop
  if (amenity === 'restaurant' || amenity === 'fast_food' || amenity === 'food_court') return 'restaurant'
  if (amenity === 'cafe' || amenity === 'ice_cream' || shop === 'bakery') return 'cafe'
  if (amenity === 'bar' || amenity === 'pub' || amenity === 'nightclub' || amenity === 'biergarten') return 'bar_club'
  if (tourism === 'hotel' || tourism === 'hostel' || tourism === 'motel' || tourism === 'guest_house' || tourism === 'apartment') return 'hotel'
  if (tourism === 'museum' || tourism === 'gallery') return 'museum'
  if (t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'nature_reserve' || t.leisure === 'beach_resort'
    || t.natural === 'beach' || t.natural === 'peak' || t.highway === 'trailhead' || tourism === 'viewpoint') return 'outdoors'
  if (tourism === 'attraction' || t.historic) return 'attraction'
  if (shop) return 'shop'
  return 'other'
}

export function formatAddress(t: Tags): string | undefined {
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ')
  return street || undefined
}

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000, rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

interface OverpassEl { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Tags }

/** Convert Overpass elements to candidates, nearest first. Unnamed elements are dropped. */
export function parseOverpass(els: OverpassEl[], lat: number, lng: number): PlaceCandidate[] {
  const out: PlaceCandidate[] = []
  for (const e of els) {
    const name = e.tags?.name
    const elat = e.lat ?? e.center?.lat, elng = e.lon ?? e.center?.lon
    if (!name || elat == null || elng == null) continue
    out.push({
      name, lat: elat, lng: elng,
      address: formatAddress(e.tags!),
      city: e.tags!['addr:city'],
      category: categoryFromTags(e.tags!),
      tags: tagsFromOsm(e.tags!),
      osmId: `${e.type}/${e.id}`,
      distanceM: Math.round(haversineM(lat, lng, elat, elng)),
    })
  }
  return out.sort((a, b) => a.distanceM! - b.distanceM!)
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] }
  properties: { name?: string; osm_type?: string; osm_id?: number; osm_key?: string; osm_value?: string
    street?: string; housenumber?: string; city?: string; country?: string }
}

const POI_KEYS = new Set(['amenity', 'tourism', 'shop', 'leisure', 'historic', 'natural', 'craft', 'office', 'sport'])

export function parsePhoton(features: PhotonFeature[], poiOnly = false): PlaceCandidate[] {
  const out: PlaceCandidate[] = []
  for (const f of features) {
    const p = f.properties
    if (!p.name) continue
    if (poiOnly && !(p.osm_key && POI_KEYS.has(p.osm_key))) continue
    const tags: Tags = {}
    if (p.osm_key) tags[p.osm_key] = p.osm_value
    out.push({
      name: p.name, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
      address: [p.housenumber, p.street].filter(Boolean).join(' ') || undefined,
      city: p.city, country: p.country,
      category: categoryFromTags(tags),
      osmKey: p.osm_key,
      osmId: p.osm_type && p.osm_id ? `${p.osm_type === 'N' ? 'node' : p.osm_type === 'W' ? 'way' : 'relation'}/${p.osm_id}` : undefined,
    })
  }
  return out
}

const OVERPASS = 'https://overpass-api.de/api/interpreter'

export async function searchNearby(lat: number, lng: number, radiusM = 150): Promise<PlaceCandidate[]> {
  const q = `[out:json][timeout:15];(
    nwr(around:${radiusM},${lat},${lng})["name"]["amenity"~"^(restaurant|fast_food|cafe|bar|pub|nightclub|ice_cream|biergarten|food_court)$"];
    nwr(around:${radiusM},${lat},${lng})["name"]["tourism"~"^(hotel|hostel|motel|guest_house|apartment|museum|gallery|attraction|viewpoint)$"];
    nwr(around:${radiusM},${lat},${lng})["name"]["shop"];
    nwr(around:${radiusM},${lat},${lng})["name"]["leisure"~"^(park|garden|nature_reserve|beach_resort)$"];
    nwr(around:${radiusM},${lat},${lng})["name"]["natural"~"^(beach|peak)$"];
    nwr(around:${radiusM},${lat},${lng})["name"]["highway"="trailhead"];
  );out center 60;`
  const res = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q) })
  if (!res.ok) throw new Error(`Place search failed (${res.status})`)
  return parseOverpass((await res.json()).elements ?? [], lat, lng)
}

export async function searchByName(query: string, near?: { lat: number; lng: number }): Promise<PlaceCandidate[]> {
  const bias = near ? `&lat=${near.lat}&lon=${near.lng}` : ''
  let res: Response
  try { res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=10${bias}`) }
  catch (e) { throw new Error(`Photon unreachable: ${(e as Error).message}`) }
  if (!res.ok) throw new Error(`Photon returned ${res.status}`)
  const list = parsePhoton((await res.json()).features ?? [])
  if (near) for (const c of list) c.distanceM = Math.round(haversineM(near.lat, near.lng, c.lat, c.lng))
  return list
}

/** Regex (Overpass flavour, used with ,i) for a partial, accent-tolerant name match. */
export function nameRegex(query: string): string {
  const classes: Record<string, string> = {
    a: 'aàáâãäå', e: 'eèéêë', i: 'iìíîï', o: 'oòóôõö', u: 'uùúûü', c: 'cç', n: 'nñ', s: 'sß',
  }
  // An optional apostrophe is allowed between letters so "joes" finds "Joe's".
  return norm(query).split('').map((ch) => {
    if (ch === ' ') return "[ '’&.-]+"
    const cls = classes[ch]
    return cls ? `[${cls}]` : /[a-z0-9]/.test(ch) ? ch : ''
  }).join("['’]?")
}

const NAMED_AMENITIES = 'restaurant|fast_food|cafe|bar|pub|nightclub|ice_cream|biergarten|food_court|cinema|theatre|arts_centre|marketplace'

/** Partial-name search within radiusM of a point, via Overpass (substring, case/accent-insensitive). */
export async function searchNamedNear(query: string, center: { lat: number; lng: number }, radiusM = 20000): Promise<PlaceCandidate[]> {
  const re = nameRegex(query)
  if (re.length < 2) return []
  const a = `(around:${radiusM},${center.lat},${center.lng})["name"~"${re}",i]`
  const q = `[out:json][timeout:20];(
    nwr${a}["amenity"~"^(${NAMED_AMENITIES})$"];
    nwr${a}["tourism"];
    nwr${a}["shop"];
    nwr${a}["leisure"];
    nwr${a}["historic"];
  );out center 60;`
  const res = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw new Error(`Place search failed (${res.status})`)
  return parseOverpass((await res.json()).elements ?? [], center.lat, center.lng)
}

/** Photon search restricted to a box around a point (or global when no center). Points of interest only. */
export async function searchPhoton(query: string, center?: { lat: number; lng: number }, boxM?: number): Promise<PlaceCandidate[]> {
  let url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=15`
  if (center) {
    url += `&lat=${center.lat}&lon=${center.lng}`
    if (boxM) {
      const dLat = boxM / 111320, dLng = boxM / (111320 * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180)))
      url += `&bbox=${center.lng - dLng},${center.lat - dLat},${center.lng + dLng},${center.lat + dLat}`
    }
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  const list = parsePhoton((await res.json()).features ?? [], true)
  if (center) for (const c of list) c.distanceM = Math.round(haversineM(center.lat, center.lng, c.lat, c.lng))
  return list
}

export interface AddressHit { label: string; name?: string; lat: number; lng: number; address?: string; city?: string; country?: string }

interface PhotonProps { name?: string; street?: string; housenumber?: string; district?: string; city?: string; state?: string; country?: string; osm_key?: string }

export function photonLabel(p: PhotonProps): string {
  const street = p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : undefined
  const parts = [p.name, street, p.city ?? p.district ?? p.state, p.country]
  const out: string[] = []
  for (const x of parts) if (x && !out.includes(x)) out.push(x)
  return out.join(', ')
}

/** General place/address search (streets, addresses, businesses, neighborhoods), biased toward a point. */
export async function searchAddress(query: string, near?: { lat: number; lng: number }): Promise<AddressHit[]> {
  const bias = near ? `&lat=${near.lat}&lon=${near.lng}` : ''
  const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6${bias}`)
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  const feats: { geometry: { coordinates: [number, number] }; properties: PhotonProps }[] = (await res.json()).features ?? []
  return feats.map((f) => ({
    label: photonLabel(f.properties), name: f.properties.osm_key && POI_KEYS.has(f.properties.osm_key) ? f.properties.name : undefined,
    lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
    address: f.properties.street ? [f.properties.housenumber, f.properties.street].filter(Boolean).join(' ') : undefined,
    city: f.properties.city ?? f.properties.district, country: f.properties.country,
  }))
}

interface NominatimResult {
  lat: string; lon: string; name?: string; display_name?: string; class?: string; type?: string; osm_type?: string; osm_id?: number
  address?: Record<string, string>
}

export function parseNominatim(results: NominatimResult[]): PlaceCandidate[] {
  const out: PlaceCandidate[] = []
  for (const r of results) {
    const name = r.name || r.display_name?.split(',')[0]?.trim()
    if (!name) continue
    const a = r.address ?? {}
    const tags: Tags = {}
    if (r.class && r.type) tags[r.class] = r.type
    out.push({
      name, lat: Number(r.lat), lng: Number(r.lon),
      address: a.road ? [a.house_number, a.road].filter(Boolean).join(' ') : undefined,
      city: a.city ?? a.town ?? a.village ?? a.suburb, country: a.country,
      category: categoryFromTags(tags), osmKey: r.class,
      osmId: r.osm_type && r.osm_id ? `${r.osm_type}/${r.osm_id}` : undefined,
    })
  }
  return out
}

/** Second geocoder (OSM's own Nominatim), used when Photon is unreachable. Keep to ~1 request per second. */
export async function searchNominatim(query: string): Promise<PlaceCandidate[]> {
  let res: Response
  try { res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=jsonv2&addressdetails=1&limit=10`) }
  catch (e) { throw new Error(`Nominatim unreachable: ${(e as Error).message}`) }
  if (!res.ok) throw new Error(`Nominatim returned ${res.status}`)
  return parseNominatim(await res.json())
}

export interface CheckResult { service: string; ok: boolean; detail: string }

/** Quick connectivity check of the services the importer relies on. */
export async function checkSearchServices(): Promise<CheckResult[]> {
  const one = async (service: string, fn: () => Promise<PlaceCandidate[]>): Promise<CheckResult> => {
    try { const r = await fn(); return { service, ok: true, detail: `${r.length} results` } } catch (e) { return { service, ok: false, detail: (e as Error).message } }
  }
  return [
    await one('Photon (komoot.io)', () => searchByName('Zuni Cafe San Francisco')),
    await one('Nominatim (openstreetmap.org)', () => searchNominatim('Zuni Cafe San Francisco')),
  ]
}
