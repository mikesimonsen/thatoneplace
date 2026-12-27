<script lang="ts">
  import { liveQuery } from 'dexie'
  import { db } from './db'
  import Photo from './Photo.svelte'
  import { resizeImage } from './image'
  import TagInput from './TagInput.svelte'
  import { deleteVisit, updateVisit, isoToLocalInput, localInputToIso, parseCompanions } from './visits'
  import { CATEGORIES, CATEGORY_LABELS, type Category, type Photo as PhotoT, type Place, type Visit } from './types'

  let { id, onclose }: { id: string; onclose: () => void } = $props()
  let visit = $state<Visit | undefined>()
  let place = $state<Place | undefined>()
  let photos = $state<PhotoT[]>([])
  let others = $state<Visit[]>([])

  let editing = $state(false)
  let when = $state(''), note = $state(''), companions = $state(''), category = $state<Category>('other')
  let tags = $state<string[]>([])
  let removed = $state<string[]>([])
  let added = $state<{ blob: Blob; thumb?: Blob; width: number; height: number }[]>([])

  $effect(() => {
    const sub = liveQuery(async () => {
      const v = await db.visits.get(id)
      if (!v) return null
      return {
        v, p: await db.places.get(v.placeId), ph: await db.photos.where('visitId').equals(id).toArray(),
        o: (await db.visits.where('placeId').equals(v.placeId).toArray()).filter((x) => x.id !== id).sort((a, b) => b.visitedAt.localeCompare(a.visitedAt)),
      }
    }).subscribe((r) => { if (r) { visit = r.v; place = r.p; photos = r.ph; others = r.o } })
    return () => sub.unsubscribe()
  })

  const fmt = (iso: string) => new Date(iso.slice(0, 16)).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })

  function startEdit() {
    if (!visit || !place) return
    when = isoToLocalInput(visit.visitedAt); note = visit.note ?? ''; companions = visit.companions.join(', ')
    category = place.category; tags = [...(place.tags ?? [])]; removed = []; added = []; editing = true
  }
  async function addPhotos(e: Event) {
    const files = (e.currentTarget as HTMLInputElement).files
    if (files) for (const f of files) added.push(await resizeImage(f))
    ;(e.currentTarget as HTMLInputElement).value = ''
  }
  async function save() {
    await updateVisit(id, { visitedAt: localInputToIso(when), note: note.trim(), companions: parseCompanions(companions), category, tags: [...tags], removePhotoIds: removed, addPhotos: added })
    editing = false
  }
  async function del() {
    if (confirm('Delete this check-in? This cannot be undone.')) { await deleteVisit(id); onclose() }
  }
</script>

{#if visit && place}
  <div class="wrap">
    <div class="bar"><button class="link" onclick={onclose}>‹ Back</button><span></span>
      {#if !editing}<button class="link r" onclick={startEdit}>Edit</button>{:else}<button class="link r" onclick={() => (editing = false)}>Cancel</button>{/if}
    </div>
    <h1>{place.name}</h1>
    <p class="meta">{CATEGORY_LABELS[place.category]}{place.address ? ` · ${place.address}` : ''}{place.city ? ` · ${place.city}` : ''}</p>
    {#if !editing && place.tags?.length}<p class="tagline">{#each place.tags as t}<span class="chip">{t}</span>{/each}</p>{/if}

    {#if !editing}
      <p class="when">{fmt(visit.visitedAt)}</p>
      {#if visit.companions.length}<p><b>With:</b> {visit.companions.join(', ')}</p>{/if}
      {#if visit.note}<p class="note">{visit.note}</p>{/if}
      {#if photos.length}<div class="grid">{#each photos as ph (ph.id)}<div><Photo blob={ph.blob} /></div>{/each}</div>{/if}
      {#if others.length}
        <h3>Other visits here</h3>
        <ul>{#each others as o (o.id)}<li>{fmt(o.visitedAt)}{o.note ? ` — ${o.note}` : ''}</li>{/each}</ul>
      {/if}
      <button class="danger" onclick={del}>Delete check-in</button>
    {:else}
      <label>When<input type="datetime-local" bind:value={when} /></label>
      <label>Type<select bind:value={category}>{#each CATEGORIES as c}<option value={c}>{CATEGORY_LABELS[c]}</option>{/each}</select></label>
      <div class="field">Cuisine / tags <TagInput bind:tags /></div>
      <label>Who with<input bind:value={companions} placeholder="Names, comma-separated" /></label>
      <label>Notes<textarea rows="4" bind:value={note}></textarea></label>
      <div class="grid">
        {#each photos.filter((p) => !removed.includes(p.id)) as ph (ph.id)}
          <div><Photo blob={ph.blob} /><button class="x" onclick={() => removed.push(ph.id)}>✕</button></div>
        {/each}
      </div>
      <label>Add photos<input type="file" accept="image/*" multiple onchange={addPhotos} /></label>
      {#if added.length}<p class="meta">{added.length} new photo{added.length > 1 ? 's' : ''}</p>{/if}
      <button class="primary" onclick={save}>Save changes</button>
    {/if}
  </div>
{/if}

<style>
  .wrap { padding: 0 1rem 2rem; }
  .bar { display: flex; justify-content: space-between; padding: 0.6rem 0; }
  h1 { margin: 0.2rem 0; font-size: 1.5rem; }
  .meta { opacity: 0.65; margin: 0 0 0.6rem; font-size: 0.9rem; }
  .tagline { margin: 0 0 0.6rem; display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { padding: 2px 10px; border-radius: 999px; background: #f59e0b33; font-size: 0.85rem; }
  .field { margin-top: 0.9rem; font-size: 0.85rem; }
  .when { font-weight: 600; }
  .note { white-space: pre-wrap; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin: 0.8rem 0; }
  .grid div { position: relative; aspect-ratio: 1; overflow: hidden; border-radius: 6px; }
  .x { position: absolute; top: 2px; right: 2px; padding: 0 6px; background: #000a; color: white; border: none; border-radius: 50%; }
  input, select, textarea, button { font: inherit; padding: 0.6rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; box-sizing: border-box; }
  label { display: block; margin-top: 0.9rem; font-size: 0.85rem; }
  label input, label select, label textarea { display: block; width: 100%; margin-top: 4px; font-size: 1rem; }
  .link { border: none; padding: 0.4rem 0; color: #f59e0b; background: none; }
  .primary { width: 100%; margin-top: 1.4rem; background: #f59e0b; color: #1f2937; font-weight: 700; border: none; }
  .danger { width: 100%; margin-top: 2rem; color: #ef4444; border-color: #ef444455; }
  ul { padding-left: 1.1rem; }
</style>
