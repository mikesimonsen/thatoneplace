import { expect, test } from 'vitest'
import { githubIssueUrl } from './feedback'

test('githubIssueUrl prefills title, body and label', () => {
  const u = githubIssueUrl({ kind: 'bug', message: 'Map is blank\nafter zoom', device: 'iPhone' })
  expect(u).toContain('github.com/mikesimonsen/thatoneplace/issues/new?')
  expect(decodeURIComponent(u)).toContain('title=Bug: Map is blank&')
  expect(decodeURIComponent(u)).toContain('after zoom')
  expect(u).toContain('labels=bug')
})
