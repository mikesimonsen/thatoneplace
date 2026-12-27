import { geoKey, MATCH_THRESHOLD, nameSimilarity } from './csvimport'
import { haversineM } from './osm'
import type { PlaceCandidate } from './types'

/** OSM features that are areas or roads, never a venue. */
export const AREA_KEYS = new Set(['place', 'boundary', 'landuse', 'highway', 'waterway'])

export interface Scored { c: PlaceCandidate; sim: number; variant: string }

/** Alternative names to try when the full name finds nothing: before a colon/dash, the venue after " at ", without CJK text. */
export function nameVariants(name: string): string[] {
  const out = [name.replace(/\s+/g, ' ').trim()]
  const add = (v?: string) => {
    const t = v?.replace(/\s+/g, ' ').trim()
    if (t && t.length >= 3 && !out.includes(t)) out.push(t)
  }
  add(name.split(/:\s| - | – /)[0])
  add(name.match(/\s+at\s+(.+)$/i)?.[1]) // the venue it's inside: everything after the first " at "
  add(name.replace(/[　-鿿가-힯]+/g, ''))
  return out.slice(0, 4)
}

export function scoreCandidates(variant: string, cands: PlaceCandidate[]): Scored[] {
  return cands.map((c) => ({ c, sim: nameSimilarity(variant, c.name), variant }))
}

export const isVenue = (c: PlaceCandidate) => !(c.osmKey && AREA_KEYS.has(c.osmKey))
export const isAcceptable = (s: Scored) => s.sim >= MATCH_THRESHOLD && isVenue(s.c)

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }

/** Where each city is, learned from the confident matches in the same file. Needs 2+ to count. */
export function cityAnchors(items: { cityKey: string; best?: Scored }[]): Map<string, { lat: number; lng: number }> {
  const groups = new Map<string, PlaceCandidate[]>()
  for (const it of items) {
    if (it.best && it.best.sim >= 0.95 && isVenue(it.best.c)) groups.set(it.cityKey, [...(groups.get(it.cityKey) ?? []), it.best.c])
  }
  const out = new Map<string, { lat: number; lng: number }>()
  for (const [k, list] of groups) if (list.length >= 2) out.set(k, { lat: median(list.map((c) => c.lat)), lng: median(list.map((c) => c.lng)) })
  return out
}

export interface Choice { match: PlaceCandidate | null; score: number; use: boolean; note?: string }

/** Pick the best candidate: a close name match in the right area. Anything doubtful is returned unticked with a reason. */
export function choose(all: Scored[], city: string, anchor?: { lat: number; lng: number }, maxKm = 60): Choice {
  const rank = (s: Scored) => s.sim + (city && s.c.city && nameSimilarity(city, s.c.city) >= 0.8 ? 0.05 : 0)
  const acceptable = all.filter(isAcceptable).sort((a, b) => rank(b) - rank(a))
  const near = anchor ? acceptable.filter((s) => haversineM(anchor.lat, anchor.lng, s.c.lat, s.c.lng) <= maxKm * 1000) : acceptable
  if (near.length) return { match: near[0].c, score: near[0].sim, use: true }
  if (acceptable.length) return { match: acceptable[0].c, score: acceptable[0].sim, use: false, note: `far from your other places in ${city || 'this city'}` }
  const guess = all.filter((s) => isVenue(s.c)).sort((a, b) => b.sim - a.sim)[0]
  if (guess && guess.sim >= 0.3) return { match: guess.c, score: guess.sim, use: false, note: 'different name, probably not it' }
  return { match: null, score: 0, use: false }
}

export const cityKeyOf = (city: string, country: string) => geoKey(city, country)
