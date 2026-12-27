<script lang="ts">
  import { counterAvailable, getUsageOptIn, setUsageOptIn } from './usage'
  let { onclose, installHelp = false }: { onclose: () => void; installHelp?: boolean } = $props()
  const showCounter = counterAvailable()
  let share = $state(getUsageOptIn())
  function close() { if (showCounter) setUsageOptIn(share); onclose() }
</script>

<div class="overlay" role="dialog" aria-modal="true" aria-label="Welcome">
  <div class="card">
    <h1>Welcome to thatoneplace</h1>
    <p class="lead">A private history of the places you've been, so you can find "that place we went to" years later.</p>
    <ul>
      <li><b>Your data stays on this phone.</b> There are no accounts and nothing is uploaded. No feed, friends or points.</li>
      <li><b>Check in</b> at a place, or add one yourself on a map. Add who you were with, notes, tags and photos. You can backdate too.</li>
      <li><b>Find things later</b> with the list, the map, or search (⌕). Try vague clues like "dinner with Sam in summer 2019".</li>
      <li><b>Back up now and then.</b> Tap ⚙︎ then Export everything and save the file to iCloud Drive or Files. That's also how you move to a new phone.</li>
      <li>Looking up places sends your search text and approximate location to free OpenStreetMap-based services.</li>
    </ul>
    {#if installHelp}
      <p class="install"><b>Install it:</b> tap the Share button in Safari, then "Add to Home Screen", and open it from the new icon. The installed app keeps its own separate storage, so record check-ins only there.</p>
    {/if}
    {#if showCounter}
      <div class="counter">
        <p>You can share this app with anyone. It has a counter built so I know how many people are using it. What's measured is a count with basic browser info and country.</p>
        <label><input type="checkbox" bind:checked={share} /> Share app usage counts</label>
      </div>
    {/if}
    <button class="primary" onclick={close}>Get started</button>
  </div>
</div>

<style>
  .overlay { position: fixed; inset: 0; z-index: 50; background: #000a; display: flex; align-items: flex-end; justify-content: center; }
  .card { background: Canvas; color: CanvasText; width: 100%; max-width: 560px; max-height: 92vh; overflow-y: auto; box-sizing: border-box;
    border-radius: 18px 18px 0 0; padding: 1.4rem 1.3rem calc(1.2rem + env(safe-area-inset-bottom)); }
  h1 { margin: 0 0 0.4rem; font-size: 1.4rem; } .lead { margin: 0 0 0.8rem; opacity: 0.8; }
  ul { padding-left: 1.1rem; margin: 0.5rem 0; line-height: 1.45; font-size: 0.95rem; } li { margin-bottom: 0.55rem; }
  .counter { font-size: 0.9rem; padding: 0.6rem 0.8rem; border-radius: 10px; background: color-mix(in srgb, currentColor 8%, transparent); margin-top: 0.6rem; }
  .counter p { margin: 0 0 0.5rem; } .counter label { display: flex; gap: 0.5rem; align-items: center; font-weight: 600; }
  .install { font-size: 0.9rem; padding: 0.6rem 0.8rem; border-radius: 10px; background: #f59e0b22; }
  .primary { width: 100%; margin-top: 0.8rem; font: inherit; font-weight: 700; padding: 0.85rem; border: none; border-radius: 10px; background: #f59e0b; color: #1f2937; }
</style>
