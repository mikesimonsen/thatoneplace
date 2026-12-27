<script lang="ts">
  let { blob, alt = '' }: { blob: Blob; alt?: string } = $props()
  let url = $derived(URL.createObjectURL(blob))
  $effect(() => { const u = url; return () => URL.revokeObjectURL(u) })
</script>
<img src={url} {alt} loading="lazy" />
<style>img { width: 100%; height: 100%; object-fit: cover; display: block; }</style>
