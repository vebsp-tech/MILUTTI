import { PROVIDER_INFO, type ProviderId } from '@milutti/shared'

/**
 * Команды быстрого переключения в чате (PRO):
 *   /модель openai/gpt-5.4   — по полному идентификатору
 *   /модель gpt-5.4          — у текущего провайдера
 *   /провайдер openai        — провайдер и его модель по умолчанию
 *   /модель                  — показать текущую модель и подсказку
 */
export type ModelCommand =
  | { kind: 'set'; model: string; provider: ProviderId }
  | { kind: 'provider'; provider: ProviderId }
  | { kind: 'help' }

const MODEL_ALIASES = ['модель', 'model', 'модели', 'models']
const PROVIDER_ALIASES = ['провайдер', 'provider']

export function parseModelCommand(
  raw: string,
  currentProvider: ProviderId
): ModelCommand | null {
  const match = /^\/([a-zа-яё-]+)\s*([\s\S]*)$/i.exec(raw.trim())
  if (!match) return null
  const command = match[1]?.toLowerCase() ?? ''
  const arg = (match[2] ?? '').trim()

  if (PROVIDER_ALIASES.includes(command)) {
    if (!arg) return { kind: 'help' }
    const provider = arg.toLowerCase() as ProviderId
    return provider in PROVIDER_INFO ? { kind: 'provider', provider } : null
  }
  if (!MODEL_ALIASES.includes(command)) return null
  if (!arg) return { kind: 'help' }

  const model = arg.includes('/') ? arg : `${currentProvider}/${arg}`
  const slash = model.indexOf('/')
  if (slash <= 0) return null
  const provider = model.slice(0, slash) as ProviderId
  return provider in PROVIDER_INFO ? { kind: 'set', model, provider } : null
}

export function modelCommandHelp(current: string): string {
  return (
    `Текущая модель: ${current}. ` +
    'Переключить: /модель openai/gpt-5.4 или /провайдер openai. ' +
    'Полный каталог моделей грузится кнопкой в Настройках → PRO.'
  )
}
