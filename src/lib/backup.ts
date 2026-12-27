import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { db } from './db'
import type { Photo, Place, Visit } from './types'

export const SCHEMA_VERSION = 1

export interface PhotoMeta { id: string; visitId: string; file: string; width: number; height: number; takenAt?: string }
export interface ExportData {
  app: 'thatoneplace'
  schemaVersion: number
  exportedAt: string
  places: Place[]
  visits: Visit[]
  photos: PhotoMeta[]
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(places: Place[], visits: Visit[]): string {
  const byId = new Map(places.map((p) => [p.id, p]))
  const head = ['visited_at', 'name', 'category', 'tags', 'city', 'country', 'address', 'lat', 'lng', 'companions', 'note', 'photos']
  const rows = [...visits].sort((a, b) => b.visitedAt.localeCompare(a.visitedAt)).map((v) => {
    const p = byId.get(v.placeId)
    return [v.visitedAt, p?.name, p?.category, (p?.tags ?? []).join('; '), p?.city, p?.country, p?.address, p?.lat, p?.lng, v.companions.join('; '), v.note, v.photoIds.length]
  })
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n'
}

export function toGeoJson(places: Place[], visits: Visit[]) {
  const byPlace = new Map<string, Visit[]>()
  for (const v of visits) byPlace.set(v.placeId, [...(byPlace.get(v.placeId) ?? []), v])
  return {
    type: 'FeatureCollection',
    features: places.filter((p) => !(p.lat === 0 && p.lng === 0)).map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: { name: p.name, category: p.category, tags: p.tags ?? [], city: p.city, country: p.country,
        visits: (byPlace.get(p.id) ?? []).map((v) => v.visitedAt).sort().reverse() },
    })),
  }
}

export const FORMAT_MD = `# thatoneplace export format (schemaVersion ${SCHEMA_VERSION})

This zip is a complete, portable copy of your place history.

- \`data.json\` — everything: \`places\`, \`visits\`, \`photos\` (metadata). Re-importable into thatoneplace.
- \`photos/<id>.jpg\` — photo files referenced by \`photos[].file\`.
- \`visits.csv\` — one row per visit, for spreadsheets.
- \`visits.geojson\` — one point per place, for GIS / mapping tools.

## data.json
- Place: id, name, lat, lng, address?, neighborhood?, city?, country?, category, tags?[], externalIds{osm?,fsq?}, createdAt
- Visit: id, placeId, visitedAt (ISO 8601 with UTC offset), note?, companions[], photoIds[], rating?, source, importBatch?, createdAt
- Photo: id, visitId, file, width, height, takenAt?
- category is one of: restaurant, cafe, bar_club, hotel, museum, outdoors, attraction, shop, other
`

export async function buildExport(): Promise<{ blob: Blob; counts: { places: number; visits: number; photos: number } }> {
  const [places, visits, photos] = await Promise.all([db.places.toArray(), db.visits.toArray(), db.photos.toArray()])
  const files: Record<string, Uint8Array> = {}
  const metas: PhotoMeta[] = []
  for (const ph of photos) {
    const file = `photos/${ph.id}.jpg`
    files[file] = new Uint8Array(await ph.blob.arrayBuffer())
    metas.push({ id: ph.id, visitId: ph.visitId, file, width: ph.width, height: ph.height, takenAt: ph.takenAt })
  }
  const data: ExportData = { app: 'thatoneplace', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), places, visits, photos: metas }
  files['data.json'] = strToU8(JSON.stringify(data, null, 1))
  files['visits.csv'] = strToU8(toCsv(places, visits))
  files['visits.geojson'] = strToU8(JSON.stringify(toGeoJson(places, visits)))
  files['FORMAT.md'] = strToU8(FORMAT_MD)
  // photos are already compressed JPEGs: store without deflate
  const zipped = zipSync(files, { level: 0 })
  return { blob: new Blob([zipped as BlobPart], { type: 'application/zip' }), counts: { places: places.length, visits: visits.length, photos: photos.length } }
}

export function exportFilename(d = new Date()) {
  return `thatoneplace-${d.toISOString().slice(0, 10)}.zip`
}

export class ImportError extends Error {}

export function parseExport(bytes: Uint8Array): { data: ExportData; photoBytes: Map<string, Uint8Array> } {
  let files: Record<string, Uint8Array>
  try { files = unzipSync(bytes) } catch { throw new ImportError('That file is not a valid zip.') }
  const raw = files['data.json']
  if (!raw) throw new ImportError('No data.json found — this is not a thatoneplace export.')
  let data: ExportData
  try { data = JSON.parse(strFromU8(raw)) } catch { throw new ImportError('data.json is not valid JSON.') }
  if (data.app !== 'thatoneplace' || !Array.isArray(data.places) || !Array.isArray(data.visits)) throw new ImportError('Unrecognized export format.')
  if (data.schemaVersion > SCHEMA_VERSION) throw new ImportError('This export is from a newer version of the app. Update the app and try again.')
  data.photos ??= []
  const photoBytes = new Map<string, Uint8Array>()
  for (const m of data.photos) if (files[m.file]) photoBytes.set(m.id, files[m.file])
  return { data, photoBytes }
}

export interface ImportSummary { places: number; visits: number; photos: number; skippedVisits: number }

/** Merge an export into the database. Existing ids are left untouched, so re-importing is safe. */
export async function mergeExport(data: ExportData, photoBytes: Map<string, Uint8Array>): Promise<ImportSummary> {
  const sum: ImportSummary = { places: 0, visits: 0, photos: 0, skippedVisits: 0 }
  await db.transaction('rw', db.places, db.visits, db.photos, async () => {
    const havePlaces = new Set(await db.places.toCollection().primaryKeys())
    const haveVisits = new Set(await db.visits.toCollection().primaryKeys())
    const havePhotos = new Set(await db.photos.toCollection().primaryKeys())
    const placeIds = new Set([...havePlaces, ...data.places.map((p) => p.id)])
    for (const p of data.places) if (!havePlaces.has(p.id)) { await db.places.add(p); sum.places++ }
    for (const v of data.visits) {
      if (haveVisits.has(v.id)) { sum.skippedVisits++; continue }
      if (!placeIds.has(v.placeId)) { sum.skippedVisits++; continue }
      await db.visits.add(v); sum.visits++
    }
    const visitIds = new Set([...haveVisits, ...data.visits.map((v) => v.id)])
    for (const m of data.photos) {
      const bytes = photoBytes.get(m.id)
      if (!bytes || havePhotos.has(m.id) || !visitIds.has(m.visitId)) continue
      const photo: Photo = { id: m.id, visitId: m.visitId, blob: new Blob([bytes as BlobPart], { type: 'image/jpeg' }), width: m.width, height: m.height, takenAt: m.takenAt }
      await db.photos.add(photo); sum.photos++
    }
  })
  return sum
}

export async function importFile(file: File): Promise<ImportSummary> {
  const { data, photoBytes } = parseExport(new Uint8Array(await file.arrayBuffer()))
  return mergeExport(data, photoBytes)
}

const LAST_EXPORT_KEY = 'thatoneplace.lastExport'
export const getLastExport = () => localStorage.getItem(LAST_EXPORT_KEY)
export const markExported = () => localStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString())

/** Hand the zip to the user: iOS share sheet if available (Save to Files, AirDrop…), else a download. */
export async function deliver(blob: Blob, name: string) {
  const file = new File([blob], name, { type: 'application/zip' })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return } catch (e) {
      if ((e as DOMException).name === 'AbortError') throw e
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
