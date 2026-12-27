import { db, newId } from './db'
import type { Category, Photo, Place, PlaceCandidate, Visit } from './types'
import { normTags } from './tags'

export interface NewVisitInput {
  place: PlaceCandidate
  visitedAt: string
  note?: string
  companions: string[]
  tags?: string[]
  photos: { blob: Blob; thumb?: Blob; width: number; height: number }[]
}

/** Find an already-saved place matching a candidate (same OSM id, or same name within ~100 m). */
export async function findExistingPlace(c: PlaceCandidate): Promise<Place | undefined> {
  const all = await db.places.toArray()
  if (c.osmId) {
    const byOsm = all.find((p) => p.externalIds.osm === c.osmId)
    if (byOsm) return byOsm
  }
  if (c.fsqId) {
    const byFsq = all.find((p) => p.externalIds.fsq === c.fsqId)
    if (byFsq) return byFsq
  }
  const near = (p: Place) => Math.abs(p.lat - c.lat) < 0.001 && Math.abs(p.lng - c.lng) < 0.001
  return all.find((p) => p.name.toLowerCase() === c.name.toLowerCase() && near(p))
}

export async function addVisit(input: NewVisitInput): Promise<Visit> {
  const now = new Date().toISOString()
  return db.transaction('rw', db.places, db.visits, db.photos, async () => {
    let place = await findExistingPlace(input.place)
    const tags = normTags(input.tags ?? input.place.tags)
    if (place) {
      const merged = normTags([...(place.tags ?? []), ...tags])
      if (merged.length !== (place.tags ?? []).length) { await db.places.update(place.id, { tags: merged }); place = { ...place, tags: merged } }
    } else {
      place = {
        id: newId(), name: input.place.name, lat: input.place.lat, lng: input.place.lng,
        address: input.place.address, city: input.place.city, country: input.place.country,
        category: input.place.category, tags, externalIds: { osm: input.place.osmId, fsq: input.place.fsqId }, createdAt: now,
      }
      await db.places.add(place)
    }
    const visitId = newId()
    const photoIds: string[] = []
    for (const p of input.photos) {
      const photo: Photo = { id: newId(), visitId, blob: p.blob, thumb: p.thumb, width: p.width, height: p.height }
      await db.photos.add(photo)
      photoIds.push(photo.id)
    }
    const visit: Visit = {
      id: visitId, placeId: place.id, visitedAt: input.visitedAt, note: input.note || undefined,
      companions: input.companions, photoIds, source: 'app', createdAt: now,
    }
    await db.visits.add(visit)
    return visit
  })
}

export async function updateVisit(
  id: string,
  patch: { visitedAt: string; note?: string; companions: string[]; category: Category; tags: string[]; removePhotoIds: string[]; addPhotos: { blob: Blob; thumb?: Blob; width: number; height: number }[] },
) {
  await db.transaction('rw', db.places, db.visits, db.photos, async () => {
    const v = await db.visits.get(id)
    if (!v) return
    for (const pid of patch.removePhotoIds) await db.photos.delete(pid)
    const keep = v.photoIds.filter((p) => !patch.removePhotoIds.includes(p))
    for (const p of patch.addPhotos) {
      const photo: Photo = { id: newId(), visitId: id, blob: p.blob, thumb: p.thumb, width: p.width, height: p.height }
      await db.photos.add(photo)
      keep.push(photo.id)
    }
    await db.visits.update(id, { visitedAt: patch.visitedAt, note: patch.note || undefined, companions: patch.companions, photoIds: keep })
    await db.places.update(v.placeId, { category: patch.category, tags: normTags(patch.tags) })
  })
}

/** Delete a visit and its photos; remove the place too if it has no other visits. */
export async function deleteVisit(id: string) {
  await db.transaction('rw', db.places, db.visits, db.photos, async () => {
    const v = await db.visits.get(id)
    if (!v) return
    await db.photos.where('visitId').equals(id).delete()
    await db.visits.delete(id)
    if ((await db.visits.where('placeId').equals(v.placeId).count()) === 0) await db.places.delete(v.placeId)
  })
}

/** Local datetime-local input value ("2025-03-04T19:30") → ISO with the device's UTC offset. */
export function localInputToIso(local: string): string {
  const d = new Date(local)
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0')
  return `${local.length === 16 ? local + ':00' : local}${sign}${pad(off / 60)}:${pad(off % 60)}`
}

/** ISO string → value for <input type="datetime-local"> in wall-clock time of the stored offset. */
export function isoToLocalInput(iso: string): string {
  return iso.slice(0, 16)
}

export function nowLocalInput(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function parseCompanions(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean)
}
