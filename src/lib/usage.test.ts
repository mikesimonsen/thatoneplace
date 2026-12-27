import { expect, test } from 'vitest'
import { buildPingUrl } from './usage'

test('buildPingUrl carries only the event name', () => {
  const u = buildPingUrl('https://x.goatcounter.com/count', 'manual_add')
  expect(u).toBe('https://x.goatcounter.com/count?p=%2Fevent%2Fmanual_add&t=manual_add&e=1')
  expect(buildPingUrl('https://c.example/p?k=1', 'checkin')).toContain('?k=1&p=')
})
