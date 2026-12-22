/** Лёгкая метаинформация о медиа из чата: сами файлы лежат в userData/media. */
export interface StoredMediaMessage {
  key: string
  role: 'user' | 'assistant' | 'system'
  content: string
  ts: number
  attachments: Array<{ name?: string; path: string }>
}

const STORAGE_KEY = 'milutti-media-messages'

export type MediaStore = Record<string, StoredMediaMessage[]>

export function loadStoredMedia(): MediaStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as MediaStore
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function saveStoredMedia(store: MediaStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    /* переполнение localStorage не должно ломать генерацию */
  }
}
