<script lang="ts">
  import { searchNearby, searchNamedNear, searchPhoton } from './osm'
  import { cityCenters, dedupeCandidates, rankCandidates, searchSaved, type CityCenter } from './placesearch'
  import { db } from './db'
  import { hasFsqKey, searchFoursquare } from './fsq'
  import type { Place, Visit } from './types'
  import { addVisit, localInputToIso, nowLocalInput, parseCompanions } from './visits'
  import { resizeImage } from './image'
  import TagInput from './TagInput.svelte'
  import PlacePicker from './PlacePicker.svelte'
  import { ping } from './usage'
  import { CATEGORIES, CATEGORY_LABELS, type Category, type PlaceCandidate } from './types'

  let { ondone, oncancel }: { ondone: () => void; oncancel: () => void } = $props()

  let step = $state<'pick' | 'manual' | 'details'>('pick')
  let here = $state<{ lat: number; lng: number } | null>(null)
  let nearby = $state<PlaceCandidate[]>([])
  let remote = $state<PlaceCandidate[]>([])
  let loading = $state(false)
  let error = $state('')
  let query = $state('')
  let places = $state<Place[]>([])
  let visits = $state<Visit[]>([])
  let scope = $state<string>('auto') // 'auto' | 'here' | 'anywhere' | 'city:<name>'
  let seq = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  let picked = $state<PlaceCandidate | null>(null)
  let addedManually = false
  let when = $state(nowLocalInput())
  let note = $state('')
  let companions = $state('')
  let tags = $state<string[]>([])
  let category = $state<Category>('other')
  let photos = $state<{ blob: Blob; thumb?: Blob; width: number; height: number }[]>([])
  let saving = $state(false)

  const cities = $derived<CityCenter[]>(cityCenters(places, visits))
  const center = $derived.by(() => {
    if (scope === 'anywhere') return null
    if (scope.startsWith('city:')) { const c = cities.find((x) => x.city === scope.slice(5)); return c ? { lat: c.lat, lng: c.lng } : null }
    if (scope === 'here') return here
    return here ?? (cities[0] ? { lat: cities[0].lat, lng: cities[0].lng } : null) // auto: where you are, else where you were last
  })
  const autoLabel = $derived(here ? 'Near my location' : cities[0] ? `Near ${cities[0].city} (last visit)` : 'Anywhere')
  const saved = $derived(query.trim().length >= 1 ? searchSaved(query, places, visits, center ?? undefined) : [])
  const savedKeys = $derived(new Set(saved.map((c) => c.osmId).filter(Boolean)))
  const remoteShown = $derived(remote.filter((c) => !(c.osmId && savedKeys.has(c.osmId)) && !saved.some((s) => s.name.toLowerCase() === c.name.toLowerCase() && Math.abs(s.lat - c.lat) < 0.002 && Math.abs(s.lng - c.lng) < 0.002)))

  async function locate() {
    error = ''; loading = true
    try {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000 }))
      here = { lat: pos.coords.latitude, lng: pos.coords.longitude }
      const [osm, fsq] = await Promise.all([
        searchNearby(here.lat, here.lng).catch(() => [] as PlaceCandidate[]),
        hasFsqKey() ? searchFoursquare({ ll: here, radiusM: 250, limit: 30 }).catch(() => [] as PlaceCandidate[]) : Promise.resolve([] as PlaceCandidate[]),
      ])
      nearby = dedupeCandidates([...fsq, ...osm]).sort((a, b) => (a.distanceM ?? 1e9) - (b.distanceM ?? 1e9))
      if (nearby.length === 0) error = 'No named places found nearby. Try searching by name.'
    } catch (e) {
      error = e instanceof GeolocationPositionError
        ? "Couldn't get your location. Search by name, or pick an area below."
        : (e as Error).message
    } finally { loading = false }
  }

  /** Online search for what's typed: a box around the chosen area first, then widen if little is found. */
  async function runRemote() {
    const q = query.trim()
    const id = ++seq
    if (q.length < 3) { remote = []; loading = false; return }
    loading = true; error = ''
    const c = center
    let acc: PlaceCandidate[] = []
    const push = (list: PlaceCandidate[]) => {
      if (id !== seq) return
      acc = dedupeCandidates([...acc, ...list])
      remote = rankCandidates(q, acc)
    }
    try {
      if (c) {
        const results = await Promise.allSettled([
          searchPhoton(q, c, 25000).then(push),
          searchNamedNear(q, c, 20000).then(push),
          ...(hasFsqKey() ? [searchFoursquare({ query: q, ll: c, radiusM: 25000, limit: 15 }).then(push)] : []),
        ])
        if (id !== seq) return
        const failed = results.every((r) => r.status === 'rejected')
        if (failed) throw (results[0] as PromiseRejectedResult).reason
        if (remote.length < 3) push(await searchPhoton(q, c)) // widen: anywhere, biased to the area
      } else {
        push(await searchPhoton(q))
      }
      if (id === seq && remote.length === 0) error = 'Nothing found. Try fewer letters, another area, or add it manually below.'
    } catch (e) {
      if (id === seq) error = (e as Error).message
    } finally { if (id === seq) loading = false }
  }

  function onType() {
    clearTimeout(timer)
    error = ''
    if (query.trim().length < 3) { seq++; remote = []; loading = false; return }
    loading = true
    timer = setTimeout(runRemote, 650)
  }

  function onScope() { if (query.trim().length >= 3) runRemote() }

  $effect(() => {
    db.places.toArray().then((p) => (places = p))
    db.visits.toArray().then((v) => (visits = v))
    return () => clearTimeout(timer)
  })

  function pick(c: PlaceCandidate) { picked = c; category = c.category; tags = [...(c.tags ?? [])]; step = 'details' }

  async function addPhotos(e: Event) {
    const files = (e.currentTarget as HTMLInputElement).files
    if (!files) return
    for (const f of files) photos.push(await resizeImage(f))
    ;(e.currentTarget as HTMLInputElement).value = ''
  }

  async function save() {
    if (!picked) return
    saving = true
    await addVisit({
      place: { ...picked, category }, visitedAt: localInputToIso(when),
      note: note.trim(), companions: parseCompanions(companions), tags: [...tags], photos,
    })
    ping(addedManually ? 'manual_add' : 'checkin')
    ondone()
  }

  $effect(() => { locate() })
