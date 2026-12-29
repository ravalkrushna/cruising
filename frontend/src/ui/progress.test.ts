import { expect, test } from 'bun:test'
import { kept } from './progress'

// There is no localStorage here, as in a browser that refuses it.
test('a choice holds for the visit where nothing may be stored', () => {
  const choice = kept('cruising.test', ['a', 'b'], 'a')
  expect(choice.get()).toBe('a')
  choice.set('b')
  expect(choice.get()).toBe('b')
})
