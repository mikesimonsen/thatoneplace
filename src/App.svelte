<script lang="ts">
  import List from './lib/List.svelte'
  import CheckIn from './lib/CheckIn.svelte'
  import Detail from './lib/Detail.svelte'
  import { requestPersistence } from './lib/db'

  let view = $state<{ name: 'list' } | { name: 'checkin' } | { name: 'detail'; id: string }>({ name: 'list' })
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true
    || matchMedia('(display-mode: standalone)').matches
  const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent)

  $effect(() => { requestPersistence() })
</script>

<main>
  {#if view.name === 'list'}
    <header><h1>thatoneplace</h1></header>
    {#if isIos && !standalone}
      <p class="banner">Using this in Safari? Add it to your Home Screen (Share → Add to Home Screen) and record check-ins only in that app — it keeps its own separate storage.</p>
    {/if}
    <List onopen={(id) => (view = { name: 'detail', id })} />
    <button class="fab" onclick={() => (view = { name: 'checkin' })}>＋ Check in</button>
  {:else if view.name === 'checkin'}
    <CheckIn ondone={() => (view = { name: 'list' })} oncancel={() => (view = { name: 'list' })} />
  {:else}
    <Detail id={view.id} onclose={() => (view = { name: 'list' })} />
  {/if}
</main>

<style>
  main { padding-top: env(safe-area-inset-top); padding-bottom: 6rem; max-width: 640px; margin: 0 auto; }
  header { padding: 0.8rem 1rem 0.4rem; } h1 { margin: 0; font-size: 1.3rem; }
  .banner { margin: 0.5rem 1rem; padding: 0.6rem 0.8rem; font-size: 0.85rem; border-radius: 8px; background: #f59e0b22; }
  .fab { position: fixed; bottom: calc(1rem + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%);
    padding: 0.9rem 1.6rem; border: none; border-radius: 999px; background: #f59e0b; color: #1f2937; font: inherit; font-weight: 700; box-shadow: 0 4px 14px #0004; }
</style>
