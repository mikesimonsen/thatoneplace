<script lang="ts">
  import { parseVisitsCsv, geoKey, newBatchId, type CsvRow } from './csvimport'
  import { choose, cityAnchors, cityKeyOf, isAcceptable, nameVariants, scoreCandidates, type Scored } from './placematch'
  import { checkSearchServices, searchByName, searchNominatim, type CheckResult } from './osm'
  import { FsqError, hasFsqKey, searchFoursquare } from './fsq'
  import { importEntries, type ImportEntry } from './batches'
  import type { PlaceCandidate } from './types'

  let { onclose }: { onclose: () => void } = $props()

  interface Lookup { key: string; name: string; city: string; country: string; all: Scored[]; note?: string; match: PlaceCandidate | null; score: number; use: boolean; failed?: boolean; done?: boolean; count: number }

  let stage = $state<'pick' | 'ready' | 'looking' | 'review' | 'done'>('pick')
  let rows = $state<CsvRow[]>([])
  let problems = $state<string[]>([])
  let lookups = $state<Lookup[]>([])
  let progress = $state(0)
  let cancelled = false
  let status = $state('')
  let gap = 1100
  let summary = $state('')
  let error = $state('')
  let busy = $state(false)

  const usable = $derived(rows.filter((r) => r.dateIso))
  const matched = $derived(lookups.filter((l) => l.use).length)

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const f = input.files?.[0]
    if (!f) return
    error = ''
    const parsed = parseVisitsCsv(await f.text())
    rows = parsed.rows; problems = parsed.problems
    input.value = ''
    if (!rows.length) { error = problems[0] ?? 'No rows found.'; return }
    stage = 'ready'
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

  let lastError = $state('')
  let photonFails = 0
  let used = $state({ foursquare: 0, photon: 0, nominatim: 0 })
  let keyProblem = $state('')
  let checks = $state<CheckResult[] | null>(null)
  let checking = $state(false)

  async function runCheck() {
    checking = true; checks = null
    checks = await checkSearchServices()
    checking = false
  }

  let fsqDisabled = false

  /**
   * One network search. With a Foursquare key it goes first; otherwise (or on failure) Photon, then Nominatim.
   * `only: 'osm'` skips Foursquare. Retries with growing pauses.
   */
  async function searchWithRetry(name: string, l: Lookup, only?: 'osm'): Promise<PlaceCandidate[] | null> {
    const text = `${name} ${l.city} ${l.country}`.replace(/\s+/g, ' ').trim()
    const waits = [2000, 4000, 8000, 15000]
    for (let attempt = 0; ; attempt++) {
      const order: ('fsq' | 'photon' | 'nominatim')[] = photonFails >= 2 ? ['nominatim', 'photon'] : ['photon', 'nominatim']
      if (only !== 'osm' && hasFsqKey() && !fsqDisabled) order.unshift('fsq')
      const errors: string[] = []
      for (const which of order) {
        try {
          let r: PlaceCandidate[]
          if (which === 'fsq') r = await searchFoursquare({ query: name, near: [l.city, l.country].filter(Boolean).join(', ') || undefined, limit: 10 })
          else if (which === 'photon') r = await searchByName(text)
          else r = await searchNominatim(text)
          if (which === 'photon') photonFails = 0
          used[which === 'fsq' ? 'foursquare' : which]++
          return r
        } catch (e) {
          errors.push((e as Error).message)
          if (which === 'photon') photonFails++
          if (e instanceof FsqError && e.fatal) {
            fsqDisabled = true
            keyProblem = `Foursquare said: ${e.message}. Continuing with the free services. Check your key in ⚙︎ → Data.`
          }
        }
      }
      lastError = errors.join(' · ')
      if (cancelled) return null
      if (!navigator.onLine) { status = 'You appear to be offline. Waiting for a connection…'; while (!navigator.onLine && !cancelled) await sleep(1000); continue }
      if (attempt >= waits.length) return null
      gap = Math.min(3000, gap + 400) // slow down for the rest of the run
      status = `The place search isn't answering. Waiting ${waits[attempt] / 1000}s and retrying…`
      await sleep(waits[attempt])
      status = ''
    }
  }

  /** Search for a place under its full name, then alternative names, until something plausible turns up. */
  async function lookupOne(l: Lookup): Promise<boolean> {
    l.all = []; l.failed = false
    const variants = nameVariants(l.name)
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i]
      const res = await searchWithRetry(v, l)
      if (res === null) { if (i === 0) l.failed = true; return !l.failed }
      const scored = scoreCandidates(v, res)
      l.all = [...l.all, ...scored.filter((s) => !l.all.some((x) => x.c.osmId && x.c.osmId === s.c.osmId))]
      if (scored.some(isAcceptable)) break
      if (i < variants.length - 1) await sleep(gap)
    }
    // Second opinion from the free OpenStreetMap services when Foursquare found nothing plausible.
    if (!l.all.some(isAcceptable) && hasFsqKey() && !fsqDisabled) {
      await sleep(gap)
      const res = await searchWithRetry(variants[0], l, 'osm')
      if (res) l.all = [...l.all, ...scoreCandidates(variants[0], res)]
    }
    return true
  }

  /** Decide every match once all lookups are in, using where each city's other places are. */
  function resolve() {
    const bestOf = (l: Lookup) => [...l.all].filter(isAcceptable).sort((a, b) => b.sim - a.sim)[0]
    const anchors = cityAnchors(lookups.map((l) => ({ cityKey: cityKeyOf(l.city, l.country), best: bestOf(l) })))
    for (const l of lookups) {
      if (l.failed) { l.match = null; l.use = false; l.note = undefined; continue }
      const c = choose(l.all, l.city, anchors.get(cityKeyOf(l.city, l.country)))
      l.match = c.match; l.score = c.score; l.use = c.use; l.note = c.note
    }
    lookups.sort((a, b) => Number(a.use) - Number(b.use) || a.name.localeCompare(b.name))
  }

  async function runLookups(todo: Lookup[]) {
    stage = 'looking'; cancelled = false; status = ''; error = ''
    let consecutiveFails = 0
    fsqDisabled = false; keyProblem = ''
    for (const l of todo) {
      if (cancelled) break
      const ok = await lookupOne(l)
      consecutiveFails = ok ? 0 : consecutiveFails + 1
      l.done = true
      progress = lookups.filter((x) => x.done).length
      if (consecutiveFails >= 4) { error = 'The place search is not responding. Your results so far are kept; use "Retry failed lookups" in a minute.'; break }
      await sleep(gap)
    }
    status = ''
    resolve()
    stage = 'review'
  }

  async function lookup() {
    progress = 0; gap = 1100
    const uniq = new Map<string, Lookup>()
    for (const r of usable) {
      const key = geoKey(r.name, r.city)
      const l = uniq.get(key)
      if (l) l.count++
      else uniq.set(key, { key, name: r.name, city: r.city, country: r.country, all: [], match: null, score: 0, use: false, count: 1, done: false })
    }
    lookups = [...uniq.values()]
    await runLookups(lookups)
  }

  async function retryFailed() {
    const todo = lookups.filter((l) => l.failed || !l.done)
    for (const l of todo) { l.failed = false; l.done = false }
    gap = 1500
    await runLookups(todo)
  }

  async function doImport() {
    busy = true; error = ''
    try {
      // snapshot: reactive proxies can't be stored in IndexedDB
      const byKey = new Map($state.snapshot(lookups).map((l) => [l.key, l]))
      const entries: ImportEntry[] = $state.snapshot(usable).map((r) => {
        const l = byKey.get(geoKey(r.name, r.city))
        return { name: r.name, visitedAt: r.dateIso!, note: r.note, companions: [...r.companions], tags: [...r.tags], category: r.category,
          city: r.city, neighborhood: r.neighborhood, country: r.country, place: l?.use ? l.match : null }
      })
      const res = await importEntries(entries, newBatchId())
      summary = `Imported ${res.visits} check-ins at ${res.newPlaces} new places.` + (res.duplicates ? ` ${res.duplicates} same-day duplicates skipped.` : '')
      stage = 'done'
    } catch (e) {
      error = `Import failed: ${(e as Error).message}`
    } finally { busy = false }
  }
