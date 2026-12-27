<script lang="ts">
  import { parseVisitsCsv, nameSimilarity, geoKey, newBatchId, MATCH_THRESHOLD, type CsvRow } from './csvimport'
  import { searchByName } from './osm'
  import { importEntries, type ImportEntry } from './batches'
  import type { PlaceCandidate } from './types'

  let { onclose }: { onclose: () => void } = $props()

  interface Lookup { key: string; name: string; city: string; country: string; match: PlaceCandidate | null; score: number; use: boolean; failed?: boolean; count: number }

  let stage = $state<'pick' | 'ready' | 'looking' | 'review' | 'done'>('pick')
  let rows = $state<CsvRow[]>([])
  let problems = $state<string[]>([])
  let lookups = $state<Lookup[]>([])
  let progress = $state(0)
  let cancelled = false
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

  async function lookup() {
    stage = 'looking'; cancelled = false; progress = 0
    const uniq = new Map<string, Lookup>()
    for (const r of usable) {
      const key = geoKey(r.name, r.city)
      const l = uniq.get(key)
      if (l) l.count++
      else uniq.set(key, { key, name: r.name, city: r.city, country: r.country, match: null, score: 0, use: false, count: 1 })
    }
    lookups = [...uniq.values()]
    let fails = 0
    for (let i = 0; i < lookups.length && !cancelled; i++) {
      const l = lookups[i]
      try {
        const res = await searchByName(`${l.name} ${l.city} ${l.country}`.replace(/\s+/g, ' ').trim())
        let best: PlaceCandidate | null = null, bestScore = 0
        for (const c of res) {
          let s = nameSimilarity(l.name, c.name)
          if (l.city && c.city && nameSimilarity(l.city, c.city) >= 0.8) s += 0.1
          if (s > bestScore) { best = c; bestScore = s }
        }
        l.match = best; l.score = bestScore; l.use = !!best && bestScore >= MATCH_THRESHOLD
        fails = 0
      } catch {
        l.failed = true
        if (++fails >= 5) { error = 'Place lookup keeps failing (offline?). Try again later.'; cancelled = true }
      }
      progress = i + 1
      await new Promise((r) => setTimeout(r, 120))
    }
    if (cancelled && !error) { stage = 'ready'; return }
    if (error) { stage = 'ready'; return }
    lookups.sort((a, b) => Number(a.use) - Number(b.use) || a.name.localeCompare(b.name))
    stage = 'review'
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

  {:else if stage === 'looking'}
    <p>Looking up places… {progress} / {lookups.length}</p>
    <progress value={progress} max={lookups.length}></progress>
    <button onclick={() => (cancelled = true)}>Cancel</button>

  {:else if stage === 'review'}
    <p><b>{matched}</b> of {lookups.length} places matched. The rest import without a map pin (they still show on the list).</p>
    <ul class="rev">
      {#each lookups as l (l.key)}
        <li class:no={!l.use}>
          <label>
            <input type="checkbox" bind:checked={l.use} disabled={!l.match} />
            <span class="n">{l.name}{l.city ? `, ${l.city}` : ''}{l.count > 1 ? ` ×${l.count}` : ''}</span>
            <span class="m">{#if l.match}→ {l.match.name}{l.match.city ? `, ${l.match.city}` : ''}{:else if l.failed}lookup failed{:else}no match{/if}</span>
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
  .ok { color: #16a34a; } .err { color: #ef4444; }
  details { margin: 0.5rem 0; font-size: 0.85rem; }
</style>
