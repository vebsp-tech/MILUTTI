import { useState, type ReactElement } from 'react'
import type { SessionAttachment } from '@milutti/shared'
import type { Palette } from '../lib/theme'
import {
  attachmentKey,
  attachmentMime,
  hexToRgba,
  isImageMime,
  mimeLabel
} from '../lib/uiFormat'

export const typingKeyframes = `
@keyframes svoySpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes svoyPulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}
`

export function ToolCallChip({
  tool,
  raw,
  c
}: {
  tool: string
  raw: string
  c: Palette
}): ReactElement {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ margin: '6px 0' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          background: 'none',
          border: `1px solid ${c.border}`,
          color: c.textSecondary,
          borderRadius: 8,
          padding: '4px 10px',
          fontSize: 12,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6
        }}
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}>
          {open ? <path d="M6 9l6 6 6-6" /> : <path d="M9 6l6 6-6 6" />}
        </svg>
        Вызов инструмента «{tool}»
      </button>
      <div style={{ fontSize: 12, color: c.textSecondary, marginTop: 2 }}>
        Результат недоступен: модель напечатала вызов текстом вместо выполнения.
      </div>
      {open && (
        <pre
          style={{
            margin: '6px 0 0',
            padding: '8px 10px',
            background: c.sidebarBg,
            border: `1px solid ${c.border}`,
            borderRadius: 8,
            fontSize: 12,
            whiteSpace: 'pre-wrap',
            color: c.text
          }}
        >
          {raw}
        </pre>
      )}
    </div>
  )
}

export function TypingIndicator({
  c,
  thought
}: {
  c: Palette
  thought?: string
}): ReactElement {
  const ring = 'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 2px))'
  const text = (thought ?? '').trim()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: c.textSecondary }}>
        <span
          style={{
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: `conic-gradient(from 0deg, ${hexToRgba(c.accent, 0.12)} 0%, ${c.accent} 100%)`,
            WebkitMask: ring,
            mask: ring,
            display: 'block',
            flexShrink: 0,
            animation: 'svoySpin 0.8s linear infinite'
          }}
        />
        Думаю…
      </div>
      {text && (
        <div
          style={{
            borderLeft: `2px solid ${c.accent}`,
            padding: '6px 10px',
            background: c.inputBg,
            borderRadius: '0 8px 8px 0',
            fontSize: 12,
            lineHeight: 1.55,
            color: c.textSecondary,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            maxHeight: 160,
            overflowY: 'auto'
          }}
        >
          {text}
        </div>
      )}
    </div>
  )
}

export function AttachmentStrip({
  attachments,
  c
}: {
  attachments: SessionAttachment[]
  c: Palette
}): ReactElement {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
      {attachments.map((a, i) => {
        const mime = attachmentMime(a.uri, a.name)
        if (mime.startsWith('video/')) {
          return (
            <div
              key={attachmentKey(a, i)}
              style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 320 }}
            >
              <video
                src={a.uri}
                controls
                playsInline
                style={{
                  width: '100%', borderRadius: 10,
                  border: `1px solid ${c.border}`, display: 'block'
                }}
              />
              <a href={a.uri} download={a.name ?? 'milutti-video.mp4'} style={{ fontSize: 12, color: c.accent }}>
                Скачать видео
              </a>
            </div>
          )
        }
        return isImageMime(mime) ? (
          <img
            key={attachmentKey(a, i)}
            src={a.uri}
            alt={a.name ?? 'изображение'}
            style={{
              width: 'auto',
              height: 'auto',
              maxWidth: 'min(100%, 520px)',
              maxHeight: 340,
              borderRadius: 10,
              border: `1px solid ${c.border}`,
              objectFit: 'contain',
              display: 'block'
            }}
          />
        ) : (
          <div
            key={attachmentKey(a, i)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 12px',
              borderRadius: 10,
              border: `1px solid ${c.border}`,
              background: c.hover,
              maxWidth: 260
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: c.accent,
                border: `1px solid ${c.accent}`,
                borderRadius: 5,
                padding: '2px 5px',
                flexShrink: 0,
                letterSpacing: 0.5
              }}
            >
              {mimeLabel(a.uri, a.name)}
            </span>
            <span
              style={{
                fontSize: 12.5,
                color: c.text,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {a.name ?? 'файл'}
            </span>
          </div>
        )
      })}
    </div>
  )
}
