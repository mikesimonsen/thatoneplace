import type { Category } from './types'
import { normTags } from './tags'

const EXACT: Record<string, [Category, string[]]> = {
  restaurant: ['restaurant', []], steakhouse: ['restaurant', ['steakhouse']], 'burger joint': ['restaurant', ['burgers']],
  pizzeria: ['restaurant', ['pizza']], gastropub: ['restaurant', ['gastropub']], bistro: ['restaurant', ['bistro']],
  diner: ['restaurant', ['diner']], 'food truck': ['restaurant', ['food truck']], 'fast food restaurant': ['restaurant', ['fast food']],
  café: ['cafe', ['coffee']], cafe: ['cafe', ['coffee']], 'coffee shop': ['cafe', ['coffee']], 'cafe, coffee, and tea house': ['cafe', ['coffee', 'tea']],
  bakery: ['cafe', ['bakery']], 'pastry shop': ['cafe', ['pastry']], 'dessert shop': ['cafe', ['dessert']],
  'frozen yogurt shop': ['cafe', ['frozen yogurt']], 'gelato shop': ['cafe', ['gelato']], 'ice cream parlor': ['cafe', ['ice cream']],
  'ice cream shop': ['cafe', ['ice cream']], 'tea room': ['cafe', ['tea']],
  'cocktail bar': ['bar_club', ['cocktails']], 'beer bar': ['bar_club', ['beer']], 'wine bar': ['bar_club', ['wine bar']],
  'whisky bar': ['bar_club', ['whisky']], 'dive bar': ['bar_club', ['dive bar']], bar: ['bar_club', []], lounge: ['bar_club', []],
  'night club': ['bar_club', []], nightclub: ['bar_club', []], winery: ['bar_club', ['winery']], brewery: ['bar_club', ['beer', 'brewery']],
  hotel: ['hotel', []], resort: ['hotel', ['resort']], 'bed and breakfast': ['hotel', ['bed and breakfast']], 'rv park': ['hotel', ['rv park']],
  hostel: ['hotel', ['hostel']], motel: ['hotel', ['motel']],
  museum: ['museum', []], 'art museum': ['museum', ['art']], 'art gallery': ['museum', ['art']],
  garden: ['outdoors', ['garden']], 'harbor or marina': ['outdoors', ['marina']], park: ['outdoors', ['park']], beach: ['outdoors', ['beach']],
  'event space': ['attraction', ['event space']], theater: ['attraction', ['theater']], 'music venue': ['attraction', ['music']],
  'organic grocery': ['shop', ['grocery', 'organic']], bookstore: ['shop', ['bookstore']], 'grocery store': ['shop', ['grocery']],
}

const CUISINE_FIX: Record<string, string> = { 'new american': 'american', taco: 'tacos', noodle: 'noodles', salad: 'salads', burger: 'burgers', bbq: 'bbq', 'bbq joint': 'bbq' }

/** Turn a venue-type name ("French Restaurant", "Cocktail Bar", "Art Museum") into one of our categories plus cuisine/type tags. */
export function classifyPlaceType(typeName: string): { category: Category; tags: string[] } {
  const k = typeName.trim().toLowerCase()
  if (!k) return { category: 'other', tags: [] }
  const hit = EXACT[k]
  if (hit) return { category: hit[0], tags: normTags(hit[1]) }
  if (k.endsWith(' restaurant')) {
    const c = k.slice(0, -' restaurant'.length)
    return { category: 'restaurant', tags: normTags([CUISINE_FIX[c] ?? c]) }
  }
  const has = (...w: string[]) => w.some((x) => k.includes(x))
  if (has(' bar', 'pub', 'brewery', 'speakeasy', 'nightclub', 'night club')) return { category: 'bar_club', tags: [] }
  if (has('café', 'cafe', 'coffee', 'tea ', 'bakery', 'dessert', 'ice cream', 'gelato', 'donut', 'juice')) return { category: 'cafe', tags: [] }
  if (has('hotel', 'hostel', 'motel', 'resort', ' inn', 'lodge', 'bed and breakfast', 'campground')) return { category: 'hotel', tags: [] }
  if (has('museum', 'gallery')) return { category: 'museum', tags: [] }
  if (has('park', 'beach', 'trail', 'garden', 'nature', 'mountain', 'lake', 'viewpoint', 'forest', 'harbor', 'marina')) return { category: 'outdoors', tags: [] }
  if (has('theater', 'theatre', 'stadium', 'landmark', 'monument', 'historic', 'plaza', 'venue', 'concert', 'cinema', 'attraction')) return { category: 'attraction', tags: [] }
  if (has('store', 'shop', 'market', 'grocery', 'boutique', 'mall')) return { category: 'shop', tags: [] }
  if (has('restaurant', 'joint', 'diner', 'eatery', 'food', 'taqueria', 'steakhouse', 'pizzeria', 'bistro', 'grill')) return { category: 'restaurant', tags: [] }
  return { category: 'other', tags: [] }
}
