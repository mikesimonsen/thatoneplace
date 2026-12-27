/** The message sent to a friend: link plus how to install it. */
export function buildShareMessage(url: string): string {
  return [
    'I use thatoneplace to keep a private history of the places I\'ve been (restaurants, hotels, trips) with notes, photos and a map. It has no accounts and your data stays on your own phone.',
    '',
    url,
    '',
    'To install it:',
    '• iPhone: open the link in Safari, tap the Share button, then "Add to Home Screen".',
    '• Android: open the link in Chrome, tap the ⋮ menu, then "Install app".',
    '',
    'Then open it from your home screen. Tap ⚙︎ now and then to back up your data.',
  ].join('\n')
}

/** Root URL of this deployment (works for forks and any path). */
export const appUrl = () => new URL('./', location.href).href

export type ShareResult = 'shared' | 'copied' | 'cancelled'

export async function shareApp(): Promise<ShareResult> {
  const text = buildShareMessage(appUrl())
  if (navigator.share) {
    try { await navigator.share({ title: 'thatoneplace', text }); return 'shared' } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled'
    }
  }
  await navigator.clipboard.writeText(text)
  return 'copied'
}
