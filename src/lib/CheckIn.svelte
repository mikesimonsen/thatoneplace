<script lang="ts">
  import { searchNearby, searchByName } from './osm'
  import { addVisit, localInputToIso, nowLocalInput, parseCompanions } from './visits'
  import { resizeImage } from './image'
  import TagInput from './TagInput.svelte'
  import { CATEGORIES, CATEGORY_LABELS, type Category, type PlaceCandidate } from './types'

  let { ondone, oncancel }: { ondone: () => void; oncancel: () => void } = $props()

  let step = $state<'pick' | 'details'>('pick')
  let here = $state<{ lat: number; lng: number } | null>(null)
  let results = $state<PlaceCandidate[]>([])
  let loading = $state(false)
  let error = $state('')
  let query = $state('')

  let picked = $state<PlaceCandidate | null>(null)
  let manualName = $state('')
  let when = $state(nowLocalInput())
  let note = $state('')
  let companions = $state('')
  let tags = $state<string[]>([])
  let category = $state<Category>('other')
  let photos = $state<{ blob: Blob; thumb?: Blob; width: number; height: number }[]>([])
  let saving = $state(false)

  async function locate() {
    error = ''; loading = true
    try {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000 }))
      here = { lat: pos.coords.latitude, lng: pos.coords.longitude }
      results = await searchNearby(here.lat, here.lng)
      if (results.length === 0) error = 'No named places found nearby. Try searching by name.'
    } catch (e) {
      error = e instanceof GeolocationPositionError
        ? 'Could not get your location. Allow location access, or search by name.'
        : (e as Error).message
    } finally { loading = false }
  }

  async function search() {
    if (!query.trim()) return
    error = ''; loading = true
    try {
      results = await searchByName(query.trim(), here ?? undefined)
      if (results.length === 0) error = 'Nothing found. You can add it manually below.'
    } catch (e) { error = (e as Error).message } finally { loading = false }
  }

  function pick(c: PlaceCandidate) { picked = c; category = c.category; tags = [...(c.tags ?? [])]; step = 'details' }

  function pickManual() {
    const name = manualName.trim() || query.trim()
    if (!name) { error = 'Type a name first.'; return }
    pick({ name, lat: here?.lat ?? 0, lng: here?.lng ?? 0, category: 'other' })
  }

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
    ondone()
  }

  $effect(() => { locate() })
</script>

<div class="wrap">
  {#if step === 'pick'}
    <div class="bar"><button class="link" onclick={oncancel}>Cancel</button><h2>Where are you?</h2><span></span></div>
    <form onsubmit={(e) => { e.preventDefault(); search() }} class="search">
      <input placeholder="Search by name…" bind:value={query} enterkeyhint="search" />
      <button>Search</button>
    </form>
    <button class="link here" onclick={locate}>↻ Nearby places</button>
    {#if loading}<p class="hint">Searching…</p>{/if}
    {#if error}<p class="hint err">{error}</p>{/if}
    <ul>
      {#each results as c}
        <li><button onclick={() => pick(c)}>
          <span class="name">{c.name}</span>
          <span class="meta">{CATEGORY_LABELS[c.category]}{c.distanceM != null ? ` · ${c.distanceM} m` : ''}{c.address ? ` · ${c.address}` : ''}{c.city ? ` · ${c.city}` : ''}</span>
        </button></li>
      {/each}
    </ul>
    <div class="manual">
      <p class="hint">Not listed?</p>
      <input placeholder="Place name" bind:value={manualName} />
      <button onclick={pickManual}>Add manually{here ? ' (at my location)' : ''}</button>
    </div>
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
  .search { display: flex; gap: 0.5rem; }
  .search input { flex: 1; }
  input, select, textarea, button { font: inherit; padding: 0.6rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; box-sizing: border-box; }
  .field { margin-top: 0.9rem; font-size: 0.85rem; }
  label { display: block; margin-top: 0.9rem; font-size: 0.85rem; opacity: 0.9; }
  label input, label select, label textarea { display: block; width: 100%; margin-top: 4px; font-size: 1rem; }
  .link { border: none; padding: 0.4rem 0; color: #f59e0b; background: none; text-align: left; }
  .here { margin: 0.5rem 0; }
  ul { list-style: none; padding: 0; margin: 0; }
  li button { all: unset; display: block; width: 100%; box-sizing: border-box; padding: 0.7rem 0; border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); cursor: pointer; }
  .name { display: block; font-weight: 600; }
  .meta { display: block; font-size: 0.85rem; opacity: 0.65; }
  .hint { font-size: 0.9rem; opacity: 0.7; } .err { color: #ef4444; opacity: 1; }
  .manual { margin-top: 1.5rem; display: grid; gap: 0.5rem; }
  .primary { width: 100%; margin-top: 1.4rem; background: #f59e0b; color: #1f2937; font-weight: 700; border: none; }
</style>
