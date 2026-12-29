/**
 * Порядок проектов и чатов в боковой панели. Сохраняется локально, чтобы
 * перетаскивание переживало перезапуск окна; новые элементы идут сверху.
 */

export const PROJECT_ORDER_KEY = 'milutti:order:projects'
const CHAT_ORDER_PREFIX = 'milutti:order:chats:'

export function chatOrderKey(projectId: string | null): string {
  return `${CHAT_ORDER_PREFIX}${projectId ?? 'all'}`
}

export function recallOrder(key: string): string[] {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

export function rememberOrder(key: string, ids: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    // Хранилище может быть недоступно — не мешаем работе приложения.
  }
}

/** Применяет сохранённый порядок; элементы, которых в нём нет, идут сверху. */
export function applySavedOrder<T extends { id: string }>(items: T[], saved: string[]): T[] {
  if (saved.length === 0) return items
  const position = new Map(saved.map((id, index) => [id, index]))
  const known: T[] = []
  const fresh: T[] = []
  for (const item of items) {
    if (position.has(item.id)) known.push(item)
    else fresh.push(item)
  }
  known.sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0))
  return [...fresh, ...known]
}

/** Переставляет элемент перед или после целевого. */
export function moveItem<T extends { id: string }>(
  items: T[],
  fromId: string,
  toId: string,
  after: boolean
): T[] {
  if (fromId === toId) return items
  const from = items.findIndex((item) => item.id === fromId)
  if (from < 0) return items
  const next = [...items]
  const [moved] = next.splice(from, 1)
  const target = next.findIndex((item) => item.id === toId)
  if (target < 0) return items
  next.splice(target + (after ? 1 : 0), 0, moved)
  return next
}

/** Перетаскивание в пустую область списка — элемент уходит в конец. */
export function appendItem<T extends { id: string }>(items: T[], id: string): T[] {
  const from = items.findIndex((item) => item.id === id)
  if (from < 0 || from === items.length - 1) return items
  const next = [...items]
  const [moved] = next.splice(from, 1)
  next.push(moved)
  return next
}
