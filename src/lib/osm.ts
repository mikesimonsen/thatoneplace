import type { Category, PlaceCandidate } from './types'
import { tagsFromOsm } from './tags'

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

export function parsePhoton(features: PhotonFeature[]): PlaceCandidate[] {
  const out: PlaceCandidate[] = []
  for (const f of features) {
    const p = f.properties
    if (!p.name) continue
    const tags: Tags = {}
    if (p.osm_key) tags[p.osm_key] = p.osm_value
    out.push({
      name: p.name, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
      address: [p.housenumber, p.street].filter(Boolean).join(' ') || undefined,
      city: p.city, country: p.country,
      category: categoryFromTags(tags),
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
  const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=10${bias}`)
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  const list = parsePhoton((await res.json()).features ?? [])
  if (near) for (const c of list) c.distanceM = Math.round(haversineM(near.lat, near.lng, c.lat, c.lng))
  return list
}
