<script lang="ts">
  import { normTags, SUGGESTED_TAGS } from './tags'
  let { tags = $bindable([]), showSuggestions = true }: { tags: string[]; showSuggestions?: boolean } = $props()
  let draft = $state('')

  function add(raw: string) {
    const next = normTags([...tags, ...raw.split(',')])
    if (next.length !== tags.length) tags = next
    draft = ''
  }
  function remove(t: string) { tags = tags.filter((x) => x !== t) }
  const suggestions = $derived(SUGGESTED_TAGS.filter((s) => !tags.includes(s)).slice(0, 12))
  function onkey(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(draft) }
    else if (e.key === 'Backspace' && !draft && tags.length) tags = tags.slice(0, -1)
  }
</script>

<div class="tags">
  {#each tags as t (t)}<span class="chip">{t}<button type="button" aria-label={`Remove ${t}`} onclick={() => remove(t)}>✕</button></span>{/each}
  <input bind:value={draft} onkeydown={onkey} onblur={() => draft.trim() && add(draft)} placeholder={tags.length ? '' : 'italian, vegetarian, ramen…'} enterkeyhint="done" autocapitalize="off" />
</div>
{#if showSuggestions}
  <div class="sugg">{#each suggestions as s}<button type="button" onclick={() => add(s)}>+ {s}</button>{/each}</div>
{/if}

<style>
  .tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; padding: 0.4rem 0.5rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); }
  .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 4px 2px 10px; border-radius: 999px; background: #f59e0b33; font-size: 0.9rem; }
  .chip button { border: none; background: none; color: inherit; font-size: 0.75rem; padding: 2px 4px; opacity: 0.7; }
  input { flex: 1; min-width: 7rem; border: none !important; background: transparent; color: inherit; font: inherit; font-size: 1rem; padding: 0.2rem !important; outline: none; margin: 0 !important; width: auto !important; display: inline-block !important; }
  .sugg { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .sugg button { font: inherit; font-size: 0.8rem; padding: 2px 9px; border-radius: 999px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; opacity: 0.8; }
</style>
