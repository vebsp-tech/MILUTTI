/** Запоминает последний выбранный чат, чтобы перезагрузка окна или повторное открытие проекта не сбрасывали его на первый. */

const PREFIX = 'milutti:lastChat:'
const PROJECT_KEY = 'milutti:lastProject'

export function rememberLastChat(projectId: string | null, chatId: string): void {
  try {
    localStorage.setItem(PREFIX + (projectId ?? 'all'), chatId)
  } catch {
    // Хранилище может быть недоступно — не мешаем работе приложения.
  }
}

export function recallLastChat(projectId: string | null): string | null {
  try {
    return localStorage.getItem(PREFIX + (projectId ?? 'all'))
  } catch {
    return null
  }
}

/** Запоминает активный проект, чтобы перезагрузка окна не сбрасывала его на «все проекты». */
export function rememberActiveProject(projectId: string | null): void {
  try {
    localStorage.setItem(PROJECT_KEY, projectId ?? '')
  } catch {
    // Хранилище может быть недоступно — не мешаем работе приложения.
  }
}

export function recallActiveProject(): string | null {
  try {
    const value = localStorage.getItem(PROJECT_KEY)
    return value === null || value === '' ? null : value
  } catch {
    return null
  }
}
