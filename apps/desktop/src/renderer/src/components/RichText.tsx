import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { IpcApi } from '@milutti/shared'
import type { Palette } from '../lib/theme'

// Не захватываем группы: String.split() вернёт их отдельными кусками,
// и alt/src полезли бы в ленту лишним текстом под картинкой.
// Жадные [^\]]* / [^)]* нужны, чтобы пути с пробелами и кириллицей
// попадали целиком, иначе «картинка пытается пробиться» битым alt.
// Блок кода идёт ПЕРВЫМ: иначе URL внутри ``` превратятся в ссылки.
const CHUNK_RE = /(?:```[^\n`]*\r?\n[\s\S]*?```)|(?:!\[[^\]]*\]\([^)]*\))|(?:https?:\/\/[^\s<>"'`]+)/g
const FENCE_RE = /^```([^\n`]*)\r?\n([\s\S]*?)```$/

interface RichTextProps {
  text: string
  onOpenUrl: (url: string) => void
  style?: CSSProperties
  linkColor: string
  /** Нужен, чтобы превратить markdown-картинку в data URL (CSP рендерера). */
  api?: IpcApi
  /** Палитра для фона блока кода и кнопки копирования. */
  palette?: Palette
}

async function resolveImageSource(src: string, api: IpcApi): Promise<string> {
  if (/^data:/i.test(src)) return src
  try {
    if (/^https?:\/\//i.test(src)) {
      const res = await api.mediaFetch({ url: src })
      if (res.ok && res.dataUrl) return res.dataUrl
    } else {
      const res = await api.fileLoad({ path: src })
      if (res.ok && res.dataUrl) return res.dataUrl
    }
  } catch {
    /* оставляем исходный источник */
  }
  return src
}

/**
 * Текст с кликабельными ссылками и встроенными картинками `![alt](путь|URL)`.
 * Локальные пути и http(s) подтягиваются через main как data URL — иначе CSP
 * (`img-src 'self' data: blob:`) не даст их показать в ленте.
 */
export function RichText({ text, onOpenUrl, style, linkColor, api, palette }: RichTextProps): React.ReactElement {
  const [resolved, setResolved] = useState<Record<string, string>>({})
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current)
  }, [])

  async function copyCode(code: string, index: number): Promise<void> {
    try {
      if (api) await api.clipboardWrite(code)
      else await navigator.clipboard.writeText(code)
      setCopiedIndex(index)
      if (copyTimer.current) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopiedIndex(null), 1600)
    } catch {
      /* буфер недоступен — оставляем код как есть */
    }
  }

  useEffect(() => {
    if (!api) return
    const sources = new Set<string>()
    for (const match of text.matchAll(CHUNK_RE)) {
      const chunk = match[0] ?? ''
      if (!chunk.startsWith('![')) continue
      const src = /^!\[[^\]]*\]\(([^)]*)\)$/.exec(chunk)?.[1]
      if (src && !/^data:/i.test(src) && !(src in resolved)) sources.add(src)
    }
    if (sources.size === 0) return
    void Promise.all([...sources].map(async (src) => [src, await resolveImageSource(src, api)] as const))
      .then((pairs) => setResolved((prev) => ({ ...prev, ...Object.fromEntries(pairs) })))
  }, [text, api, resolved])

  // Не используем String.split(): с захватывающими группами он добавляет
  // alt/src отдельными кусками, а без них — вообще теряет совпадения.
  const chunks: string[] = []
  let cursor = 0
  for (const match of text.matchAll(CHUNK_RE)) {
    const at = match.index ?? 0
    if (at > cursor) chunks.push(text.slice(cursor, at))
    chunks.push(match[0] ?? '')
    cursor = at + (match[0]?.length ?? 0)
  }
  if (cursor < text.length) chunks.push(text.slice(cursor))
  return (
    <div
      style={{
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        ...style
      }}
    >
      {chunks.map((chunk, i) => {
        if (!chunk) return null
        const fence = FENCE_RE.exec(chunk)
        if (fence) {
          const lang = (fence[1] ?? '').trim()
          const code = (fence[2] ?? '').replace(/\r?\n$/, '')
          return (
            <div key={i} style={{
              margin: '8px 0',
              border: `1px solid ${palette?.border ?? '#e6e6e3'}`,
              borderRadius: 10,
              background: palette?.sidebarBg ?? '#f7f7f5',
              overflow: 'hidden'
            }}>
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                padding: '5px 10px',
                borderBottom: `1px solid ${palette?.border ?? '#e6e6e3'}`
              }}>
                <span style={{ fontSize: 11, color: palette?.textSecondary ?? '#8a8a86', fontFamily: 'monospace' }}>
                  {lang || 'код'}
                </span>
                <button
                  type="button"
                  onClick={() => void copyCode(code, i)}
                  title="Скопировать код"
                  style={{
                    border: 'none', background: 'transparent',
                    color: palette?.textSecondary ?? '#8a8a86',
                    fontSize: 11, cursor: 'pointer', padding: '2px 4px'
                  }}
                >
                  {copiedIndex === i ? 'Скопировано' : 'Скопировать'}
                </button>
              </div>
              <pre style={{
                margin: 0, padding: '10px 12px', overflowX: 'auto',
                fontSize: 12.5, lineHeight: 1.5,
                whiteSpace: 'pre', wordBreak: 'normal',
                color: palette?.text ?? '#1f1f1d',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
              }}>
                <code>{code}</code>
              </pre>
            </div>
          )
        }
        if (chunk.startsWith('![')) {
          const match = /^!\[([^\]]*)\]\(([^)]*)\)$/.exec(chunk)
          if (!match) return <span key={i}>{chunk}</span>
          const alt = match[1] ?? ''
          const src = match[2] ?? ''
          const shown = resolved[src] ?? (/^data:/i.test(src) ? src : '')
          if (!shown) return <span key={i}>{alt || src}</span>
          return (
            <img
              key={i}
              src={shown}
              alt={alt}
              style={{
                display: 'block',
                maxWidth: 'min(100%, 520px)',
                maxHeight: 340,
                borderRadius: 10,
                border: '1px solid var(--milutti-border, #e6e6e3)',
                objectFit: 'contain',
                margin: '8px 0'
              }}
            />
          )
        }
        if (!/^https?:\/\//.test(chunk)) return <span key={i}>{chunk}</span>
        return (
          <a
            key={i}
            href={chunk}
            onClick={(e) => {
              e.preventDefault()
              onOpenUrl(chunk)
            }}
            title={chunk}
            style={{ color: linkColor, textDecoration: 'underline', cursor: 'pointer' }}
          >
            {chunk}
          </a>
        )
      })}
    </div>
  )
}
