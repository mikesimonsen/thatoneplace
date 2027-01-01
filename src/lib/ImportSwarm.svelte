<script lang="ts">
  import { importSwarm, parseSwarm, planSwarm, type SwarmData } from './swarm'
  import { resizeImage } from './image'
  import { enrichPlaces } from './geo'

  let data = $state.raw<SwarmData | null>(null)
  let plan = $state.raw<Awaited<ReturnType<typeof planSwarm>> | null>(null)
  let busy = $state('')
  let message = $state('')
  let error = $state('')

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const f = input.files?.[0]
    if (!f) return
    data = null; plan = null; message = ''; error = ''; busy = 'Reading the export…'
    try {
      data = parseSwarm(new Uint8Array(await f.arrayBuffer()))
      plan = await planSwarm(data)
    } catch (err) { error = (err as Error).message }
    finally { busy = ''; input.value = '' }
  }

  async function run() {
    if (!data) return
    busy = 'Importing… keep this screen open.'; error = ''
    try {
      const r = await importSwarm(data, `swarm-${new Date().toISOString().slice(0, 19)}`, resizeImage)
      message = `Imported ${r.visits} check-ins, ${r.newPlaces} new places, ${r.photos} photos.` + (r.badPhotos ? ` ${r.badPhotos} photos couldn't be read.` : '')
      data = null; plan = null
      enrichPlaces(Infinity).catch(() => {}) // city names fill in behind the scenes
    } catch (err) { error = `Import failed, nothing was saved: ${(err as Error).message}` }
    finally { busy = '' }
  }
</script>

<h3>Import from Swarm / Foursquare</h3>
<p class="meta">Choose the zip from Foursquare’s “Download my data”. Only check-ins and photos are read. You’ll see the counts before anything is saved.</p>
<label class="file">Choose Foursquare zip<input type="file" accept=".zip,application/zip" disabled={!!busy} onchange={onFile} /></label>
{#if busy}<p class="meta">{busy}</p>{/if}
{#if data && plan}
  <p><b>{plan.fresh.length}</b> check-ins to add, <b>{plan.newPlaces}</b> new places, <b>{plan.photos}</b> photos.</p>
  <ul class="meta">
    {#if plan.already}<li>{plan.already} already imported (skipped).</li>{/if}
    {#if plan.overlap}<li>{plan.overlap} match a check-in you already have on the same day (skipped). To get Foursquare’s time, note and photos for those, delete the earlier import below first, then choose the zip again.</li>{/if}
    {#if data.noVenue}<li>{data.noVenue} have no venue name (skipped).</li>{/if}
    {#if data.loosePhotos}<li>{data.loosePhotos} photos aren’t tied to a check-in (skipped).</li>{/if}
    <li>The export has no categories, so most places start as “Other”.</li>
    <li>City names are filled in afterwards by sending each place’s map position to the free Photon service, about one a second, while the app is open.</li>
  </ul>
  <button class="primary" disabled={!!busy || !plan.fresh.length} onclick={run}>Import {plan.fresh.length} check-ins</button>
{/if}
{#if message}<p class="ok">{message}</p>{/if}
{#if error}<p class="err">{error}</p>{/if}

<style>
  h3 { margin: 1.6rem 0 0.2rem; }
  .meta { font-size: 0.85rem; opacity: 0.7; margin: 0.2rem 0 0.7rem; }
  ul { padding-left: 1.1rem; }
  button, .file { font: inherit; padding: 0.7rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; box-sizing: border-box; }
  .file { display: block; text-align: center; position: relative; cursor: pointer; }
  .file input { position: absolute; inset: 0; opacity: 0; width: 100%; cursor: pointer; }
  .primary { width: 100%; background: #f59e0b; color: #1f2937; font-weight: 700; border: none; }
  .primary:disabled { opacity: 0.5; }
  .ok { color: #16a34a; } .err { color: #ef4444; }
</style>
