import { unzipSync, strFromU8 } from 'fflate'
import { db, newId } from './db'
import { haversineM } from './osm'
import type { Category, Photo, Place, Visit } from './types'

/** Only these entries are ever decompressed: the export also holds profile, friend and device data. */
const WANTED = /(^|\/)((checkins|photos)\d*\.json|pix\/[^/]+\.jpe?g)$/i

interface RawCheckin {
  id: string; createdAt: string; timeZoneOffset?: number; shout?: string
  lat?: number; lng?: number; hacc?: number; venue?: { id: string; name: string }
}
interface RawPhoto { id: string; suffix?: string; fullUrl?: string; relatedItemUrl?: string; createdAt?: string }

export interface SwarmPhoto { id: string; bytes: Uint8Array; takenAt?: string }
export interface SwarmVisit { id: string; fsqId: string; visitedAt: string; note?: string; photos: SwarmPhoto[] }
export interface SwarmVenue { fsqId: string; name: string; lat: number; lng: number; category: Category }
export interface SwarmData { venues: Map<string, SwarmVenue>; visits: SwarmVisit[]; noVenue: number; loosePhotos: number }

export class SwarmError extends Error {}

const pad = (n: number) => String(n).padStart(2, '0')

/** Export times are UTC ("2009-07-18 02:56:56.000000") plus the venue's offset in minutes. */
export function swarmTime(createdAt: string, offsetMin = 0): string {
  const utc = Date.parse(createdAt.slice(0, 19).replace(' ', 'T') + 'Z')
  const local = new Date(utc + offsetMin * 60000).toISOString().slice(0, 19)
  const a = Math.abs(offsetMin)
  return `${local}${offsetMin < 0 ? '-' : '+'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
}

// The export has no venue categories, so guess only from unambiguous whole words in the name.
const NAME_WORDS: [RegExp, Category][] = [
  [/\b(hotel|motel|hostel|resort|inn)\b/i, 'hotel'],
  [/\b(museum|gallery)\b/i, 'museum'],
  [/\b(caf[eé]|coffee|bakery|creamery)\b/i, 'cafe'],
  [/\b(bar|pub|tavern|brewery|brewing|saloon|winery|lounge)\b/i, 'bar_club'],
  [/\b(restaurant|pizza|pizzeria|grill|kitchen|bistro|diner|taqueria|sushi|trattoria|ramen|bbq|steakhouse)\b/i, 'restaurant'],
  [/\b(park|beach|trail|trailhead)$/i, 'outdoors'],
]
export const guessCategory = (name: string): Category => NAME_WORDS.find(([re]) => re.test(name))?.[1] ?? 'other'

/** The check-in position closest to all the others: ignores one-off check-ins made from far away. */
function medoid(points: { lat: number; lng: number; hacc: number }[]) {
  const total = (p: { lat: number; lng: number }) => points.reduce((s, q) => s + haversineM(p.lat, p.lng, q.lat, q.lng), 0)
  return points.map((p) => ({ p, d: total(p) })).sort((a, b) => a.d - b.d || a.p.hacc - b.p.hacc)[0].p
}

export function parseSwarm(zip: Uint8Array): SwarmData {
  let files: Record<string, Uint8Array>
  try { files = unzipSync(zip, { filter: (f) => WANTED.test(f.name) }) } catch { throw new SwarmError('That file is not a valid zip.') }
  const read = <T>(kind: string): T[] => Object.keys(files).filter((n) => new RegExp(`(^|/)${kind}\\d*\\.json$`).test(n)).sort().flatMap((n) => {
    try { return (JSON.parse(strFromU8(files[n])).items ?? []) as T[] } catch { throw new SwarmError(`${n} is not valid JSON.`) }
  })
  const checkins = read<RawCheckin>('checkins')
  if (!checkins.length) throw new SwarmError('No check-ins found. Choose the zip from Foursquare’s “Download my data”.')

  const pix = new Map(Object.keys(files).filter((n) => /\.jpe?g$/i.test(n)).map((n) => [n.split('/').pop()!, files[n]]))
  const photos = new Map<string, SwarmPhoto[]>()
  const ids = new Set(checkins.filter((c) => c.venue).map((c) => c.id))
  let loosePhotos = 0
  for (const p of read<RawPhoto>('photos')) {
    const checkinId = p.relatedItemUrl?.replace(/\/+$/, '').split('/').pop() ?? ''
    const bytes = pix.get((p.suffix ?? p.fullUrl ?? '').split('/').pop()!)
    if (!bytes || !ids.has(checkinId)) { loosePhotos++; continue }
    photos.set(checkinId, [...(photos.get(checkinId) ?? []), { id: `swarm-${p.id}`, bytes, takenAt: p.createdAt ? swarmTime(p.createdAt) : undefined }])
  }

  const points = new Map<string, { lat: number; lng: number; hacc: number }[]>()
  const names = new Map<string, { at: string; name: string }>()
  const visits: SwarmVisit[] = []
  let noVenue = 0
  for (const c of checkins) {
    if (!c.venue?.name) { noVenue++; continue }
    const fsqId = c.venue.id
    if (c.lat != null && c.lng != null) points.set(fsqId, [...(points.get(fsqId) ?? []), { lat: c.lat, lng: c.lng, hacc: c.hacc ?? 1e6 }])
    // venues get renamed: the most recent check-in has the current name
    if (!names.has(fsqId) || c.createdAt > names.get(fsqId)!.at) names.set(fsqId, { at: c.createdAt, name: c.venue.name })
    visits.push({ id: `swarm-${c.id}`, fsqId, visitedAt: swarmTime(c.createdAt, c.timeZoneOffset), note: c.shout?.trim() || undefined, photos: photos.get(c.id) ?? [] })
  }
  const venues = new Map<string, SwarmVenue>()
  for (const [fsqId, { name }] of names) {
    const p = points.has(fsqId) ? medoid(points.get(fsqId)!) : { lat: 0, lng: 0 }
    venues.set(fsqId, { fsqId, name, lat: p.lat, lng: p.lng, category: guessCategory(name) })
  }
  return { venues, visits, noVenue, loosePhotos }
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '')

/** A place already in the app that is this venue: same Foursquare id, or same name close by (or with no pin yet). */
function findPlace(places: Place[], v: SwarmVenue): Place | undefined {
  return places.find((p) => p.externalIds.fsq === v.fsqId)
    ?? places.find((p) => !p.externalIds.fsq && norm(p.name) === norm(v.name) && ((p.lat === 0 && p.lng === 0) || haversineM(p.lat, p.lng, v.lat, v.lng) <= 250))
}

/** What an import would add, without writing anything. */
export async function planSwarm(data: SwarmData) {
  const [places, visits] = await Promise.all([db.places.toArray(), db.visits.toArray()])
  const have = new Set(visits.map((v) => v.id))
  // a same-day visit at the same place that you entered another way (app or CSV) counts as the same check-in
  const otherDays = new Set(visits.filter((v) => v.source !== 'swarm-import').map((v) => `${v.placeId}|${v.visitedAt.slice(0, 10)}`))
  const placeFor = new Map<string, Place | undefined>([...data.venues.values()].map((v) => [v.fsqId, findPlace(places, v)]))
  const fresh: SwarmVisit[] = []
  let already = 0, overlap = 0
  for (const v of data.visits) {
    const p = placeFor.get(v.fsqId)
    if (have.has(v.id)) already++
    else if (p && otherDays.has(`${p.id}|${v.visitedAt.slice(0, 10)}`)) overlap++
    else fresh.push(v)
  }
  const newPlaces = new Set(fresh.filter((v) => !placeFor.get(v.fsqId)).map((v) => v.fsqId)).size
  return { fresh, placeFor, already, overlap, newPlaces, photos: fresh.reduce((n, v) => n + v.photos.length, 0) }
}

export type Shrink = (b: Blob) => Promise<{ blob: Blob; thumb?: Blob; width: number; height: number }>

export async function importSwarm(data: SwarmData, batchId: string, shrink: Shrink) {
  // image work happens first: an IndexedDB transaction closes if it waits on anything else
  const ready = new Map<string, Omit<Photo, 'visitId'>>()
  let badPhotos = 0
  for (const ph of (await planSwarm(data)).fresh.flatMap((v) => v.photos)) {
    try { ready.set(ph.id, { id: ph.id, ...(await shrink(new Blob([ph.bytes as BlobPart], { type: 'image/jpeg' }))), takenAt: ph.takenAt }) } catch { badPhotos++ }
  }
  const now = new Date().toISOString()
  return db.transaction('rw', db.places, db.visits, db.photos, async () => {
    const plan = await planSwarm(data)
    const result = { visits: 0, newPlaces: 0, photos: 0, badPhotos }
    const places: Place[] = [], visits: Visit[] = [], photos: Photo[] = []
    const ids = new Map<string, string>()
    for (const v of plan.fresh) {
      const venue = data.venues.get(v.fsqId)!
      let placeId = plan.placeFor.get(v.fsqId)?.id ?? ids.get(v.fsqId)
      if (!placeId) {
        placeId = newId(); ids.set(v.fsqId, placeId)
        places.push({ id: placeId, name: venue.name, lat: venue.lat, lng: venue.lng, category: venue.category, tags: [], externalIds: { fsq: venue.fsqId }, createdAt: now })
      }
      const mine = v.photos.flatMap((p) => (ready.has(p.id) ? [{ ...ready.get(p.id)!, visitId: v.id }] : []))
      photos.push(...mine)
      visits.push({ id: v.id, placeId, visitedAt: v.visitedAt, note: v.note, companions: [], photoIds: mine.map((p) => p.id), source: 'swarm-import', importBatch: batchId, createdAt: now })
    }
    // give pins to places that were saved without one (e.g. from a CSV)
    for (const [fsqId, p] of plan.placeFor) {
      const venue = data.venues.get(fsqId)!
      if (p && p.lat === 0 && p.lng === 0) await db.places.update(p.id, { lat: venue.lat, lng: venue.lng })
    }
    await db.places.bulkAdd(places)
    await db.visits.bulkAdd(visits)
    await db.photos.bulkPut(photos)
    result.visits = visits.length; result.newPlaces = places.length; result.photos = photos.length
    return result
  })
}
