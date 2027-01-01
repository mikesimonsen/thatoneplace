<script lang="ts">
  import { liveQuery } from 'dexie'
  import { db } from './db'
  import { listBatches, deleteBatch, type BatchInfo } from './batches'
  import ImportSwarm from './ImportSwarm.svelte'
  import { shareApp } from './share'
  import { counterAvailable, getUsageOptIn, setUsageOptIn } from './usage'
  import { feedbackMode } from './feedback'
  import { clearFsqKey, getFsqKey, setFsqKey, testFsqKey } from './fsq'
  import { buildExport, deliver, exportFilename, getLastExport, importFile, markExported, ImportError } from './backup'

  let { onclose, onimportcsv, onwelcome, onfeedback }: { onclose: () => void; onimportcsv: () => void; onwelcome: () => void; onfeedback: () => void } = $props()
  let batches = $state<BatchInfo[]>([])
  let counts = $state({ places: 0, visits: 0, photos: 0 })
  let usage = $state<string>('')
  let persisted = $state<boolean | null>(null)
  let lastExport = $state(getLastExport())
  let busy = $state(false)
  let message = $state('')
  let error = $state('')

  $effect(() => {
    const sub = liveQuery(async () => ({ places: await db.places.count(), visits: await db.visits.count(), photos: await db.photos.count(), batches: await listBatches() }))
      .subscribe((c) => { counts = c; batches = c.batches })
    navigator.storage?.estimate?.().then((e) => { if (e.usage != null) usage = `${(e.usage / 1048576).toFixed(1)} MB` })
    navigator.storage?.persisted?.().then((p) => (persisted = p))
    return () => sub.unsubscribe()
  })

  const showCounter = counterAvailable()
  let shareUsage = $state(getUsageOptIn())

  let fsqSaved = $state(!!getFsqKey())
  let fsqDraft = $state('')
  let fsqTest = $state<{ ok: boolean; detail: string } | null>(null)
  let fsqBusy = $state(false)

  async function saveFsq() {
    if (!fsqDraft.trim()) return
    setFsqKey(fsqDraft); fsqDraft = ''; fsqSaved = true
    fsqBusy = true; fsqTest = await testFsqKey(); fsqBusy = false
  }
  async function runFsqTest() { fsqBusy = true; fsqTest = null; fsqTest = await testFsqKey(); fsqBusy = false }
  function removeFsq() { clearFsqKey(); fsqSaved = false; fsqTest = null }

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

  const fmtDay = (iso: string) => new Date(iso.slice(0, 16)).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
  const batchWhen = (id: string) => new Date(id.replace(/^(csv|swarm)-/, '') + 'Z').toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

  async function removeBatch(b: BatchInfo) {
    if (!confirm(`Delete all ${b.count} check-ins from this import? Check-ins you added yourself are not affected. This cannot be undone.`)) return
    const n = await deleteBatch(b.id)
    message = `Deleted ${n} imported check-ins.`; error = ''
  }

  async function doShare() {
    error = ''
    try {
      const r = await shareApp()
      if (r === 'copied') message = 'Message copied. Paste it into a text to your friend.'
    } catch (e) { error = `Couldn't share: ${(e as Error).message}` }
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

  <ImportSwarm />

  <h3>Import from CSV</h3>
  <p class="meta">Bring in a list of places and dates (for example, from another app). Each import is a batch you can delete later.</p>
  <button class="wide" onclick={onimportcsv}>Import a CSV…</button>

  {#if batches.length}
    <h3>Imports</h3>
    <ul class="batches">
      {#each batches as b (b.id)}
        <li>
          <div><b>{b.count}</b> check-ins · imported {batchWhen(b.id)}<br /><span class="meta">Dates {fmtDay(b.first)} – {fmtDay(b.last)}</span></div>
          <button class="del" onclick={() => removeBatch(b)}>Delete batch</button>
        </li>
      {/each}
    </ul>
  {/if}

  <h3>Foursquare place search <span class="opt">optional</span></h3>
  <p class="meta">Foursquare knows far more restaurants and bars than the free OpenStreetMap data. If you have your own Foursquare Places API key, paste it here and place searches and imports will use it first. The key is kept only on this phone, is never included in exports, and is sent only to Foursquare. Your search text and location go to Foursquare when it's set. Check Foursquare's terms and free limits for your key.</p>
  {#if fsqSaved}
    <p class="ok">✓ Key saved on this device.</p>
    <div class="row"><button disabled={fsqBusy} onclick={runFsqTest}>{fsqBusy ? 'Testing…' : 'Test key'}</button><button class="del" onclick={removeFsq}>Remove key</button></div>
  {:else}
    <input class="keyin" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste Foursquare API key" bind:value={fsqDraft} />
    <button class="wide" disabled={!fsqDraft.trim() || fsqBusy} onclick={saveFsq}>Save key</button>
  {/if}
  {#if fsqTest}<p class:ok={fsqTest.ok} class:err={!fsqTest.ok}>{fsqTest.ok ? '✓' : '✗'} Foursquare: {fsqTest.detail}</p>{/if}

  <h3>Share this app</h3>
  <p class="meta">Send a friend the link and how to add it to their Home Screen. They get their own private copy; nothing of yours is shared.</p>
  <button class="wide" onclick={doShare}>Share this app…</button>

  {#if feedbackMode() === 'form'}
    <h3>Feedback</h3>
    <p class="meta">Found a bug or want a feature?</p>
    <button class="wide" onclick={onfeedback}>Send feedback…</button>
  {/if}

  {#if showCounter}
    <h3>Usage count</h3>
    <p class="meta">This app has a counter so its maker knows how many people use it. What's measured is a count with basic browser info and country: that a check-in or manual add happened, nothing about which place, when or who.</p>
    <label class="chk"><input type="checkbox" bind:checked={shareUsage} onchange={() => setUsageOptIn(shareUsage)} /> Share app usage counts</label>
  {/if}

  <h3>About</h3>
  <p class="meta">Everything is stored on this device. Nothing is uploaded, and there are no accounts. The only exceptions are the optional usage count and any feedback you choose to send.</p>
  <button class="wide" onclick={onwelcome}>How this works</button>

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
  .wide { width: 100%; }
  .batches { list-style: none; padding: 0; margin: 0.4rem 0; }
  .batches li { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; padding: 0.6rem 0; border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); font-size: 0.9rem; }
  .del { color: #ef4444; border-color: #ef444455; padding: 0.4rem 0.6rem; font-size: 0.85rem; white-space: nowrap; }
  .chk { display: flex; gap: 0.5rem; align-items: center; margin-bottom: 0.6rem; }
  .opt { font-size: 0.7rem; font-weight: 400; opacity: 0.6; margin-left: 6px; }
  .keyin { width: 100%; box-sizing: border-box; font: inherit; padding: 0.7rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; margin-bottom: 0.5rem; }
  .row { display: flex; gap: 0.5rem; } .row button { flex: 1; }
  .ok { color: #16a34a; } .err { color: #ef4444; }
</style>