</script>

{#snippet row(c: PlaceCandidate)}
  <li><button onclick={() => pick(c)}>
    <span class="name">{c.name}{#if c.saved}<span class="badge">been here{c.saved.visits > 1 ? ` ×${c.saved.visits}` : ''}</span>{/if}</span>
    <span class="meta">{CATEGORY_LABELS[c.category]}{c.tags?.length ? ` (${c.tags.slice(0, 2).join(', ')})` : ''}{c.distanceM != null ? ` · ${c.distanceM < 1000 ? `${c.distanceM} m` : c.distanceM < 100000 ? `${(c.distanceM / 1000).toFixed(1)} km` : `${Math.round(c.distanceM / 1000)} km`}` : ''}{c.address ? ` · ${c.address}` : ''}{c.city ? ` · ${c.city}` : ''}</span>
  </button></li>
{/snippet}

<div class="wrap">
  {#if step === 'pick'}
    <div class="bar"><button class="link" onclick={oncancel}>Cancel</button><h2>Where are you?</h2><span></span></div>
    <input class="q" type="search" placeholder="Search by name — part of a name is fine" bind:value={query} oninput={onType} enterkeyhint="search" autocapitalize="off" autocorrect="off" />
    <div class="scope">
      <select bind:value={scope} onchange={onScope} aria-label="Search area">
        <option value="auto">{autoLabel}</option>
        {#each cities.filter((c) => here || c !== cities[0]) as c (c.city)}<option value={`city:${c.city}`}>Near {c.city}</option>{/each}
        <option value="anywhere">Anywhere</option>
      </select>
      {#if !query.trim()}<button class="link" onclick={locate}>↻ Nearby places</button>{/if}
    </div>
    {#if loading}<p class="hint">{remoteShown.length || saved.length ? 'Looking for more…' : 'Searching…'}</p>{/if}
    {#if error}<p class="hint err">{error}</p>{/if}

    {#if !query.trim()}
      <ul>{#each nearby as c}{@render row(c)}{/each}</ul>
    {:else}
      {#if saved.length}
        <h3>Places you've been</h3>
        <ul>{#each saved as c}{@render row(c)}{/each}</ul>
      {/if}
      {#if remoteShown.length}
        <h3>{saved.length ? 'Other matches' : 'Matches'}</h3>
        <ul>{#each remoteShown as c}{@render row(c)}{/each}</ul>
      {/if}
    {/if}
    <button class="addown" onclick={() => (step = 'manual')}>
      <b>Can't find it? Add it yourself</b>
      <span>Pick the spot on a map or search an address</span>
    </button>
  {:else if step === 'manual'}
    <PlacePicker initialName={query.trim()} start={here ?? center} onconfirm={(c) => { addedManually = true; pick(c) }} oncancel={() => (step = 'pick')} />
  {:else if picked}
    <div class="bar"><button class="link" onclick={() => (step = 'pick')}>Back</button><h2>{picked.name}</h2><span></span></div>
    <label>When<input type="datetime-local" bind:value={when} /></label>
    <label>Type
      <select bind:value={category}>
        {#each CATEGORIES as c}<option value={c}>{CATEGORY_LABELS[c]}</option>{/each}
      </select>
    </label>
    <div class="field">Cuisine / tags <TagInput bind:tags /></div>
    <label>Who with<input placeholder="Names, comma-separated" bind:value={companions} /></label>
    <label>Notes<textarea rows="4" placeholder="What you liked, what to order…" bind:value={note}></textarea></label>
    <label>Photos<input type="file" accept="image/*" multiple onchange={addPhotos} /></label>
    {#if photos.length}<p class="hint">{photos.length} photo{photos.length > 1 ? 's' : ''} added</p>{/if}
    <button class="primary" disabled={saving} onclick={save}>{saving ? 'Saving…' : 'Save check-in'}</button>
  {/if}
</div>

<style>
  .wrap { padding: 0 1rem 2rem; }
  .bar { display: grid; grid-template-columns: 5rem 1fr 5rem; align-items: center; padding: 0.6rem 0; }
  h2 { margin: 0; font-size: 1.05rem; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .q { width: 100%; font-size: 1rem; }
  .scope { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin: 0.5rem 0; }
  .scope select { font-size: 0.85rem; padding: 0.35rem 0.5rem; max-width: 60%; }
  h3 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.6; margin: 1rem 0 0; }
  .badge { margin-left: 8px; font-size: 0.7rem; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: #22c55e33; color: #15803d; vertical-align: 1px; }
  input, select, textarea, button { font: inherit; padding: 0.6rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; box-sizing: border-box; }
  .field { margin-top: 0.9rem; font-size: 0.85rem; }
  label { display: block; margin-top: 0.9rem; font-size: 0.85rem; opacity: 0.9; }
  label input, label select, label textarea { display: block; width: 100%; margin-top: 4px; font-size: 1rem; }
  .link { border: none; padding: 0.4rem 0; color: #f59e0b; background: none; text-align: left; }
  ul { list-style: none; padding: 0; margin: 0; }
  li button { all: unset; display: block; width: 100%; box-sizing: border-box; padding: 0.7rem 0; border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); cursor: pointer; }
  .name { display: block; font-weight: 600; }
  .meta { display: block; font-size: 0.85rem; opacity: 0.65; }
  .hint { font-size: 0.9rem; opacity: 0.7; } .err { color: #ef4444; opacity: 1; }
  .addown { all: unset; display: block; box-sizing: border-box; width: 100%; margin-top: 1.4rem; padding: 0.9rem 1rem; border: 1px dashed color-mix(in srgb, currentColor 35%, transparent); border-radius: 10px; cursor: pointer; }
  .addown span { display: block; font-size: 0.85rem; opacity: 0.65; margin-top: 2px; }
  .primary { width: 100%; margin-top: 1.4rem; background: #f59e0b; color: #1f2937; font-weight: 700; border: none; }
</style>
