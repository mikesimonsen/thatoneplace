/** Normalize free-form tags: lowercase, trimmed, no duplicates, no empties. */
export function normTags(input: string[] | undefined): string[] {
  const out: string[] = []
  for (const t of input ?? []) {
    const k = t.trim().toLowerCase().replace(/\s+/g, ' ')
    if (k && !out.includes(k)) out.push(k)
  }
  return out
}

/** OSM `cuisine=italian;pizza` and `diet:vegetarian=yes` → tags. */
export function tagsFromOsm(t: Record<string, string | undefined>): string[] {
  const out: string[] = []
  for (const c of (t.cuisine ?? '').split(';')) out.push(c.replace(/_/g, ' '))
  if (t['diet:vegan'] === 'yes' || t['diet:vegan'] === 'only') out.push('vegan')
  if (t['diet:vegetarian'] === 'yes' || t['diet:vegetarian'] === 'only') out.push('vegetarian')
  return normTags(out)
}

export const SUGGESTED_TAGS = [
  'vegetarian', 'vegan', 'italian', 'japanese', 'sushi', 'ramen', 'chinese', 'dim sum', 'thai', 'vietnamese', 'korean', 'indian', 'mexican', 'tacos',
  'pizza', 'burgers', 'bbq', 'seafood', 'steakhouse', 'french', 'mediterranean', 'middle eastern', 'spanish', 'tapas', 'brunch',
  'bakery', 'dessert', 'wine bar', 'cocktails', 'beer',
]
