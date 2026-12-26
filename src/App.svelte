<script lang="ts">
  let online = $state(navigator.onLine)
  $effect(() => {
    const up = () => (online = true)
    const down = () => (online = false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  })
</script>

<main>
  <h1>thatoneplace</h1>
  <p>Your places, your data.</p>
  <p class="status">{online ? 'Online' : 'Offline — still works'}</p>
</main>

<style>
  main { padding: env(safe-area-inset-top) 1.5rem 2rem; text-align: center; }
  h1 { margin-top: 20vh; }
  .status { opacity: 0.6; font-size: 0.9rem; }
</style>