</script>

<div class="wrap">
  <div class="bar"><button class="link" onclick={onclose}>‹ Back</button><h2>Import from CSV</h2><span></span></div>

  {#if stage === 'pick'}
    <p class="meta">A CSV with a header row. Columns: <b>name</b>, <b>city</b>, <b>date</b> (required: name and date). Optional: <b>category</b>, <b>cuisine</b> (or tags), <b>neighborhood</b>, <b>country</b>, <b>note</b>, <b>with</b>.<br />
      Dates like <code>2019-03-04</code>, <code>3/4/2019</code>, <code>Mar 4, 2019</code>, <code>March 2019</code> or just <code>2019</code>.</p>
    <p class="meta">Everything you import is tagged as one batch, so you can delete the whole batch later from the Data screen.</p>
    <label class="file">Choose CSV file<input type="file" accept=".csv,text/csv,text/plain" onchange={onFile} /></label>
    {#if error}<p class="err">{error}</p>{/if}

  {:else if stage === 'ready'}
    <p><b>{usable.length}</b> check-ins ready{rows.length !== usable.length ? `, ${rows.length - usable.length} skipped (no usable date)` : ''}.</p>
    {#if problems.length}<details><summary>{problems.length} problem{problems.length > 1 ? 's' : ''}</summary><ul>{#each problems.slice(0, 50) as p}<li>{p}</li>{/each}</ul></details>{/if}
    <p class="meta">Next, each place is looked up on the map (free OpenStreetMap search) to find its location. You'll review the matches before anything is saved.</p>
    {#if error}<p class="err">{error}</p>{/if}
    <button class="primary" disabled={!usable.length} onclick={lookup}>Look up locations</button>
    <button class="plain" disabled={checking} onclick={runCheck}>{checking ? 'Checking…' : 'Test the place search first'}</button>
    {#if checks}
      <ul class="checks">{#each checks as c}<li class:bad={!c.ok}>{c.ok ? '✓' : '✗'} {c.service}: {c.detail}</li>{/each}</ul>
    {/if}

  {:else if stage === 'looking'}
    <p>Looking up places… {progress} / {lookups.length}</p>
    <progress value={progress} max={lookups.length}></progress>
    {#if keyProblem}<p class="err small">{keyProblem}</p>{/if}
    {#if status}<p class="meta">{status}</p>{/if}
    {#if lastError && status}<p class="meta small">Last error: {lastError}</p>{/if}
    <p class="meta">About one place per second, to stay within the free search service's limits. Keep this screen open.</p>
    <button onclick={() => (cancelled = true)}>Stop and review what's found</button>

  {:else if stage === 'review'}
    {#if error}<p class="err">{error}</p>{/if}
    {#if keyProblem}<p class="err small">{keyProblem}</p>{/if}
    {#if used.foursquare}<p class="meta small">Looked up with Foursquare: {used.foursquare} · free OpenStreetMap services: {used.photon + used.nominatim}</p>{/if}
    {#if lastError && lookups.some((l) => l.failed)}<p class="meta small">Last error: {lastError}</p>{/if}
    {#if lookups.some((l) => l.failed || !l.done)}
      <p class="err">{lookups.filter((l) => l.failed || !l.done).length} places couldn't be looked up yet.</p>
      <button onclick={retryFailed}>Retry failed lookups</button>
    {/if}
    <p><b>{matched}</b> of {lookups.length} places matched. The rest import without a map pin (they still show on the list).</p>
    <ul class="rev">
      {#each lookups as l (l.key)}
        <li class:no={!l.use}>
          <label>
            <input type="checkbox" bind:checked={l.use} disabled={!l.match} />
            <span class="n">{l.name}{l.city ? `, ${l.city}` : ''}{l.count > 1 ? ` ×${l.count}` : ''}</span>
            <span class="m">{#if l.match}→ {l.match.name}{l.match.city ? `, ${l.match.city}` : ''}{#if l.note} <em>({l.note})</em>{/if}{:else if l.failed}lookup failed{:else}no match{/if}</span>
          </label>
        </li>
      {/each}
    </ul>
    {#if error}<p class="err">{error}</p>{/if}
    <button class="primary" disabled={busy} onclick={doImport}>{busy ? 'Importing…' : `Import ${usable.length} check-ins`}</button>

  {:else}
    <p class="ok">{summary}</p>
    <p class="meta">To undo: Data screen → Imports → Delete this batch.</p>
    <button class="primary" onclick={onclose}>Done</button>
  {/if}
</div>

<style>
  .wrap { padding: 0 1rem 2rem; }
  .bar { display: grid; grid-template-columns: 5rem 1fr 5rem; align-items: center; padding: 0.6rem 0; }
  h2 { margin: 0; font-size: 1.05rem; text-align: center; }
  .meta { font-size: 0.85rem; opacity: 0.75; } code { font-size: 0.8rem; }
  button, .file { font: inherit; padding: 0.7rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; box-sizing: border-box; }
  .link { border: none; padding: 0.4rem 0; color: #f59e0b; background: none; text-align: left; }
  .primary { width: 100%; margin-top: 1rem; background: #f59e0b; color: #1f2937; font-weight: 700; border: none; }
  .primary:disabled { opacity: 0.5; }
  .file { display: block; text-align: center; position: relative; cursor: pointer; }
  .file input { position: absolute; inset: 0; opacity: 0; width: 100%; cursor: pointer; }
  progress { width: 100%; display: block; margin: 0.5rem 0 1rem; }
  .rev { list-style: none; padding: 0; margin: 0.5rem 0; }
  .rev li { border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent); padding: 0.4rem 0; }
  .rev label { display: grid; grid-template-columns: auto 1fr; column-gap: 0.5rem; align-items: start; }
  .n { font-weight: 600; font-size: 0.95rem; } .m { grid-column: 2; font-size: 0.8rem; opacity: 0.7; }
  .no .m { color: #ef4444; opacity: 0.9; }
  .plain { width: 100%; margin-top: 0.6rem; }
  .checks { list-style: none; padding: 0; margin: 0.6rem 0; font-size: 0.85rem; } .checks .bad { color: #ef4444; }
  .small { font-size: 0.75rem; word-break: break-word; }
  .ok { color: #16a34a; } .err { color: #ef4444; }
  details { margin: 0.5rem 0; font-size: 0.85rem; }
</style>
