import { expect, test } from 'vitest'
import { buildShareMessage } from './share'

test('message contains the url and both install paths', () => {
  const m = buildShareMessage('https://example.com/app/')
  expect(m).toContain('https://example.com/app/')
  expect(m).toMatch(/Safari/)
  expect(m).toMatch(/Add to Home Screen/)
  expect(m).toMatch(/Android/)
})
