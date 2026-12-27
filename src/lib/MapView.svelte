<script lang="ts">
  import * as maplibregl from 'maplibre-gl'
  import 'maplibre-gl/dist/maplibre-gl.css'
  import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

  // Vite's bundling breaks MapLibre's default worker lookup; point at the file explicitly.
  maplibregl.setWorkerUrl(workerUrl)
  import { liveQuery } from 'dexie'
  import { db } from './db'
  import Photo from './Photo.svelte'
  import { buildPins, yearRange, CATEGORY_COLORS, type MapFilter } from './mapdata'
  import { CATEGORIES, CATEGORY_LABELS, type Category, type Place, type Visit } from './types'

  let { onopenplace }: { onopenplace: (placeId: string) => void } = $props()

  let el: HTMLDivElement
  let map: maplibregl.Map | undefined
  let ready = $state(false)
  let places = $state<Place[]>([])
  let visits = $state<Visit[]>([])
  let selected = $state<Set<Category>>(new Set())
  let fromYear = $state<number | undefined>()
  let toYear = $state<number | undefined>()
  let card = $state<{ placeId: string; name: string; category: Category; count: number; dates: string[]; thumb?: Blob } | null>(null)
  let fitted = false

  const years = $derived.by(() => {
    const r = yearRange(visits)
    return r ? Array.from({ length: r.max - r.min + 1 }, (_, i) => r.max - i) : []
  })
  const filter = $derived<MapFilter>({ categories: selected, fromYear, toYear })
  const pins = $derived(buildPins(places, visits, filter))

  const fmt = (iso: string) => new Date(iso.slice(0, 16)).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

  /** Show the most recent photo from any visit to this place. */
  async function loadThumb(placeId: string) {
    const vs = (await db.visits.where('placeId').equals(placeId).toArray())
      .filter((v) => v.photoIds.length).sort((a, b) => b.visitedAt.localeCompare(a.visitedAt))
    const photo = vs.length ? await db.photos.get(vs[0].photoIds[0]) : undefined
    if (card?.placeId === placeId && photo) card.thumb = photo.thumb ?? photo.blob
  }

  function toggle(c: Category) {
    const next = new Set(selected)
    next.has(c) ? next.delete(c) : next.add(c)
    selected = next
  }

  function fit() {
    if (!map || !pins.length) return
    const b = new maplibregl.LngLatBounds()
    for (const p of pins) b.extend(p.geometry.coordinates)
    map.fitBounds(b, { padding: 60, maxZoom: 15, duration: 400 })
  }

  $effect(() => {
    const sub = liveQuery(async () => ({ p: await db.places.toArray(), v: await db.visits.toArray() }))
      .subscribe((r) => { places = r.p; visits = r.v })
    return () => sub.unsubscribe()
  })

  $effect(() => {
    map = new maplibregl.Map({
      container: el, style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [0, 20], zoom: 1.5, attributionControl: { compact: true },
    })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), 'top-right')
    map.on('load', () => {
      const m = map!
      m.addSource('pins', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 40, clusterMaxZoom: 13 })
      m.addLayer({ id: 'clusters', type: 'circle', source: 'pins', filter: ['has', 'point_count'],
        paint: { 'circle-color': '#1f2937', 'circle-stroke-color': '#f59e0b', 'circle-stroke-width': 2,
          'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 50, 25] } })
      m.addLayer({ id: 'cluster-count', type: 'symbol', source: 'pins', filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13 },
        paint: { 'text-color': '#fff' } })
      m.addLayer({ id: 'pin', type: 'circle', source: 'pins', filter: ['!', ['has', 'point_count']],
        paint: { 'circle-radius': 8, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
          'circle-color': ['match', ['get', 'category'], ...Object.entries(CATEGORY_COLORS).flat().slice(0, -2), CATEGORY_COLORS.other] as unknown as string } })
      m.on('click', 'clusters', async (e) => {
        const f = m.queryRenderedFeatures(e.point, { layers: ['clusters'] })[0]
        const src = m.getSource('pins') as maplibregl.GeoJSONSource
        const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id)
        m.easeTo({ center: (f.geometry as unknown as { coordinates: [number, number] }).coordinates, zoom })
      })
      m.on('click', 'pin', (e) => {
        const p = e.features![0].properties
        card = { placeId: p.placeId, name: p.name, category: p.category, count: Number(p.count), dates: JSON.parse(p.dates) }
        loadThumb(p.placeId)
      })
      m.on('click', (e) => {
        if (!m.queryRenderedFeatures(e.point, { layers: ['pin', 'clusters'] }).length) card = null
      })
      for (const l of ['pin', 'clusters']) {
        m.on('mouseenter', l, () => (m.getCanvas().style.cursor = 'pointer'))
        m.on('mouseleave', l, () => (m.getCanvas().style.cursor = ''))
      }
      ready = true
    })
    return () => { map?.remove(); map = undefined; ready = false }
  })

  $effect(() => {
    if (!ready || !map) return
    ;(map.getSource('pins') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: pins })
    if (!fitted && pins.length) { fitted = true; fit() }
  })
