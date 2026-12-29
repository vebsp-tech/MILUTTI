import { describe, expect, it } from 'vitest'
import {
  appendItem,
  applySavedOrder,
  chatOrderKey,
  moveItem,
  PROJECT_ORDER_KEY
} from '../apps/desktop/src/renderer/src/lib/listOrder'

const items = [
  { id: 'a', name: 'A' },
  { id: 'b', name: 'B' },
  { id: 'c', name: 'C' }
]

describe('порядок списков боковой панели', () => {
  it('ключа storage разделены по проектам', () => {
    expect(PROJECT_ORDER_KEY).toBe('milutti:order:projects')
    expect(chatOrderKey(null)).not.toBe(chatOrderKey('project-1'))
  })

  it('сохранённый порядок применяется, новые элементы поднимаются наверх', () => {
    expect(applySavedOrder(items, ['c', 'a', 'b']).map((x) => x.id)).toEqual(['c', 'a', 'b'])
    expect(
      applySavedOrder([...items, { id: 'new', name: 'New' }], ['c', 'a', 'b']).map((x) => x.id)
    ).toEqual(['new', 'c', 'a', 'b'])
    expect(applySavedOrder(items, []).map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })

  it('перетаскивание вставляет элемент до или после цели', () => {
    expect(moveItem(items, 'a', 'c', false).map((x) => x.id)).toEqual(['b', 'a', 'c'])
    expect(moveItem(items, 'c', 'a', true).map((x) => x.id)).toEqual(['a', 'c', 'b'])
    expect(moveItem(items, 'a', 'a', false)).toBe(items)
    expect(moveItem(items, 'нет', 'a', false)).toBe(items)
  })

  it('бросание в пустую область уносит элемент в конец', () => {
    expect(appendItem(items, 'a').map((x) => x.id)).toEqual(['b', 'c', 'a'])
    expect(appendItem(items, 'c')).toBe(items)
  })
})
