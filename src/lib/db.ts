import Dexie, { type EntityTable } from 'dexie'
import type { Place, Visit, Photo } from './types'

export const db = new Dexie('thatoneplace') as Dexie & {
  places: EntityTable<Place, 'id'>
  visits: EntityTable<Visit, 'id'>
  photos: EntityTable<Photo, 'id'>
}

db.version(1).stores({
  places: 'id, name, category, city',
  visits: 'id, placeId, visitedAt',
  photos: 'id, visitId',
})

export const newId = () => crypto.randomUUID()

/** Ask the browser not to evict our data. Best-effort. */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false } catch { return false }
}
