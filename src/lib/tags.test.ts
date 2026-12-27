import { expect, test } from 'vitest'
import { normTags, tagsFromOsm } from './tags'

test('normTags', () => expect(normTags([' Italian ', 'italian', '', 'Dim  Sum'])).toEqual(['italian', 'dim sum']))
test('tagsFromOsm', () => {
  expect(tagsFromOsm({ cuisine: 'italian;pizza', 'diet:vegetarian': 'yes' })).toEqual(['italian', 'pizza', 'vegetarian'])
  expect(tagsFromOsm({ cuisine: 'middle_eastern' })).toEqual(['middle eastern'])
  expect(tagsFromOsm({})).toEqual([])
})
