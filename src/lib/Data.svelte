<script lang="ts">
  import { liveQuery } from 'dexie'
  import { db } from './db'
  import { buildExport, deliver, exportFilename, getLastExport, importFile, markExported, ImportError } from './backup'

  let { onclose }: { onclose: () => void } = $props()
  let counts = $state({ places: 0, visits: 0, photos: 0 })
  let usage = $state<string>('')
  let persisted = $state<boolean | null>(null)
  let lastExport = $state(getLastExport())
  let busy = $state(false)
  let message = $state('')
  let error = $state('')

  $effect(() => {
    const sub = liveQuery(async () => ({ places: await db.places.count(), visits: await db.visits.count(), photos: await db.photos.count() }))
      .subscribe((c) => (counts = c))
    navigator.storage?.estimate?.().then((e) => { if (e.usage != null) usage = `${(e.usage / 1048576).toFixed(1)} MB` })
    navigator.storage?.persisted?.().then((p) => (persisted = p))
    return () => sub.unsubscribe()
  })

  const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)

  async function doExport() {
    busy = true; message = ''; error = ''
    try {
      const { blob, counts: c } = await buildExport()
      await deliver(blob, exportFilename())
      markExported(); lastExport = getLastExport()
      message = `Exported ${c.visits} check-ins, ${c.places} places, ${c.photos} photos.`
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') error = (e as Error).message
    } finally { busy = false }
  }

  async function doImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    busy = true; message = ''; error = ''
    try {
      const s = await importFile(file)
      message = `Imported ${s.visits} check-ins, ${s.places} places, ${s.photos} photos.` + (s.skippedVisits ? ` ${s.skippedVisits} already here (skipped).` : '')
    } catch (err) {
      error = err instanceof ImportError ? err.message : `Import failed: ${(err as Error).message}`
    } finally { busy = false; input.value = '' }
  }
</script>

<div class="wrap">
  <div class="bar"><button class="link" onclick={onclose}>‹ Back</button><h2>Your data</h2><span></span></div>

  <p class="stat"><b>{counts.visits}</b> check-ins · <b>{counts.places}</b> places · <b>{counts.photos}</b> photos{usage ? ` · ${usage}` : ''}</p>
  <p class="meta">
    {#if lastExport}Last backup: {daysSince(lastExport) === 0 ? 'today' : `${daysSince(lastExport)} days ago`}.{:else}You haven't made a backup yet.{/if}
    {#if persisted === false} Your browser may clear this data if storage runs low, so back up regularly.{/if}
  </p>

  <h3>Back up</h3>
  <p class="meta">One file with everything: check-ins, places, photos, plus a spreadsheet (CSV) and a map file (GeoJSON). Save it to Files / iCloud Drive.</p>
  <button class="primary" disabled={busy || counts.visits === 0} onclick={doExport}>{busy ? 'Working…' : 'Export everything'}</button>

  <h3>Restore</h3>
  <p class="meta">Choose a thatoneplace export (.zip). Check-ins already in the app are skipped, so it's safe to import twice.</p>
  <label class="file">Import a backup<input type="file" accept=".zip,application/zip" disabled={busy} onchange={doImport} /></label>

  {#if message}<p class="ok">{message}</p>{/if}
  {#if error}<p class="err">{error}</p>{/if}
</div>

<style>
  .wrap { padding: 0 1rem 2rem; }
  .bar { display: grid; grid-template-columns: 5rem 1fr 5rem; align-items: center; padding: 0.6rem 0; }
  h2 { margin: 0; font-size: 1.05rem; text-align: center; } h3 { margin: 1.6rem 0 0.2rem; }
  .stat { margin: 0.5rem 0 0; } .meta { font-size: 0.85rem; opacity: 0.7; margin: 0.2rem 0 0.7rem; }
  button, .file { font: inherit; padding: 0.7rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; box-sizing: border-box; }
  .link { border: none; padding: 0.4rem 0; color: #f59e0b; background: none; text-align: left; }
  .primary { width: 100%; background: #f59e0b; color: #1f2937; font-weight: 700; border: none; }
  .primary:disabled { opacity: 0.5; }
  .file { display: block; text-align: center; position: relative; cursor: pointer; }
  .file input { position: absolute; inset: 0; opacity: 0; width: 100%; cursor: pointer; }
  .ok { color: #16a34a; } .err { color: #ef4444; }
</style>
