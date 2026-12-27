<script lang="ts">
  import { feedbackMode, githubIssueUrl, KIND_LABELS, sendFeedback, type FeedbackKind } from './feedback'

  let { onclose }: { onclose: () => void } = $props()
  const mode = feedbackMode()
  let kind = $state<FeedbackKind>('bug')
  let message = $state('')
  let name = $state('')
  let contact = $state('')
  let device = $state(true)
  let busy = $state(false)
  let sent = $state(false)
  let error = $state('')

  async function submit() {
    if (!message.trim()) return
    const f = { kind, message, name: name.trim(), contact: contact.trim(), device: device ? navigator.userAgent : undefined }
    if (mode === 'github') { window.open(githubIssueUrl(f), '_blank', 'noopener'); sent = true; return }
    busy = true; error = ''
    try { await sendFeedback(f); sent = true } catch (e) { error = `Couldn't send: ${(e as Error).message}. Your text is still here, try again.` }
    busy = false
  }
</script>

<div class="page">
  <header><button class="back" onclick={onclose}>‹ Back</button><h2>Send feedback</h2><span></span></header>
  {#if sent}
    <p class="ok">{mode === 'github' ? 'A GitHub page opened with your note filled in. Tap "Submit new issue" there to send it.' : 'Thanks, it was sent.'}</p>
    <button class="primary" onclick={onclose}>Done</button>
  {:else}
    <p class="meta">Found a bug or want a feature? Tell me.</p>
    <div class="kinds">{#each Object.entries(KIND_LABELS) as [k, label]}<button class:on={kind === k} onclick={() => (kind = k as FeedbackKind)}>{label}</button>{/each}</div>
    <textarea rows="6" placeholder={kind === 'bug' ? 'What happened, and what did you expect?' : 'What would you like it to do?'} bind:value={message}></textarea>
    {#if mode === 'form'}
      <p class="meta small reply">Want a reply? Since there are no accounts, add your name and email. Both are optional, and they're used only to answer you.</p>
      <input type="text" placeholder="Your name (optional)" autocomplete="name" bind:value={name} />
      <input type="email" placeholder="Your email (optional)" autocomplete="email" bind:value={contact} />
    {/if}
    <label class="chk"><input type="checkbox" bind:checked={device} /> Include my browser and device type</label>
    <p class="meta small">{mode === 'github' ? 'This opens a public GitHub issue (you need a GitHub account to submit it). Don\'t include private details.' : 'Only what you type here is sent. Nothing from your check-ins is included.'}</p>
    {#if error}<p class="err">{error}</p>{/if}
    <button class="primary" disabled={!message.trim() || busy} onclick={submit}>{busy ? 'Sending…' : mode === 'github' ? 'Continue to GitHub' : 'Send'}</button>
  {/if}
</div>

<style>
  .page { padding: 1rem; max-width: 560px; margin: 0 auto; }
  header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; margin-bottom: 0.8rem; } h2 { margin: 0; font-size: 1.1rem; }
  .back { justify-self: start; background: none; border: none; font: inherit; color: #f59e0b; padding: 0; }
  .kinds { display: flex; gap: 0.4rem; margin: 0.6rem 0; }
  .kinds button { flex: 1; font: inherit; font-size: 0.85rem; padding: 0.5rem 0.3rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; }
  .kinds button.on { background: #f59e0b; border-color: #f59e0b; color: #1f2937; font-weight: 700; }
  textarea, input[type='email'], input[type='text'] { width: 100%; box-sizing: border-box; font: inherit; padding: 0.7rem; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; margin-bottom: 0.6rem; }
  .chk { display: flex; gap: 0.5rem; align-items: center; font-size: 0.9rem; margin-bottom: 0.4rem; }
  .reply { margin: 0.2rem 0 0.5rem; }
  .meta { opacity: 0.75; } .small { font-size: 0.78rem; } .ok { color: #16a34a; } .err { color: #ef4444; }
  .primary { width: 100%; margin-top: 0.6rem; font: inherit; font-weight: 700; padding: 0.85rem; border: none; border-radius: 10px; background: #f59e0b; color: #1f2937; }
  .primary:disabled { opacity: 0.5; }
</style>
