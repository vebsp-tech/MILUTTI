import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import {
  PROVIDER_INFO,
  isPreferredModel,
  sortPreferredModels,
  type ProviderId
} from '@milutti/shared'
import type { Palette } from '../lib/theme'
import { modelShortLabel } from '../lib/uiFormat'

/** Кнопки «Провайдер» и «Модель» в шапке чата (только PRO). */
export function ChatModelControls({
  c,
  provider,
  model,
  apiKeys,
  onProviderChange,
  onModelChange,
  onFetchModels
}: {
  c: Palette
  provider: ProviderId
  model: string
  apiKeys: Partial<Record<ProviderId, string>>
  onProviderChange: (provider: ProviderId) => void
  onModelChange: (model: string) => void
  onFetchModels: (provider: ProviderId, key: string) => Promise<string[]>
}): ReactElement {
  const [open, setOpen] = useState<'provider' | 'model' | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const fetchRef = useRef(onFetchModels)
  fetchRef.current = onFetchModels

  const key = (apiKeys[provider] ?? '').trim()

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(null)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  useEffect(() => {
    if (open !== 'model') return
    setModels(sortPreferredModels(provider, PROVIDER_INFO[provider].models))
    setQuery('')
    setError('')
    setLoading(true)
    let alive = true
    fetchRef.current(provider, key)
      .then((found) => {
        if (!alive) return
        setModels((prev) => sortPreferredModels(provider, [...found, ...prev]))
        if (!found.length) setError('Каталог провайдера пуст — введи ID модели вручную')
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [open, provider, key])

  const buttonStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    maxWidth: 190,
    height: 30,
    padding: '0 10px',
    borderRadius: 8,
    border: `1px solid ${open ? c.accent : c.border}`,
    background: open ? c.selected : 'transparent',
    color: c.text,
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: 12,
    flexShrink: 0
  }

  const labelStyle: CSSProperties = {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  }

  const rowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    padding: '7px 10px',
    border: 'none',
    borderRadius: 7,
    background: 'transparent',
    color: c.text,
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: 12,
    textAlign: 'left'
  }

  const filtered = models.filter((m) => m.toLowerCase().includes(query.trim().toLowerCase()))
  const custom = query.trim().includes('/') && !models.includes(query.trim())

  return (
    <div ref={rootRef} style={{ position: 'relative', display: 'flex', gap: 6 }}>
      <button
        onClick={() => setOpen(open === 'provider' ? null : 'provider')}
        title="Выбрать провайдера"
        style={buttonStyle}
      >
        <span style={{ ...labelStyle, fontWeight: 600 }}>{PROVIDER_INFO[provider].label}</span>
        <span style={{ fontSize: 9, color: c.textSecondary }}>▾</span>
      </button>
      <button
        onClick={() => setOpen(open === 'model' ? null : 'model')}
        title={`Модель: ${model}`}
        style={{
          ...buttonStyle,
          background:
            open === 'model'
              ? c.selected
              : isPreferredModel(provider, model)
                ? c.goodBg
                : 'transparent'
        }}
      >
        <span style={labelStyle}>{modelShortLabel(model) || model}</span>
        <span style={{ fontSize: 9, color: c.textSecondary }}>▾</span>
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            zIndex: 60,
            width: 340,
            maxHeight: 380,
            overflowY: 'auto',
            padding: 8,
            border: `1px solid ${c.border}`,
            borderRadius: 10,
            background: c.bg,
            boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4
          }}
        >
          {open === 'provider' ? (
            <>
              <div style={{ fontSize: 11, color: c.textSecondary, padding: '2px 10px 6px' }}>
                Провайдер · ключ нужен для платных моделей
              </div>
              {(Object.keys(PROVIDER_INFO) as ProviderId[]).map((id) => {
                const info = PROVIDER_INFO[id]
                const hasKey = Boolean((apiKeys[id] ?? '').trim())
                return (
                  <button
                    key={id}
                    onClick={() => {
                      onProviderChange(id)
                      setOpen(null)
                    }}
                    style={rowStyle}
                  >
                    <span style={{ flex: 1, fontWeight: id === provider ? 700 : 400 }}>
                      {info.label}
                    </span>
                    <span style={{ fontSize: 11, color: hasKey || !info.envKey || id === 'opencode' ? c.accent : c.textSecondary }}>
                      {id === 'opencode' ? (hasKey ? 'ключ есть' : 'бесплатно') : !info.envKey ? 'бесплатно' : hasKey ? 'ключ есть' : 'нет ключа'}
                    </span>
                  </button>
                )
              })}
            </>
          ) : (
            <>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && query.trim()) {
                    onModelChange(query.trim())
                    setOpen(null)
                  }
                }}
                placeholder="Поиск или ID модели (openai/gpt-5.4)"
                autoFocus
                spellCheck={false}
                style={{
                  border: `1px solid ${c.border}`,
                  borderRadius: 8,
                  background: c.inputBg,
                  color: c.text,
                  fontFamily: 'inherit',
                  fontSize: 12,
                  padding: '8px 10px',
                  marginBottom: 4
                }}
              />
              <div style={{ fontSize: 11, color: c.textSecondary, padding: '2px 10px 4px' }}>
                {loading ? 'Загружаю каталог провайдера…' : `Доступно моделей: ${models.length}`}
              </div>
              {error && (
                <div style={{ fontSize: 11, color: c.errorText, padding: '0 10px 4px' }}>{error}</div>
              )}
              {custom && (
                <button
                  onClick={() => {
                    onModelChange(query.trim())
                    setOpen(null)
                  }}
                  style={{ ...rowStyle, color: c.accent, fontWeight: 600 }}
                >
                  Использовать «{query.trim()}»
                </button>
              )}
              {filtered.map((m) => {
                const preferred = isPreferredModel(provider, m)
                return (
                  <button
                    key={m}
                    onClick={() => {
                      onModelChange(m)
                      setOpen(null)
                    }}
                    style={{
                      ...rowStyle,
                      background: preferred ? c.goodBg : m === model ? c.selected : 'transparent',
                      fontWeight: m === model ? 700 : 400
                    }}
                  >
                    <span style={{ ...labelStyle, flex: 1 }}>{m}</span>
                    {preferred && (
                      <span style={{ fontSize: 10, color: c.goodText, flexShrink: 0 }}>
                        {provider === 'openrouter' ? 'бесплатно' : 'основная'}
                      </span>
                    )}
                  </button>
                )
              })}
            </>
          )}
        </div>
      )}
    </div>
  )
}
