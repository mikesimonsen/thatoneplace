<script lang="ts">
  import { maplibregl, MAP_STYLE } from './maplib'
  import { searchAddress, type AddressHit } from './osm'
  import { reverseGeocode, type Area } from './geo'
  import type { PlaceCandidate } from './types'

  let { initialName = '', start = null, onconfirm, oncancel }: {
    initialName?: string
    start?: { lat: number; lng: number } | null
    onconfirm: (c: PlaceCandidate) => void
    oncancel: () => void
  } = $props()

  let el: HTMLDivElement
  let map: maplibregl.Map | undefined
  let name = $state(initialName)
  let q = $state('')
  let hits = $state<AddressHit[]>([])
  let searching = $state(false)
  let zoom = $state(start ? 15 : 2)
  let area = $state<Area>({})
  let areaText = $state('')
  let error = $state('')
  let qTimer: ReturnType<typeof setTimeout> | undefined
  let rTimer: ReturnType<typeof setTimeout> | undefined
  let qSeq = 0, rSeq = 0

  const ready = $derived(name.trim().length > 0 && zoom >= 12)

  $effect(() => {
    map = new maplibregl.Map({
      container: el, style: MAP_STYLE, center: start ? [start.lng, start.lat] : [0, 20], zoom: start ? 15 : 2,
      attributionControl: { compact: true },
    })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    map.on('zoom', () => { if (map) zoom = map.getZoom() })
    map.on('moveend', () => {
      if (!map) return
      zoom = map.getZoom()
      clearTimeout(rTimer)
      if (zoom < 13) { areaText = ''; area = {}; return }
      rTimer = setTimeout(describeCenter, 450)
    })
    if (start) describeCenter()
    return () => { clearTimeout(qTimer); clearTimeout(rTimer); map?.remove(); map = undefined }
  })

  async function describeCenter() {
    if (!map) return
    const c = map.getCenter(), id = ++rSeq
    try {
      const a = await reverseGeocode(c.lat, c.lng)
      if (id !== rSeq) return
      area = a
      areaText = [a.address, a.neighborhood, a.city].filter(Boolean).join(', ')
    } catch { if (id === rSeq) { area = {}; areaText = '' } }
  }

  function onQuery() {
    clearTimeout(qTimer)
    if (q.trim().length < 3) { hits = []; searching = false; return }
    searching = true
    const id = ++qSeq
    qTimer = setTimeout(async () => {
      try {
        const c = map?.getCenter()
        const r = await searchAddress(q.trim(), c ? { lat: c.lat, lng: c.lng } : undefined)
        if (id === qSeq) hits = r
      } catch { if (id === qSeq) hits = [] } finally { if (id === qSeq) searching = false }
    }, 500)
  }

  function chooseHit(h: AddressHit) {
    map?.flyTo({ center: [h.lng, h.lat], zoom: 17, duration: 600 })
    if (!name.trim() && h.name) name = h.name
    hits = []; q = h.label
  }

  function useMyLocation() {
    error = ''
    navigator.geolocation.getCurrentPosition(
      (p) => map?.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 17, duration: 600 }),
      () => (error = "Couldn't get your location. Search for an address, or move the map."),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  function confirm() {
    const c = map!.getCenter()
    onconfirm({ name: name.trim(), lat: c.lat, lng: c.lng, address: area.address, city: area.city, country: area.country, category: 'other' })
  }

  function skip() {
    onconfirm({ name: name.trim(), lat: 0, lng: 0, category: 'other' })
  }
</script>

<div class="screen">
  <div class="top">
    <div class="bar"><button class="link" onclick={oncancel}>Cancel</button><h2>Add a place</h2><span></span></div>
    <input class="in" placeholder="Place name" bind:value={name} autocapitalize="words" />
    <div class="searchwrap">
      <input class="in" type="search" placeholder="Find the address or area (optional)" bind:value={q} oninput={onQuery} autocapitalize="off" autocorrect="off" />
      {#if hits.length}
        <ul class="hits">{#each hits as h}<li><button onclick={() => chooseHit(h)}>{h.label}</button></li>{/each}</ul>
      {:else if searching}<p class="hint small">Searching…</p>{/if}
    </div>
  </div>

  <div class="mapbox">
    <div class="map" bind:this={el}></div>
    <svg class="pin" viewBox="0 0 24 34" width="34" height="48" aria-hidden="true"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 34 12 34s12-13.500 12-22.300C24 5.200 18.600 0 12 0z" fill="#f59e0b" stroke="#1f2937" stroke-width="1.500"/><circle cx="12" cy="11.500" r="4.500" fill="#1f2937"/></svg>
    <button class="gps" onclick={useMyLocation} aria-label="Use my location">◎</button>
  </div>

  <div class="bottom">
    {#if error}<p class="hint err">{error}</p>{/if}
    <p class="hint">
      {#if zoom < 12}Zoom in or search an address, then move the map so the pin sits on the spot.
      {:else if areaText}Pin is near <b>{areaText}</b>
      {:else}Move the map so the pin sits on the spot.{/if}
    </p>
    <button class="primary" disabled={!ready} onclick={confirm}>{name.trim() ? 'Use this spot' : 'Enter a name first'}</button>
    <button class="link skip" disabled={!name.trim()} onclick={skip}>Skip location (list only, no map pin)</button>
  </div>
</div>

<style>
  .screen { position: fixed; inset: 0; display: flex; flex-direction: column; background: Canvas; color: CanvasText; padding-top: env(safe-area-inset-top); z-index: 20; }
  .top { padding: 0 1rem 0.5rem; }
  .bar { display: grid; grid-template-columns: 5rem 1fr 5rem; align-items: center; padding: 0.5rem 0; }
  h2 { margin: 0; font-size: 1.05rem; text-align: center; }
  .in { width: 100%; box-sizing: border-box; font: inherit; font-size: 1rem; padding: 0.6rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; margin-top: 0.4rem; }
  .searchwrap { position: relative; }
  .hits { position: absolute; left: 0; right: 0; top: 100%; z-index: 30; margin: 2px 0 0; padding: 0; list-style: none; background: Canvas; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); border-radius: 8px; box-shadow: 0 6px 20px #0004; overflow: hidden; }
  .hits button { all: unset; display: block; width: 100%; box-sizing: border-box; padding: 0.65rem 0.8rem; font-size: 0.9rem; border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent); cursor: pointer; }
  .mapbox { position: relative; flex: 1; min-height: 0; }
  .map { position: absolute; inset: 0; }
  .pin { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -100%); pointer-events: none; filter: drop-shadow(0 2px 3px #0005); }
  .gps { position: absolute; right: 10px; bottom: 14px; width: 44px; height: 44px; border-radius: 50%; border: none; background: Canvas; color: CanvasText; font-size: 1.4rem; box-shadow: 0 2px 8px #0005; }
  .bottom { padding: 0.6rem 1rem calc(0.8rem + env(safe-area-inset-bottom)); display: grid; gap: 0.4rem; }
  .hint { margin: 0; font-size: 0.85rem; opacity: 0.8; } .small { font-size: 0.8rem; margin: 4px 2px; } .err { color: #ef4444; opacity: 1; }
  .primary { font: inherit; font-weight: 700; padding: 0.85rem; border: none; border-radius: 10px; background: #f59e0b; color: #1f2937; }
  .primary:disabled { opacity: 0.45; }
  .link { border: none; background: none; color: #f59e0b; font: inherit; padding: 0.4rem 0; text-align: left; }
  .skip { text-align: center; font-size: 0.85rem; opacity: 0.8; } .skip:disabled { opacity: 0.35; }
</style>
