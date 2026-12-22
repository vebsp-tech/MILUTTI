import {
  BILLING_MARKUP,
  IMAGE_MODELS,
  VIDEO_MODELS,
  type VideoQuality
} from '@milutti/shared'

/**
 * Команды генерации медиа прямо в чате:
 *   /картинка [модель=...] [размер=...] [кол-во=...] описание
 *   /видео [модель=...] [качество=...] [длительность=...] [ориентация=...] сцена
 *
 * Параметры можно писать в любом порядке, по-русски или по-английски.
 * Всё, что не похоже на `ключ=значение`, считается описанием.
 */
export type MediaCommand =
  | {
      kind: 'image'
      prompt: string
      model: string
      size: string
      count: number
      cost: number
    }
  | {
      kind: 'video'
      prompt: string
      model: string
      size: string
      duration: number
      aspectRatio: string
      generateAudio: boolean
      cost: number
    }

const IMAGE_ALIASES = ['картинка', 'картинки', 'image', 'img']
const VIDEO_ALIASES = ['видео', 'video']

const OPTIONS: Record<string, string[]> = {
  model: ['модель', 'model'],
  size: ['размер', 'size'],
  count: ['кол-во', 'количество', 'count', 'n'],
  quality: ['качество', 'quality'],
  duration: ['длительность', 'duration', 'сек'],
  orientation: ['ориентация', 'orientation'],
  audio: ['звук', 'аудио', 'audio', 'sound']
}

function normalizedKey(token: string): string | null {
  const key = token.split('=')[0]?.trim().toLowerCase()
  if (!key) return null
  for (const [name, aliases] of Object.entries(OPTIONS)) {
    if (aliases.includes(key)) return name
  }
  return null
}

function intOption(value: string | undefined, fallback: number, min: number, max: number): number {
  if (!value) return fallback
  const parsed = Number(value.trim())
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(Math.max(Math.round(parsed), min), max)
}

/** Для произвольного WxH выбираем ближайшее качество — так считаем цену. */
function costQuality(size: string, prices: Partial<Record<VideoQuality, number>>): VideoQuality {
  if (size in prices) return size as VideoQuality
  const height = Number(/^\d+[x×](\d+)$/i.exec(size)?.[1] ?? 0)
  if (height >= 2160 && prices['4K']) return '4K'
  if (height >= 1080 && prices['1080p']) return '1080p'
  if (height >= 720 && prices['720p']) return '720p'
  if (height >= 480 && prices['480p']) return '480p'
  return (Object.keys(prices) as VideoQuality[])[0] ?? '720p'
}

/** Разбирает строку ввода. Возвращает null, если это не команда генерации. */
export function parseMediaCommand(raw: string): MediaCommand | null {
  const text = raw.trim()
  const first = /^\/([^\s]+)/.exec(text)
  if (!first) return null
  const command = first[1]?.toLowerCase() ?? ''
  if (!IMAGE_ALIASES.includes(command) && !VIDEO_ALIASES.includes(command)) return null

  const args = text.slice(first[0].length).trim()
  const values: Record<string, string> = {}
  const promptParts: string[] = []
  for (const token of args.split(/\s+/)) {
    if (!token) continue
    const eq = token.indexOf('=')
    if (eq > 0) {
      const name = normalizedKey(token.slice(0, eq))
      if (name) {
        values[name] = token.slice(eq + 1)
        continue
      }
    }
    promptParts.push(token)
  }
  const prompt = promptParts.join(' ').trim()

  if (IMAGE_ALIASES.includes(command)) {
    const model = IMAGE_MODELS.find((m) => m.id === values.model)?.id ?? IMAGE_MODELS[0]?.id ?? ''
    const size = values.size ?? '1024x1024'
    const count = intOption(values.count, 1, 1, 4)
    const price = IMAGE_MODELS.find((m) => m.id === model)?.imagePrice
    const cost = price ? Math.ceil(price * count * BILLING_MARKUP) : 0
    return { kind: 'image', prompt, model, size, count, cost }
  }

  const modelInfo = VIDEO_MODELS.find((m) => m.id === values.model) ?? VIDEO_MODELS[0]
  const model = modelInfo?.id ?? ''
  const qualities = Object.keys(modelInfo?.prices ?? {}) as VideoQuality[]
  const requested = values.quality ?? values.size ?? '720p'
  const isCustom = /^\d+[x×]\d+$/i.test(requested)
  // Точный размер принимают только модели со списком размеров.
  const size = isCustom
    ? (modelInfo?.sizes?.includes(requested.replace('×', 'x')) ? requested.replace('×', 'x') : (qualities[0] ?? '720p'))
    : (qualities.includes(requested as VideoQuality) ? requested : (qualities[0] ?? '720p'))
  const duration = intOption(values.duration, 4, 1, 20)
  const aspectRatio = values.orientation ?? '16:9'
  const audio = String(values.audio ?? '').trim().toLowerCase()
  const generateAudio = !['нет', 'не', 'выкл', 'выключить', 'off', 'false', '0'].includes(audio)
  const prices = VIDEO_MODELS.find((m) => m.id === model)?.prices ?? {}
  const price = prices[costQuality(size, prices)] ?? Object.values(prices)[0]
  const cost = price ? Math.ceil(price * duration * BILLING_MARKUP) : 0
  return { kind: 'video', prompt, model, size, duration, aspectRatio, generateAudio, cost }
}

/** Подсказка по синтаксису — показываем при пустом описании. */
export const MEDIA_COMMAND_HELP =
  'Формат: /картинка [модель=…] [размер=…] [кол-во=…] описание · ' +
  '/видео [модель=…] [качество=… или размер=1920x1080] [длительность=…] [ориентация=…] сцена. ' +
  'Точный размер доступен только у моделей с поддержкой размеров — иначе бери качество. ' +
  'Если провайдер ругается на звук, добавь звук=нет. ' +
  'Две приложенные картинки станут первым и последним кадром (только у моделей с поддержкой кадров).'
