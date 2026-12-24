import type { CSSProperties } from 'react'
import type { SessionAttachment } from '@milutti/shared'
import type { Palette } from './theme'

export function modelShortLabel(model: string | undefined): string {
  if (!model) return ''
  const slash = model.indexOf('/')
  return slash >= 0 ? model.slice(slash + 1) : model
}

export function isFreeModel(model: string): boolean {
  return model.endsWith(':free')
}

/**
 * Семейство ОС в рендерере: process.platform тут недоступен, поэтому
 * опираемся на userAgent (в Electron он содержит Mac / Windows / Linux).
 */
export function osFamily(): 'mac' | 'windows' | 'linux' {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  if (/Mac|iPhone|iPad/i.test(ua)) return 'mac'
  if (/Windows/i.test(ua)) return 'windows'
  return 'linux'
}

/** Подпись чекбокса автозапуска в соответствии с текущей ОС. */
export function startupLabel(): string {
  switch (osFamily()) {
    case 'mac': return 'Запускать при входе в macOS'
    case 'windows': return 'Запускать при включении Windows'
    default: return 'Запускать при входе в систему'
  }
}

/** Форматирует остаток баланса в рублях. */
export function formatBalance(value: number): string {
  return `${value.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽`
}

export function formatRelativeTime(iso: string | undefined, now: number): string {
  if (!iso) return ''
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return ''
  const diff = Math.max(0, now - ts)
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `${hours} ч`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} дн`
  return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

export function freeOptionStyle(c: Palette): CSSProperties {
  return {
    background: c.bg === '#ffffff' ? '#eaf7ee' : '#1e2a1e',
    color: c.bg === '#ffffff' ? '#1b5e20' : '#a5d6a7'
  }
}

export function parseRawToolJson(content: string): { tool: string } | null {
  let text = content.trim()
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text)
  if (fence) text = fence[1].trim()
  if (!text.startsWith('{')) return null
  try {
    const obj = JSON.parse(text) as { name?: unknown; arguments?: unknown; parameters?: unknown }
    if (typeof obj.name !== 'string' || !obj.name) return null
    if (!('arguments' in obj) && !('parameters' in obj)) return null
    if (typeof obj.arguments !== 'object' && typeof obj.parameters !== 'object') return null
    return { tool: obj.name }
  } catch {
    return null
  }
}

export function formatMessageTime(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  if (sameDay) return `Сегодня в ${time}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return `Вчера в ${time}`
  return `${d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' })}, ${time}`
}

export function hexToRgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime'
}

/**
 * MIME вложения. data: URL разбираем как раньше; для http(s), file://, blob:
 * и голых путей смотрим расширение имени файла или самого URI — иначе
 * картинка с обычной ссылкой рендерилась серой плашкой «ФАЙЛ».
 */
export function attachmentMime(uri: string, name?: string): string {
  const data = /^data:([^;,]*)/.exec(uri)
  if (data?.[1]) return data[1].toLowerCase()
  const cleanUri = uri.split(/[?#]/)[0] ?? uri
  const hint = name && /\.[a-z0-9]{1,6}$/i.test(name) ? name : cleanUri
  const ext = /\.([a-z0-9]{1,6})$/i.exec(hint)?.[1]?.toLowerCase()
  return ext ? (MIME_BY_EXT[ext] ?? '') : ''
}

export function isImageMime(mime: string): boolean {
  return mime.startsWith('image/')
}

export function mimeLabel(uri: string, name?: string): string {
  if (name && /\.[a-z0-9]{1,6}$/i.test(name)) {
    const ext = name.split('.').pop() ?? ''
    if (ext) return ext.toUpperCase()
  }
  const mime = attachmentMime(uri)
  const slash = mime.indexOf('/')
  if (slash > 0) return mime.slice(slash + 1).toUpperCase()
  return 'ФАЙЛ'
}

export function attachmentKey(a: SessionAttachment, i: number): string {
  return `${i}-${a.name ?? ''}`
}
