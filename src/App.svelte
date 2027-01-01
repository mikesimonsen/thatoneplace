<script lang="ts">
  import List from './lib/List.svelte'
  import MapView from './lib/MapView.svelte'
  import CheckIn from './lib/CheckIn.svelte'
  import Detail from './lib/Detail.svelte'
  import Data from './lib/Data.svelte'
  import Search from './lib/Search.svelte'
  import Welcome from './lib/Welcome.svelte'
  import { enrichPlaces } from './lib/geo'
  import ImportCsv from './lib/ImportCsv.svelte'
  import Feedback from './lib/Feedback.svelte'
  import { db, requestPersistence } from './lib/db'

  type Tab = 'list' | 'map'
  let tab = $state<Tab>('list')
  let view = $state<{ name: 'tabs' } | { name: 'checkin' } | { name: 'detail'; id: string } | { name: 'data' } | { name: 'csv' } | { name: 'search' } | { name: 'feedback' }>({ name: 'tabs' })
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true
    || matchMedia('(display-mode: standalone)').matches
  const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent)

  const WELCOME_KEY = 'thatoneplace.welcomed'
  let showWelcome = $state(localStorage.getItem(WELCOME_KEY) == null)
  function closeWelcome() { localStorage.setItem(WELCOME_KEY, new Date().toISOString()); showWelcome = false }

  $effect(() => { requestPersistence(); enrichPlaces(1000).catch(() => {}) })

  async function openPlace(placeId: string) {
    const vs = await db.visits.where('placeId').equals(placeId).sortBy('visitedAt')
    const latest = vs[vs.length - 1]
    if (latest) view = { name: 'detail', id: latest.id }
  }
</script>

{#if showWelcome}<Welcome onclose={closeWelcome} installHelp={isIos && !standalone} />{/if}

<main>
  {#if view.name === 'tabs'}
    <header>
      <h1>thatoneplace</h1>
      <button class="gear" aria-label="Search" onclick={() => (view = { name: 'search' })}>⌕</button>
      <button class="gear2" aria-label="Your data" onclick={() => (view = { name: 'data' })}>⚙︎</button>
      <nav>
        <button class:on={tab === 'list'} onclick={() => (tab = 'list')}>List</button>
        <button class:on={tab === 'map'} onclick={() => (tab = 'map')}>Map</button>
      </nav>
    </header>
    {#if tab === 'list'}
      {#if isIos && !standalone}
        <p class="banner">Using this in Safari? Add it to your Home Screen (Share → Add to Home Screen) and record check-ins only in that app — it keeps its own separate storage.</p>
      {/if}
      <List onopen={(id) => (view = { name: 'detail', id })} />
    {:else}
      <MapView onopenplace={openPlace} />
    {/if}
    {#if tab === 'list'}<button class="fab" onclick={() => (view = { name: 'checkin' })}>＋ Check in</button>{/if}
  {:else if view.name === 'checkin'}
    <CheckIn ondone={() => (view = { name: 'tabs' })} oncancel={() => (view = { name: 'tabs' })} />
  {:else if view.name === 'search'}
    <Search onopen={(id) => (view = { name: 'detail', id })} onclose={() => (view = { name: 'tabs' })} />
  {:else if view.name === 'data'}
    <Data onwelcome={() => (showWelcome = true)} onclose={() => (view = { name: 'tabs' })} onimportcsv={() => (view = { name: 'csv' })} onfeedback={() => (view = { name: 'feedback' })} />
  {:else if view.name === 'csv'}
    <ImportCsv onclose={() => (view = { name: 'data' })} />
  {:else if view.name === 'feedback'}
    <Feedback onclose={() => (view = { name: 'data' })} />
  {:else}
    <Detail id={view.id} onclose={() => (view = { name: 'tabs' })} />
  {/if}
</main>

<style>
  main { padding-top: env(safe-area-inset-top); padding-bottom: 6rem; max-width: 640px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; padding: 0.7rem 1rem 0.4rem; height: 2.1rem; }
  h1 { margin: 0; font-size: 1.2rem; }
  .gear, .gear2 { font-size: 1.3rem; border: none; background: none; color: inherit; opacity: 0.75; padding: 0 0.4rem; }
  .gear { margin-left: auto; }
  .gear2 { margin-right: 0.4rem; }
  nav { display: flex; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); border-radius: 8px; overflow: hidden; }
  nav button { font: inherit; font-size: 0.9rem; padding: 0.3rem 0.9rem; border: none; background: transparent; color: inherit; }
  nav button.on { background: #f59e0b; color: #1f2937; font-weight: 700; }
  .banner { margin: 0.5rem 1rem; padding: 0.6rem 0.8rem; font-size: 0.85rem; border-radius: 8px; background: #f59e0b22; }
  .fab { position: fixed; bottom: calc(1rem + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%);
    padding: 0.9rem 1.6rem; border: none; border-radius: 999px; background: #f59e0b; color: #1f2937; font: inherit; font-weight: 700; box-shadow: 0 4px 14px #0004; }
</style>
