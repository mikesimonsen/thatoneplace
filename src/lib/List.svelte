<script lang="ts">
  import { liveQuery } from 'dexie'
  import { db } from './db'
  import Photo from './Photo.svelte'
  import { CATEGORY_LABELS, type Place, type Visit } from './types'

  let { onopen }: { onopen: (id: string) => void } = $props()
  let rows = $state<{ v: Visit; p?: Place; thumb?: Blob }[] | null>(null)

  $effect(() => {
    const sub = liveQuery(async () => {
      const visits = await db.visits.orderBy('visitedAt').reverse().toArray()
      const places = new Map((await db.places.toArray()).map((p) => [p.id, p]))
      // Only the first photo of each visit is needed for the list preview.
      const firstIds = visits.map((v) => v.photoIds[0]).filter(Boolean)
      const photos = await db.photos.bulkGet(firstIds)
      const thumbs = new Map(photos.filter(Boolean).map((ph) => [ph!.id, ph!.thumb ?? ph!.blob]))
      return visits.map((v) => ({ v, p: places.get(v.placeId), thumb: thumbs.get(v.photoIds[0]) }))
    }).subscribe((r) => (rows = r))
    return () => sub.unsubscribe()
  })

  const fmt = (iso: string) =>
    new Date(iso.slice(0, 16)).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
</script>

{#if rows === null}
  <p class="empty">Loading…</p>
{:else if rows.length === 0}
  <p class="empty">No check-ins yet.<br />Tap <b>Check in</b> to add your first place.</p>
{:else}
  <ul>
    {#each rows as { v, p, thumb } (v.id)}
      <li>
        <button onclick={() => onopen(v.id)}>
          <span class="text">
            <span class="name">{p?.name ?? 'Unknown place'}</span>
            <span class="meta">
              {fmt(v.visitedAt)} · {p ? CATEGORY_LABELS[p.category] : ''}{p?.tags?.length ? ` (${p.tags.slice(0, 2).join(', ')})` : ''}{p?.city ? ` · ${p.city}` : ''}
            </span>
            {#if v.companions.length}<span class="with">with {v.companions.join(', ')}</span>{/if}
            {#if v.note}<span class="note">{v.note}</span>{/if}
          </span>
          {#if thumb}<span class="thumb"><Photo blob={thumb} /></span>{/if}
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  li { border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); }
  button { all: unset; display: flex; gap: 0.8rem; align-items: center; width: 100%; box-sizing: border-box; padding: 0.8rem 1rem; cursor: pointer; }
  .text { flex: 1; min-width: 0; }
  .thumb { flex: none; width: 56px; height: 56px; border-radius: 8px; overflow: hidden; }
  .with { display: block; font-size: 0.85rem; margin-top: 3px; color: #b45309; }
  .name { display: block; font-weight: 600; }
  .meta { display: block; font-size: 0.85rem; opacity: 0.65; margin-top: 2px; }
  .note { display: block; font-size: 0.9rem; margin-top: 4px; opacity: 0.85;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .empty { text-align: center; opacity: 0.6; margin-top: 25vh; line-height: 1.6; }
</style>
