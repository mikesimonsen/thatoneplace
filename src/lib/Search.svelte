<script lang="ts">
  import { liveQuery } from 'dexie'
  import { db } from './db'
  import { search } from './search'
  import { CATEGORY_LABELS, type Place, type Visit } from './types'

  let { onopen, onclose }: { onopen: (visitId: string) => void; onclose: () => void } = $props()
  let q = $state('')
  let places = $state<Place[]>([])
  let visits = $state<Visit[]>([])
  let input: HTMLInputElement

  $effect(() => {
    const sub = liveQuery(async () => ({ p: await db.places.toArray(), v: await db.visits.toArray() }))
      .subscribe((r) => { places = r.p; visits = r.v })
    input?.focus()
    return () => sub.unsubscribe()
  })

  const result = $derived(search(q, places, visits))
  const fmt = (iso: string) => new Date(iso.slice(0, 16)).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
</script>

<div class="wrap">
  <div class="bar">
    <input bind:this={input} type="search" placeholder="Try: sushi with Dana, summer 2018, hotel in Lisbon…" bind:value={q} enterkeyhint="search" autocapitalize="off" autocorrect="off" />
    <button class="link" onclick={onclose}>Cancel</button>
  </div>

  {#if q.trim() && result.parsed.explain.length}
    <p class="explain">Understood: {#each result.parsed.explain as e}<span class="chip">{e}</span>{/each}</p>
  {/if}

  {#if !q.trim()}
    <p class="hint">Describe what you remember: part of the name, who you were with, a word from your notes, the city, the type of place, or roughly when. Dates and "years ago" are treated as hints, so a wrong year still finds it.</p>
  {:else if result.hits.length === 0}
    <p class="hint">Nothing found. Try fewer or different words.</p>
  {:else}
    <ul>
      {#each result.hits.slice(0, 60) as h (h.placeId)}
        <li>
          <button onclick={() => onopen(h.visitId)}>
            <span class="name">{h.name}</span>
            <span class="meta">{CATEGORY_LABELS[h.category]}{h.tags.length ? ` (${h.tags.slice(0, 3).join(', ')})` : ''}{h.city ? ` · ${h.city}` : ''} · {fmt(h.bestDate)}{h.count > 1 ? ` · ${h.count} visits` : ''}</span>
            {#if h.companions.length}<span class="with">with {h.companions.join(', ')}</span>{/if}
            {#if h.note}<span class="note">{h.note}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
    {#if result.hits.length > 60}<p class="hint">Showing the top 60 of {result.hits.length}. Add more words to narrow it down.</p>{/if}
  {/if}
</div>

<style>
  .wrap { padding: 0 0 2rem; }
  .bar { display: flex; gap: 0.5rem; align-items: center; padding: 0.7rem 1rem 0.4rem; }
  input { flex: 1; font: inherit; font-size: 1rem; padding: 0.65rem; border-radius: 10px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; min-width: 0; }
  .link { border: none; background: none; color: #f59e0b; font: inherit; padding: 0.4rem 0; }
  .explain { margin: 0.2rem 1rem 0.4rem; font-size: 0.8rem; opacity: 0.8; }
  .chip { display: inline-block; margin-left: 4px; padding: 1px 8px; border-radius: 999px; background: #f59e0b33; }
  .hint { margin: 1.2rem 1rem; font-size: 0.9rem; opacity: 0.65; line-height: 1.5; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); }
  li button { all: unset; display: block; width: 100%; box-sizing: border-box; padding: 0.8rem 1rem; cursor: pointer; }
  .name { display: block; font-weight: 600; } .meta { display: block; font-size: 0.85rem; opacity: 0.65; margin-top: 2px; }
  .with { display: block; font-size: 0.85rem; margin-top: 3px; color: #b45309; }
  .note { display: block; font-size: 0.9rem; margin-top: 3px; opacity: 0.85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
