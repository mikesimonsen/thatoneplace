import { db, newId } from './db'
import { normTags } from './tags'
import type { Category, Place, PlaceCandidate, Visit } from './types'

export interface ImportEntry {
  name: string
  visitedAt: string
  note?: string
  companions: string[]
  category?: Category
  tags?: string[]
  /** Geocoded match, or null to import without a map location. */
  place: PlaceCandidate | null
  city?: string
  neighborhood?: string
  country?: string
}

const sameSpot = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.abs(a.lat - b.lat) < 0.001 && Math.abs(a.lng - b.lng) < 0.001

/** Import many visits at once, tagged with a batch id. Reuses existing places; skips exact duplicate visits. */
export async function importEntries(entries: ImportEntry[], batchId: string, source: Visit['source'] = 'csv-import') {
  const now = new Date().toISOString()
  const result = { visits: 0, newPlaces: 0, duplicates: 0 }
  await db.transaction('rw', db.places, db.visits, async () => {
    const places = await db.places.toArray()
    const visits = await db.visits.toArray()
    const seen = new Set(visits.map((v) => `${v.placeId}|${v.visitedAt.slice(0, 10)}`))
    for (const e of entries) {
      const c = e.place
      const lat = c?.lat ?? 0, lng = c?.lng ?? 0
      const name = c ? e.name : e.name // keep the name the user wrote; geocoder only supplies location
      let place = places.find((p) =>
        (c?.osmId && p.externalIds.osm === c.osmId) || (c?.fsqId && p.externalIds.fsq === c.fsqId) ||
        (p.name.toLowerCase() === name.toLowerCase() && sameSpot(p, { lat, lng })))
      if (!place) {
        const np: Place = {
          id: newId(), name, lat, lng, address: c?.address, city: e.city || c?.city, neighborhood: e.neighborhood || undefined, country: e.country || c?.country,
          category: e.category ?? c?.category ?? 'other', tags: normTags([...(c?.tags ?? []), ...(e.tags ?? [])]), externalIds: { osm: c?.osmId, fsq: c?.fsqId }, createdAt: now,
        }
        await db.places.add(np); places.push(np); place = np; result.newPlaces++
      }
      const extra = normTags([...(place.tags ?? []), ...(e.tags ?? [])])
      if (extra.length !== (place.tags ?? []).length) { await db.places.update(place.id, { tags: extra }); place.tags = extra }
      const key = `${place.id}|${e.visitedAt.slice(0, 10)}`
      if (seen.has(key)) { result.duplicates++; continue }
      seen.add(key)
      await db.visits.add({
        id: newId(), placeId: place.id, visitedAt: e.visitedAt, note: e.note || undefined, companions: e.companions,
        photoIds: [], source, importBatch: batchId, createdAt: now,
      })
      result.visits++
    }
  })
  return result
}

export interface BatchInfo { id: string; count: number; first: string; last: string }

export async function listBatches(): Promise<BatchInfo[]> {
  const map = new Map<string, BatchInfo>()
  await db.visits.each((v) => {
    if (!v.importBatch) return
    const b = map.get(v.importBatch)
    if (!b) map.set(v.importBatch, { id: v.importBatch, count: 1, first: v.visitedAt, last: v.visitedAt })
    else { b.count++; if (v.visitedAt < b.first) b.first = v.visitedAt; if (v.visitedAt > b.last) b.last = v.visitedAt }
  })
  return [...map.values()].sort((a, b) => b.id.replace(/^\D+/, '').localeCompare(a.id.replace(/^\D+/, '')))
}

/** Delete every visit in a batch (and their photos), plus any place left with no visits. */
export async function deleteBatch(batchId: string): Promise<number> {
  return db.transaction('rw', db.places, db.visits, db.photos, async () => {
    const vs = await db.visits.filter((v) => v.importBatch === batchId).toArray()
    const placeIds = new Set(vs.map((v) => v.placeId))
    for (const v of vs) await db.photos.where('visitId').equals(v.id).delete()
    await db.visits.bulkDelete(vs.map((v) => v.id))
    for (const pid of placeIds) if ((await db.visits.where('placeId').equals(pid).count()) === 0) await db.places.delete(pid)
    return vs.length
  })
}