</script>

<div class="root">
<div class="filters">
  <div class="chips">
    {#each CATEGORIES as c}
      <button class:on={selected.has(c)} style:--c={CATEGORY_COLORS[c]} onclick={() => toggle(c)}>
        <i></i>{CATEGORY_LABELS[c]}
      </button>
    {/each}
  </div>
  {#if years.length > 1}
    <div class="years">
      <select bind:value={fromYear} aria-label="From year"><option value={undefined}>Any year</option>{#each years as y}<option value={y}>{y}</option>{/each}</select>
      <span>to</span>
      <select bind:value={toYear} aria-label="To year"><option value={undefined}>Any year</option>{#each years as y}<option value={y}>{y}</option>{/each}</select>
      <button onclick={fit}>Fit all</button>
      <span class="count">{pins.length} place{pins.length === 1 ? '' : 's'}</span>
    </div>
  {/if}
</div>

<div class="map" bind:this={el}></div>
</div>

{#if card}
  <div class="card">
    <button class="close" onclick={() => (card = null)} aria-label="Close">✕</button>
    <div class="top">
      <div class="info">
        <b>{card.name}</b>
        <span class="meta">{CATEGORY_LABELS[card.category]} · {card.count} visit{card.count > 1 ? 's' : ''}</span>
        <ul>{#each card.dates.slice(0, 5) as d}<li>{fmt(d)}</li>{/each}{#if card.count > 5}<li>…and {card.count - 5} more</li>{/if}</ul>
      </div>
      {#if card.thumb}<div class="thumb"><Photo blob={card.thumb} /></div>{/if}
    </div>
    <button class="open" onclick={() => onopenplace(card!.placeId)}>See visits</button>
  </div>
{/if}

<style>
  .filters { padding: 0.4rem 0.8rem; }
  .chips { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
  .chips button { flex: none; display: flex; align-items: center; gap: 5px; padding: 0.3rem 0.6rem; font: inherit; font-size: 0.8rem; border-radius: 999px;
    border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; }
  .chips i { width: 9px; height: 9px; border-radius: 50%; background: var(--c); }
  .chips button.on { background: color-mix(in srgb, var(--c) 25%, transparent); border-color: var(--c); }
  .years { display: flex; align-items: center; gap: 6px; font-size: 0.8rem; margin-top: 2px; }
  .years select, .years button { font: inherit; font-size: 0.8rem; padding: 0.2rem 0.4rem; border-radius: 6px; background: transparent; color: inherit; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); }
  .count { margin-left: auto; opacity: 0.6; }
  .root { position: fixed; inset: 0; top: calc(env(safe-area-inset-top) + 3.2rem); display: flex; flex-direction: column; }
  .map { flex: 1; min-height: 0; }
  .card { position: fixed; left: 0.8rem; right: 0.8rem; bottom: calc(0.8rem + env(safe-area-inset-bottom)); max-width: 420px; margin: 0 auto; z-index: 5;
    background: Canvas; color: CanvasText; padding: 0.8rem 1rem; border-radius: 12px; box-shadow: 0 6px 24px #0006; display: grid; gap: 2px; }
  .top { display: flex; gap: 0.8rem; align-items: flex-start; }
  .info { flex: 1; min-width: 0; display: grid; gap: 2px; padding-right: 1.2rem; }
  .thumb { flex: none; width: 76px; height: 76px; border-radius: 8px; overflow: hidden; margin-top: 1.2rem; }
  .meta { font-size: 0.85rem; opacity: 0.65; }
  ul { margin: 0.3rem 0; padding-left: 1.1rem; font-size: 0.9rem; }
  .close { position: absolute; top: 6px; right: 8px; border: none; background: none; color: inherit; font-size: 1rem; }
  .open { margin-top: 4px; padding: 0.5rem; border: none; border-radius: 8px; background: #f59e0b; color: #1f2937; font: inherit; font-weight: 700; }
</style>
