export type FeedbackKind = 'bug' | 'feature' | 'other'
export const KIND_LABELS: Record<FeedbackKind, string> = { bug: 'Bug', feature: 'Feature request', other: 'Something else' }

const endpoint = (): string => (import.meta.env.VITE_FEEDBACK_URL as string | undefined)?.trim() ?? ''
export const REPO = 'mikesimonsen/thatoneplace'
export const feedbackMode = (): 'form' | 'github' => (/^https:\/\//.test(endpoint()) ? 'form' : 'github')

export interface Feedback { kind: FeedbackKind; message: string; name?: string; contact?: string; device?: string }

export function githubIssueUrl(f: Feedback): string {
  const title = `${KIND_LABELS[f.kind]}: ${f.message.trim().split('\n')[0].slice(0, 70)}`
  const body = `${f.message.trim()}${f.device ? `\n\n---\nDevice: ${f.device}` : ''}`
  const label = f.kind === 'bug' ? 'bug' : f.kind === 'feature' ? 'enhancement' : ''
  return `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}${label ? `&labels=${label}` : ''}`
}

/** Posts to the configured form service. Returns true on success. In GitHub mode the caller opens githubIssueUrl instead. */
export async function sendFeedback(f: Feedback): Promise<void> {
  const res = await fetch(endpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ type: KIND_LABELS[f.kind], message: f.message.trim(), name: f.name || undefined, email: f.contact || undefined, device: f.device }),
  })
  if (!res.ok) throw new Error(`The feedback service returned ${res.status}`)
}
