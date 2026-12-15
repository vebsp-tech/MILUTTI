import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  IPC_API_KEY,
  DEFAULT_SETTINGS,
  FALLBACK_CHAIN,
  BILLING_INFO,
  AUTOMATION_INFO,
  PROVIDER_INFO,
  assessComplexity,
  buildFallbackChain,
  type AppSettings,
  type AutomationMode,
  type BillingMode,
  type EngineStatus,
  type IpcApi,
  type ModelInfo,
  type ProjectInfo,
  type ProviderId,
  type SessionEvent,
  type SessionInfo,
  type SessionAttachment,
  type SessionMessage,
  type SettingsSaveResult,
  type UpdateStatus
} from '@milutti/shared'
import logoUrl from '../assets/logo.png'

declare global {
  interface Window {
    [IPC_API_KEY]: IpcApi
  }
}

const api = window[IPC_API_KEY]

if (!api) {
  throw new Error('Preload API is not available')
}

function modelShortLabel(model: string | undefined): string {
  if (!model) return ''
  const slash = model.indexOf('/')
  return slash >= 0 ? model.slice(slash + 1) : model
}

function isFreeModel(model: string): boolean {
  return model.endsWith(':free')
}

function freeOptionStyle(c: Palette): React.CSSProperties {
  return {
    background: c.bg === '#ffffff' ? '#eaf7ee' : '#1e2a1e',
    color: c.bg === '#ffffff' ? '#1b5e20' : '#a5d6a7'
  }
}

function parseRawToolJson(content: string): { tool: string } | null {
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

interface ChatEntry {
  key: string
  role: SessionMessage['role']
  content: string
  ts: number
  attachments?: SessionAttachment[]
}

function appendSystemNotice(
  setChat: React.Dispatch<React.SetStateAction<ChatEntry[]>>,
  keyPrefix: string,
  content: string
): void {
  setChat((prev) => {
    const last = prev[prev.length - 1]
    if (last && last.role === 'system' && last.content === content) return prev
    return [
      ...prev,
      { key: `${keyPrefix}-${Date.now()}`, role: 'system', content, ts: Date.now() }
    ]
  })
}

type ThemeMode = 'light' | 'dark'

interface Palette {
  bg: string
  sidebarBg: string
  border: string
  text: string
  textSecondary: string
  accent: string
  hover: string
  selected: string
  userBubble: string
  errorBg: string
  errorText: string
  inputBg: string
  disabledBtn: string
  disabledIcon: string
}

const palettes: Record<ThemeMode, Palette> = {
  light: {
    bg: '#ffffff',
    sidebarBg: '#f7f7f5',
    border: '#e6e6e3',
    text: '#1f1f1d',
    textSecondary: '#8a8a86',
    accent: '#6c3d98',
    hover: '#ececea',
    selected: '#e7e7e4',
    userBubble: '#f1f1ef',
    errorBg: '#fdecea',
    errorText: '#b3261e',
    inputBg: '#ffffff',
    disabledBtn: '#e4e4e1',
    disabledIcon: '#9a9a96'
  },
  dark: {
    bg: '#191a1e',
    sidebarBg: '#202127',
    border: '#2e2f36',
    text: '#e8e8ea',
    textSecondary: '#93949c',
    accent: '#6c3d98',
    hover: '#26272e',
    selected: '#2c2d35',
    userBubble: '#26272e',
    errorBg: '#3a2320',
    errorText: '#f2b8b5',
    inputBg: '#202127',
    disabledBtn: '#2c2d35',
    disabledIcon: '#6a6b73'
  }
}

const THEME_KEY = 'milutti-theme'
const ACCENT_KEY = 'milutti-accent-color'

function migrateStorageKey(oldKey: string, newKey: string): void {
  const old = localStorage.getItem(oldKey)
  if (old !== null && localStorage.getItem(newKey) === null) {
    localStorage.setItem(newKey, old)
    localStorage.removeItem(oldKey)
  }
}
migrateStorageKey('svoy-theme', THEME_KEY)
migrateStorageKey('svoy-accent-color', ACCENT_KEY)

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

function IconPencil(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

function IconPlus(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function ToolCallChip({ tool, raw, c }: { tool: string; raw: string; c: Palette }): React.ReactElement {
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

function IconChat(): React.ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
    </svg>
  )
}

function BusyIcon({ c }: { c: Palette }): React.ReactElement {
  const ring = 'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 2px))'
  return (
    <span
      style={{
        width: 13,
        height: 13,
        borderRadius: '50%',
        background: `conic-gradient(from 0deg, transparent 0%, ${c.accent} 100%)`,
        WebkitMask: ring,
        mask: ring,
        display: 'block',
        animation: 'svoySpin 0.8s linear infinite'
      }}
    />
  )
}

function AnsweredIcon({ c }: { c: Palette }): React.ReactElement {
  const ok = c.bg === '#ffffff' ? '#2e7d32' : '#81c784'
  return (
    <span
      title="Есть ответ"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 14,
        height: 14,
        borderRadius: '50%',
        background: ok,
        animation: 'svoyPulse 1.8s ease-in-out infinite'
      }}
    >
      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 6 9 17l-5-5" />
      </svg>
    </span>
  )
}

function IconPencilSmall(): React.ReactElement {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

function IconFolder(): React.ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 5h5l2 2h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
    </svg>
  )
}

function IconArrowUp(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  )
}

function IconStop(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  )
}

function IconMoon(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  )
}

function IconSun(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  )
}

function IconSettings(): React.ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  )
}

function IconBack(): React.ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  )
}

function formatMessageTime(ts: number): string {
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

const navItemBase: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: 'calc(100% - 16px)',
  margin: '0 8px',
  padding: '8px 10px',
  borderRadius: 8,
  border: 'none',
  background: 'transparent',
  fontSize: 13.5,
  fontFamily: 'inherit',
  textAlign: 'left',
  cursor: 'pointer'
}

const typingKeyframes = `
@keyframes svoySpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes svoyPulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}
`

function TypingIndicator({ c }: { c: Palette }): React.ReactElement {
  const ring = 'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 2px))'
  return (
    <span
      style={{
        width: 16,
        height: 16,
        borderRadius: '50%',
        background: `conic-gradient(from 0deg, ${hexToRgba(c.accent, 0.12)} 0%, ${c.accent} 100%)`,
        WebkitMask: ring,
        mask: ring,
        display: 'block',
        animation: 'svoySpin 0.8s linear infinite'
      }}
    />
  )
}

function attachmentMime(uri: string): string {
  const m = /^data:([^;,]*)/.exec(uri)
  return m ? m[1] : ''
}

function isImageMime(mime: string): boolean {
  return mime.startsWith('image/')
}

function mimeLabel(uri: string, name?: string): string {
  if (name && /\.[a-z0-9]{1,6}$/i.test(name)) {
    const ext = name.split('.').pop() ?? ''
    if (ext) return ext.toUpperCase()
  }
  const mime = attachmentMime(uri)
  const slash = mime.indexOf('/')
  if (slash > 0) return mime.slice(slash + 1).toUpperCase()
  return 'ФАЙЛ'
}

function AttachmentStrip({ attachments, c }: { attachments: SessionAttachment[]; c: Palette }): React.ReactElement {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
      {attachments.map((a, i) => {
        const mime = attachmentMime(a.uri)
        return isImageMime(mime) ? (
          <img
            key={`${i}-${a.name ?? ''}`}
            src={a.uri}
            alt={a.name ?? 'изображение'}
            style={{
              maxWidth: 200,
              maxHeight: 150,
              borderRadius: 10,
              border: `1px solid ${c.border}`,
              objectFit: 'cover',
              display: 'block'
            }}
          />
        ) : (
          <div
            key={`${i}-${a.name ?? ''}`}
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

function SettingsView({
  c,
  draft,
  saved,
  busy,
  notice,
  engineState,
  onDraftChange,
  onPickProvider,
  onSave,
  onNoticeClear,
  onBack
}: {
  c: Palette
  draft: AppSettings
  saved: AppSettings
  busy: boolean
  notice: { kind: 'ok' | 'err'; text: string } | null
  engineState: EngineStatus['state']
  onDraftChange: (s: AppSettings) => void
  onPickProvider: (p: ProviderId) => void
  onSave: () => void
  onNoticeClear: () => void
  onBack: () => void
}): React.ReactElement {
  const meta = PROVIDER_INFO[draft.provider]
  const dirty =
    draft.provider !== saved.provider ||
    draft.apiKey !== saved.apiKey ||
    draft.model !== saved.model ||
    draft.proxyUrl !== saved.proxyUrl ||
    draft.launchOnStartup !== saved.launchOnStartup ||
    draft.accentColor !== saved.accentColor ||
    JSON.stringify(draft.apiKeys) !== JSON.stringify(saved.apiKeys)
  const apiKeyNeeded = meta.envKey !== ''

  const fieldStyle: React.CSSProperties = {
    border: `1px solid ${c.border}`,
    borderRadius: 8,
    background: c.inputBg,
    color: c.text,
    fontSize: 13,
    fontFamily: 'inherit',
    padding: '8px 10px',
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box'
  }

  const selectProvider = (e: React.ChangeEvent<HTMLSelectElement>): void =>
    onPickProvider(e.target.value as ProviderId)

  const openKeysUrl = (): void => {
    if (meta.keysUrl) {
      window.open(meta.keysUrl, '_blank', 'noopener')
    }
  }

  return (
    <>
      <header
        style={{
          height: 52,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 20px',
          borderBottom: `1px solid ${c.border}`
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={onBack}
            title="Вернуться к чату"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 30,
              height: 30,
              borderRadius: 8,
              border: `1px solid ${c.border}`,
              background: 'transparent',
              color: c.textSecondary,
              cursor: 'pointer'
            }}
          >
            <IconBack />
          </button>
          <span style={{ fontSize: 15, fontWeight: 600 }}>Настройки</span>
        </div>
        <span style={{ fontSize: 12, color: c.textSecondary }}>
          Движок: {engineState === 'running' ? 'запущен' : engineState === 'starting' ? 'запускается…' : engineState === 'error' ? 'ошибка' : 'остановлен'}
        </span>
      </header>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ maxWidth: 680, margin: '0 auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Провайдер LLM</span>
            {(Object.keys(PROVIDER_INFO) as ProviderId[]).map((id) => {
              const info = PROVIDER_INFO[id]
              const active = draft.provider === id
              const hasKey = Boolean(draft.apiKeys[id]?.trim())
              return (
                <button
                  key={id}
                  onClick={() => onPickProvider(id)}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: `1px solid ${active ? c.accent : c.border}`,
                    background: hasKey ? (c.bg === '#ffffff' ? '#eaf7ee' : '#1e2a1e') : 'transparent',
                    color: c.text,
                    cursor: 'pointer',
                    fontFamily: 'inherit'
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: '50%',
                      border: `2px solid ${active ? c.accent : c.border}`,
                      background: active ? c.accent : 'transparent',
                      marginTop: 2,
                      flexShrink: 0
                    }}
                  />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>{info.label}</span>
                    <span style={{ fontSize: 12, color: c.textSecondary }}>{info.hint}</span>
                    {info.keysUrl && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation()
                          window.open(info.keysUrl, '_blank', 'noopener')
                        }}
                        style={{ fontSize: 12, color: c.accent, textDecoration: 'underline', width: 'fit-content', cursor: 'pointer' }}
                      >
                        Получить ключ →
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </section>

          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Модель</span>
            <select
              value={draft.model}
              onChange={(e) => onDraftChange({ ...draft, model: e.target.value })}
              style={fieldStyle}
            >
              {meta.models.map((m) => (
                <option key={m} value={m} style={isFreeModel(m) ? freeOptionStyle(c) : undefined}>{m}</option>
              ))}
              {!meta.models.includes(draft.model) && draft.model && (
                <option key={draft.model} value={draft.model} style={isFreeModel(draft.model) ? freeOptionStyle(c) : undefined}>{draft.model}</option>
              )}
            </select>
            <input
              value={draft.model}
              onChange={(e) => onDraftChange({ ...draft, model: e.target.value })}
              placeholder="или впиши свой идентификатор провайдер/модель"
              style={fieldStyle}
            />
          </section>

          {apiKeyNeeded && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                API-ключ ({meta.envKey})
              </span>
              <input
                type="password"
                value={draft.apiKey}
                onChange={(e) =>
                  onDraftChange({
                    ...draft,
                    apiKey: e.target.value,
                    apiKeys: { ...draft.apiKeys, [draft.provider]: e.target.value }
                  })
                }
                placeholder="gsk_… / sk-… / AIza…"
                style={fieldStyle}
              />
              <button
                onClick={openKeysUrl}
                style={{
                  alignSelf: 'flex-start',
                  fontSize: 12,
                  color: c.accent,
                  background: 'transparent',
                  border: 'none',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  padding: 0
                }}
              >
                Где взять ключ ({meta.keysUrl})
              </button>
            </section>
          )}



          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Прокси (необязательно)</span>
            <input
              value={draft.proxyUrl}
              onChange={(e) => onDraftChange({ ...draft, proxyUrl: e.target.value })}
              placeholder="http://127.0.0.1:7890"
              style={fieldStyle}
            />
          </section>

          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Приложение</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={draft.launchOnStartup}
                onChange={(e) => onDraftChange({ ...draft, launchOnStartup: e.target.checked })}
                style={{ width: 16, height: 16, accentColor: c.accent, cursor: 'pointer' }}
              />
              <span style={{ fontSize: 13 }}>
                Запускать при включении Windows
              </span>
            </label>
            <span style={{ fontSize: 12, color: c.textSecondary }}>
              Приложение стартует скрыто (в фоне), окно не открывается.
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(draft.accentColor) ? draft.accentColor : '#000000'}
                onChange={(e) => onDraftChange({ ...draft, accentColor: e.target.value })}
                style={{
                  width: 44,
                  height: 30,
                  padding: 0,
                  border: `1px solid ${c.border}`,
                  borderRadius: 8,
                  background: c.inputBg,
                  cursor: 'pointer'
                }}
              />
              <input
                value={draft.accentColor}
                onChange={(e) => onDraftChange({ ...draft, accentColor: e.target.value })}
                placeholder="#6c3d98"
                style={{ ...fieldStyle, width: 130 }}
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => onDraftChange({ ...draft, accentColor: DEFAULT_SETTINGS.accentColor })}
                style={{
                  padding: '7px 12px',
                  borderRadius: 8,
                  border: `1px solid ${c.border}`,
                  background: 'transparent',
                  color: c.textSecondary,
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                Сбросить
              </button>
              <span style={{ fontSize: 12, color: c.textSecondary }}>
                Цвет кнопок, спиннера и чекбоксов.
              </span>
            </div>
          </section>


          {notice && (
            <div
              style={{
                fontSize: 12.5,
                padding: '10px 12px',
                borderRadius: 8,
                background: notice.kind === 'ok' ? (c.bg === '#ffffff' ? '#eef7ee' : '#1e2a1e') : c.errorBg,
                color: notice.kind === 'ok' ? (c.bg === '#ffffff' ? '#2e7d32' : '#a5d6a7') : c.errorText,
                whiteSpace: 'pre-wrap'
              }}
            >
              {notice.text}
              <button
                onClick={onNoticeClear}
                style={{ marginLeft: 8, background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 12.5, padding: 0 }}
              >
                ✕
              </button>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              onClick={onSave}
              disabled={busy || !dirty}
              style={{
                padding: '8px 18px',
                borderRadius: 8,
                border: 'none',
                background: !dirty || busy ? c.disabledBtn : c.accent,
                color: !dirty || busy ? c.disabledIcon : '#fff',
                fontSize: 13,
                fontWeight: 600,
                fontFamily: 'inherit',
                cursor: !dirty || busy ? 'default' : 'pointer'
              }}
            >
              {busy ? 'Сохраняю и перезапускаю движок…' : 'Сохранить'}
            </button>
            <span style={{ fontSize: 12, color: c.textSecondary }}>
              Сохранение перезапускает движок с новыми настройками.
            </span>
          </div>
        </div>
      </div>
    </>
  )
}

function UpdateBanner({
  status,
  dismissed,
  palette,
  onDismiss,
  onDownload,
  onInstall
}: {
  status: UpdateStatus
  dismissed: boolean
  palette: Palette
  onDismiss: () => void
  onDownload: () => void
  onInstall: () => void
}): React.ReactElement | null {
  if (status.state === 'error') {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '8px 20px',
          background: palette.bg === '#ffffff' ? '#fdecea' : '#2a1b1a',
          borderBottom: `1px solid ${palette.border}`,
          fontSize: 13
        }}
      >
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          Не удалось проверить обновления: {status.error ?? 'неизвестная ошибка'}
        </span>
        <button
          onClick={onDismiss}
          title="Скрыть"
          style={{
            border: 'none',
            background: 'transparent',
            color: palette.textSecondary,
            fontSize: 16,
            cursor: 'pointer',
            lineHeight: 1,
            padding: '0 2px'
          }}
        >
          ×
        </button>
      </div>
    )
  }
  if (status.state === 'available') {
    if (dismissed) return null
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '8px 20px',
          background: palette.bg === '#ffffff' ? '#eaf7ee' : '#1e2a1e',
          borderBottom: `1px solid ${palette.border}`,
          fontSize: 13
        }}
      >
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          Доступно обновление MILUTTI{status.version ? ` до версии ${status.version}` : ''}
        </span>
        <button
          onClick={onDownload}
          style={{
            border: 'none',
            borderRadius: 6,
            padding: '5px 12px',
            fontSize: 12,
            fontFamily: 'inherit',
            cursor: 'pointer',
            background: palette.accent,
            color: '#fff',
            fontWeight: 600,
            flexShrink: 0
          }}
        >
          Скачать
        </button>
        <button
          onClick={onDismiss}
          title="Не сейчас"
          style={{
            border: 'none',
            background: 'transparent',
            color: palette.textSecondary,
            fontSize: 16,
            cursor: 'pointer',
            lineHeight: 1,
            padding: '0 2px',
            flexShrink: 0
          }}
        >
          ×
        </button>
      </div>
    )
  }

  if (status.state === 'downloading') {
    const pct = Math.round(status.progress ?? 0)
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '8px 20px',
          background: palette.bg === '#ffffff' ? '#eef3fb' : '#1a2230',
          borderBottom: `1px solid ${palette.border}`,
          fontSize: 13
        }}
      >
        <span style={{ flexShrink: 0 }}>Скачивание обновления… {pct}%</span>
        <div
          style={{
            flex: 1,
            height: 4,
            borderRadius: 2,
            background: palette.bg === '#ffffff' ? '#d8e2f0' : '#2a3648',
            overflow: 'hidden'
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              background: palette.accent,
              transition: 'width 0.3s ease'
            }}
          />
        </div>
      </div>
    )
  }

  if (status.state === 'downloaded') {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '8px 20px',
          background: palette.bg === '#ffffff' ? '#eaf7ee' : '#1e2a1e',
          borderBottom: `1px solid ${palette.border}`,
          fontSize: 13
        }}
      >
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          Обновление{status.version ? ` до версии ${status.version}` : ''} скачано и установится при выходе
        </span>
        <button
          onClick={onInstall}
          style={{
            border: 'none',
            borderRadius: 6,
            padding: '5px 12px',
            fontSize: 12,
            fontFamily: 'inherit',
            cursor: 'pointer',
            background: palette.accent,
            color: '#fff',
            fontWeight: 600,
            flexShrink: 0
          }}
        >
          Перезапустить и установить
        </button>
      </div>
    )
  }

  return null
}

function App(): React.ReactElement {
  const [status, setStatus] = useState('')
  const [engine, setEngine] = useState<EngineStatus | null>(null)
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<SessionAttachment[]>([])
  const [chat, setChat] = useState<ChatEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [sessionBusy, setSessionBusy] = useState<Record<string, boolean>>({})
  const [sessionAnswered, setSessionAnswered] = useState<Record<string, boolean>>({})
  const [sessionProject, setSessionProject] = useState<Record<string, string>>({})
  const [theme, setThemeState] = useState<ThemeMode>(
    () => (localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light')
  )
  const [accentColor, setAccentColor] = useState<string>(
    () => localStorage.getItem(ACCENT_KEY) ?? DEFAULT_SETTINGS.accentColor
  )
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [activeProject, setActiveProject] = useState<ProjectInfo | null>(null)
  const [renaming, setRenaming] = useState<
    { kind: 'chat' | 'project'; id: string; value: string } | null
  >(null)
  const [view, setView] = useState<'chat' | 'settings'>('chat')
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [settingsDraft, setSettingsDraft] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [settingsNotice, setSettingsNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [sessionModels, setSessionModels] = useState<Record<string, string>>({})
  const [dynamicModels, setDynamicModels] = useState<ModelInfo[]>([])
  const [providerSwitching, setProviderSwitching] = useState(false)
  const [billing, setBilling] = useState<BillingMode>(DEFAULT_SETTINGS.billing)
  const [pendingQueue, setPendingQueue] = useState<
    Array<{ sessionId: string; content: string; files: SessionAttachment[] }>
  >([])
  const [automation, setAutomation] = useState<AutomationMode>(DEFAULT_SETTINGS.automation)
  const [toggleSwitching, setToggleSwitching] = useState(false)
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'idle' })
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const chatEndRef = useRef<HTMLDivElement | null>(null)
  const draftRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const pendingRef = useRef<
    Array<{ sessionId: string; content: string; files: SessionAttachment[] }>
  >([])
  const sendingRef = useRef(false)
  const busyRef = useRef(false)
  const drainRef = useRef<() => void>(() => {})

  const c = useMemo(() => ({ ...palettes[theme], accent: accentColor }), [theme, accentColor])

  const applyTheme = useCallback((mode: ThemeMode, syncMain: boolean): void => {
    setThemeState(mode)
    localStorage.setItem(THEME_KEY, mode)
    if (syncMain) void api.setTheme(mode)
  }, [])

  useEffect(() => {
    void api.setTheme(theme)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(
    () => api.onThemeEvent((mode) => applyTheme(mode, false)),
    [applyTheme]
  )

  useEffect(
    () =>
      api.onUpdateEvent((st) => {
        setUpdate(st)
        if (st.state === 'not-available') setUpdateDismissed(true)
      }),
    []
  )

  useEffect(() => {
    localStorage.setItem(ACCENT_KEY, accentColor)
  }, [accentColor])

  useEffect(() => {
    const target = view === 'settings' ? settingsDraft.accentColor : settings.accentColor
    if (/^#[0-9a-fA-F]{6}$/.test(target)) {
      setAccentColor(target.toLowerCase())
    }
  }, [view, settingsDraft.accentColor, settings.accentColor])

  useEffect(() => {
    if (engine && engine.state !== 'running' && engine.state !== 'stopped') {
      const t = setInterval(() => {
        void (async () => {
          const st = await api.engineStatus()
          setEngine((prev) => (prev && prev.state === st.state && prev.port === st.port ? prev : st))
        })()
      }, 1000)
      return () => clearInterval(t)
    }
  }, [engine])

  const refreshSessions = useCallback(async (): Promise<void> => {
    if (engine?.state !== 'running') return
    try {
      const list = await api.sessionList(activeProject?.path)
      setSessions(list)
      if (activeProject) {
        const ids = list.map((s) => s.id)
        setSessionProject((prev) => {
          let changed = false
          const next = { ...prev }
          for (const id of ids) {
            if (next[id] !== activeProject.id) {
              next[id] = activeProject.id
              changed = true
            }
          }
          return changed ? next : prev
        })
      }
    } catch {
      /* engine may be restarting */
    }
  }, [engine?.state, activeProject?.id, activeProject?.path])

  const refreshProjects = useCallback(async (): Promise<void> => {
    try {
      setProjects(await api.projectList())
    } catch {
      /* ignore */
    }
  }, [])

  const selectChat = useCallback(
    async (id: string): Promise<void> => {
      setActiveId(id)
      setSessionAnswered((prev) =>
        prev[id] === false ? prev : { ...prev, [id]: false }
      )
      setChat([])
      try {
        const history = await api.sessionMessages(id, activeProject?.path)
        setChat(
          history.map((m, i) => ({
            key: `hist-${i}-${m.ts}`,
            role: m.role,
            content: m.content,
            ts: m.ts
          }))
        )
      } catch (err) {
        appendSystemNotice(
          setChat,
          'histerr',
          `Не удалось загрузить историю: ${
            err instanceof Error ? err.message : String(err)
          }`
        )
      }
      try {
        const m = await api.sessionModelGet(id)
        if (m) {
          setSessionModels((prev) => ({ ...prev, [id]: m }))
        }
      } catch {
        /* engine may be restarting */
      }
    },
    [activeProject?.path]
  )

  const selectChatRef = useRef<((id: string) => Promise<void>) | null>(null)
  selectChatRef.current = selectChat

  const openProject = useCallback(async (p: ProjectInfo | null): Promise<void> => {
    setActiveProject(p)
    setActiveId(null)
    setChat([])
    try {
      const list = await api.sessionList(p?.path)
      setSessions(list)
      if (p) {
        const ids = list.map((s) => s.id)
        setSessionProject((prev) => {
          let changed = false
          const next = { ...prev }
          for (const id of ids) {
            if (next[id] !== p.id) {
              next[id] = p.id
              changed = true
            }
          }
          return changed ? next : prev
        })
      }
      if (list.length > 0) {
        await selectChatRef.current?.(list[0].id)
      } else {
        const info = await api.sessionCreate(`Новый чат ${new Date().toLocaleTimeString()}`, p?.path)
        setSessions([info])
        setSessionProject((prev) => (p && prev[info.id] !== p.id ? { ...prev, [info.id]: p.id } : prev))
        setActiveId(info.id)
        setChat([])
      }
    } catch {
      /* engine not ready yet */
    }
  }, [])

  useEffect(() => {
    void (async () => {
      const st = await api.engineStatus()
      setEngine(st)
      if (st.state !== 'running') {
        const started = await api.engineStart()
        setEngine(started)
        setStatus(
          started.state === 'running'
            ? `Движок запущен (порт ${started.port ?? '?'})`
            : 'Движок запускается…'
        )
      } else {
        setStatus(`Движок запущен (порт ${st.port ?? '?'})`)
      }
      let saved: AppSettings | null = null
      try {
        const s = await api.settingsGet()
        setSettings(s)
        setSettingsDraft(s)
        setBilling(s.billing ?? DEFAULT_SETTINGS.billing)
        setAutomation(s.automation ?? DEFAULT_SETTINGS.automation)
        setSettingsLoaded(true)
        saved = s
      } catch {
        /* keep defaults */
      }
      const catalog = await refreshCatalog()
      if (saved) {
        const opts = catalog
          .filter((m) => m.providerID === saved?.provider)
          .map((m) => m.id)
        if (opts.length > 0 && !opts.includes(saved.model)) {
          const nextModel = opts.find((id) => id.endsWith(':free')) ?? opts[0]
          try {
            const res = await api.settingsSave({ ...saved, model: nextModel })
            if (res.ok) {
              setSettings(res.settings)
              setSettingsDraft(res.settings)
            }
          } catch {
            /* keep old model */
          }
        }
      }
      await refreshProjects()
      await openProject(null)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    void refreshSessions()
  }, [refreshSessions])

  useEffect(() => {
    if (engine?.state === 'running' && dynamicModels.length === 0) {
      void refreshCatalog()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine?.state, dynamicModels.length])

  useEffect(() => {
    const off = api.onSessionEvent((event: SessionEvent) => {
      if (event.type === 'message') {
      setChat((prev) => {
        const entry: ChatEntry = {
          key: event.messageId,
          role: event.message.role,
          content: event.message.content,
          ts: event.message.ts
        }
        const last = prev[prev.length - 1]
        if (
          event.message.role === 'user' &&
          last &&
          last.key.startsWith('local-') &&
          last.content === event.message.content
        ) {
          const next = [...prev]
          next[next.length - 1] = { ...entry, attachments: last.attachments, ts: last.ts }
          return next
        }
          const idx = prev.findIndex((e) => e.key === event.messageId)
          if (idx >= 0) {
            const next = [...prev]
            next[idx] = entry
            return next
          }
          return [...prev, entry]
        })
      } else if (event.type === 'status') {
        setBusy(event.busy)
        const sid = event.sessionId
        if (!sid) return
        setSessionBusy((prev) => {
          if (!event.busy && !(sid in prev)) return prev
          const next = { ...prev }
          if (event.busy) next[sid] = true
          else delete next[sid]
          return next
        })
        if (event.busy) {
          setSessionAnswered((prev) =>
            prev[sid] === false ? prev : { ...prev, [sid]: false }
          )
        } else {
          setSessionAnswered((prev) =>
            prev[sid] === true ? prev : { ...prev, [sid]: true }
          )
          busyRef.current = false
          drainRef.current()
        }
      } else if (event.type === 'title') {
        setSessions((prev) => {
          const idx = prev.findIndex((s) => s.id === event.sessionId)
          if (idx < 0) return prev
          if (prev[idx].title === event.title) return prev
          const next = [...prev]
          next[idx] = { ...next[idx], title: event.title }
          return next
        })
      } else if (event.type === 'model') {
        setSessionModels((prev) =>
          prev[event.sessionId] === event.model
            ? prev
            : { ...prev, [event.sessionId]: event.model }
        )
      } else if (event.type === 'fallback') {
        setSessionModels((prev) =>
          prev[event.sessionId] === event.to
            ? prev
            : { ...prev, [event.sessionId]: event.to }
        )
        appendSystemNotice(
          setChat,
          'fb',
          `Провайдер недоступен — переключаюсь на ${modelShortLabel(event.to)} (${event.to}).`
        )
      } else if (event.type === 'fallback-exhausted') {
        setBusy(false)
        busyRef.current = false
        drainRef.current()
        setSessionBusy((prev) => {
          if (!(event.sessionId in prev)) return prev
          const next = { ...prev }
          delete next[event.sessionId]
          return next
        })
        setSessionAnswered((prev) =>
          prev[event.sessionId] === true ? prev : { ...prev, [event.sessionId]: true }
        )
        appendSystemNotice(setChat, 'fbex', event.error)
      } else if (event.type === 'error') {
        setBusy(false)
        busyRef.current = false
        drainRef.current()
        setSessionBusy((prev) => {
          if (!(event.sessionId in prev)) return prev
          const next = { ...prev }
          delete next[event.sessionId]
          return next
        })
        setSessionAnswered((prev) =>
          prev[event.sessionId] === true ? prev : { ...prev, [event.sessionId]: true }
        )
        appendSystemNotice(setChat, 'err', event.error)
      }
    })
    return off
  }, [])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chat])

  useEffect(() => {
    if (view !== 'settings' || settingsLoaded) return
    void (async () => {
      try {
        const s = await api.settingsGet()
        setSettings(s)
        setSettingsDraft(s)
      } catch {
        setSettingsNotice({ kind: 'err', text: 'Не удалось загрузить настройки' })
      } finally {
        setSettingsLoaded(true)
      }
    })()
  }, [view, settingsLoaded])

  const saveSettings = async (): Promise<void> => {
    if (settingsBusy) return
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      const res: SettingsSaveResult = await api.settingsSave(settingsDraft)
      if (res.ok) {
        setSettings(res.settings)
        setSettingsDraft(res.settings)
        const modelLabel = res.settings.model
        setSettingsNotice({
          kind: 'ok',
          text: res.engineRestarted
            ? `Сохранено. Движок перезапущен с моделью ${modelLabel}.`
            : 'Сохранено. Движок подхватит настройки при следующем запуске.'
        })
        const st = await api.engineStatus()
        setEngine(st)
        setStatus(
          st.state === 'running' ? `Движок запущен (порт ${st.port ?? '?'})` : 'Движок остановлен'
        )
      } else {
        setSettingsNotice({
          kind: 'err',
          text: `Ошибка сохранения: ${res.error ?? 'неизвестно'}`
        })
      }
    } catch (err) {
      setSettingsNotice({
        kind: 'err',
        text: `Ошибка сохранения: ${err instanceof Error ? err.message : String(err)}`
      })
    } finally {
      setSettingsBusy(false)
    }
  }

  const resetSettingsNotice = (): void => setSettingsNotice(null)

  const pickProvider = (p: ProviderId): void => {
    setSettingsDraft((prev) => ({
      ...prev,
      provider: p,
      apiKey: prev.apiKeys[p] ?? '',
      model: PROVIDER_INFO[p].models[0] ?? prev.model
    }))
    setSettingsNotice(null)
  }

  const changeProvider = async (p: ProviderId): Promise<void> => {
    if (p === settings.provider || providerSwitching) return
    const meta = PROVIDER_INFO[p]
    const needsKey = meta.envKey !== ''
    const storedKey = settings.apiKeys[p] ?? ''
    if (needsKey && !storedKey) {
      setSettingsDraft((prev) => ({ ...prev, provider: settings.provider, model: settings.model }))
      appendSystemNotice(
        setChat,
        'pswkey',
        `Для провайдера «${meta.label}» нужен свой API-ключ, а сохранённый ключ относится к «${PROVIDER_INFO[settings.provider].label}». Откройте Настройки (шестерёнка внизу слева), выберите провайдера и введите его ключ — после сохранения он переключится автоматически.`
      )
      return
    }
    const prevSettings = settings
    const prevDraft = settingsDraft
    setProviderSwitching(true)
    setSettingsDraft((prev) => ({
      ...prev,
      provider: p,
      model: PROVIDER_INFO[p].models[0] ?? prev.model
    }))
    try {
      const res = await api.settingsSave({
        ...settings,
        provider: p,
        apiKey: settings.apiKeys[p] ?? '',
        model: PROVIDER_INFO[p].models[0] ?? settings.model
      })
      if (res.ok) {
        setSettings(res.settings)
        setSettingsDraft(res.settings)
        await refreshCatalog()
        if (activeId) {
          try {
            await api.sessionModelSet(activeId, res.settings.model)
          } catch {
            setSessionModels((m) => ({ ...m, [activeId]: res.settings.model }))
          }
        }
        setSettingsNotice(null)
      } else {
        setSettings(prevSettings)
        setSettingsDraft(prevDraft)
        appendSystemNotice(
          setChat,
          'pswerr',
          `Не удалось сменить провайдера: ${res.error ?? 'неизвестно'}`
        )
      }
    } catch (err) {
      setSettings(prevSettings)
      setSettingsDraft(prevDraft)
      appendSystemNotice(
        setChat,
        'pswerr',
        `Не удалось сменить провайдера: ${err instanceof Error ? err.message : String(err)}`
      )
    } finally {
      setProviderSwitching(false)
    }
  }

  const applyToggles = async (
    nextBilling: BillingMode,
    nextAutomation: AutomationMode
  ): Promise<boolean> => {
    if (toggleSwitching) return false
    const prevBilling = billing
    const prevAutomation = automation
    const prevSettings = settings
    const prevDraft = settingsDraft
    setToggleSwitching(true)
    const withKey = FALLBACK_CHAIN.find((id) => (settings.apiKeys[id] ?? '').trim())
    const freeProvider: ProviderId = withKey ?? 'groq'
    const freeModel =
      PROVIDER_INFO[freeProvider].chainModel ?? PROVIDER_INFO[freeProvider].models[0]
    let targetProvider: ProviderId
    let targetModel: string
    if (nextBilling === billing) {
      targetProvider = settings.provider
      targetModel = settings.model
    } else if (nextBilling === 'paid') {
      targetProvider = 'proxyapi'
      targetModel =
        PROVIDER_INFO.proxyapi.models.includes(settings.model) && (settings.apiKeys.proxyapi ?? '').trim()
          ? settings.model
          : PROVIDER_INFO.proxyapi.chainModel ?? PROVIDER_INFO.proxyapi.models[0]
    } else {
      const currentProvider = settings.model.slice(
        0,
        settings.model.indexOf('/')
      ) as ProviderId
      if (
        FALLBACK_CHAIN.includes(currentProvider) &&
        (settings.apiKeys[currentProvider] ?? '').trim() &&
        PROVIDER_INFO[currentProvider].models.includes(settings.model)
      ) {
        targetProvider = currentProvider
        targetModel = settings.model
      } else {
        targetProvider = freeProvider
        targetModel = freeModel
      }
    }
    try {
      const res = await api.settingsSave({
        ...settings,
        billing: nextBilling,
        automation: nextAutomation,
        provider: targetProvider,
        apiKey: (settings.apiKeys[targetProvider] ?? ''),
        model: targetModel
      })
      if (res.ok) {
        setSettings(res.settings)
        setSettingsDraft(res.settings)
        setBilling(nextBilling)
        setAutomation(nextAutomation)
        const chain = nextBilling === 'paid' ? [] : buildFallbackChain(res.settings.apiKeys)
        try {
          await api.sessionFallbackSet(chain)
        } catch {
          /* main applied it already */
        }
        await refreshCatalog()
        if (activeId) {
          try {
            await api.sessionModelSet(activeId, res.settings.model)
          } catch {
            setSessionModels((m) => ({ ...m, [activeId]: res.settings.model }))
          }
        }
        return true
      }
      setBilling(prevBilling)
      setAutomation(prevAutomation)
      setSettings(prevSettings)
      setSettingsDraft(prevDraft)
      appendSystemNotice(
        setChat,
        'toggleerr',
        `Не удалось переключить: ${res.error ?? 'неизвестно'}`
      )
      return false
    } catch (err) {
      setBilling(prevBilling)
      setAutomation(prevAutomation)
      setSettings(prevSettings)
      setSettingsDraft(prevDraft)
      appendSystemNotice(
        setChat,
        'toggleerr',
        `Не удалось переключить: ${err instanceof Error ? err.message : String(err)}`
      )
      return false
    } finally {
      setToggleSwitching(false)
    }
  }

  const switchBilling = async (next: BillingMode): Promise<void> => {
    if (next === billing || toggleSwitching) return
    if (next === 'paid' && !(settings.apiKeys.proxyapi ?? '').trim()) {
      appendSystemNotice(
        setChat,
        'togglekey',
        '«Платно» работает через платного провайдера Milutti. Добавьте ключ PROXYAPI_API_KEY в Настройках (шестерёнка внизу слева), чтобы включить.'
      )
      return
    }
    await applyToggles(next, automation)
  }

  const switchAutomation = async (next: AutomationMode): Promise<void> => {
    if (next === automation || toggleSwitching) return
    await applyToggles(billing, next)
  }

  const refreshCatalog = async (): Promise<ModelInfo[]> => {
    const maxAttempts = 10
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const list = await api.modelList()
        setDynamicModels(list)
        return list
      } catch {
        if (attempt === maxAttempts) return []
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
    }
    return []
  }

  const createSession = async (): Promise<void> => {
    const info = await api.sessionCreate(`Новый чат ${new Date().toLocaleTimeString()}`, activeProject?.path)
    await refreshSessions()
    if (activeProject) {
      setSessionProject((prev) =>
        prev[info.id] !== activeProject.id ? { ...prev, [info.id]: activeProject.id } : prev
      )
    }
    setActiveId(info.id)
    setChat([])
  }

  const addProject = async (): Promise<void> => {
    const added = await api.projectAdd()
    await refreshProjects()
    if (added) await openProject(added)
  }

  const removeProject = async (id: string): Promise<void> => {
    await api.projectRemove(id)
    if (activeProject?.id === id) {
      await openProject(null)
    }
    await refreshProjects()
  }

  const selectProject = (p: ProjectInfo): void => {
    void openProject(activeProject?.id === p.id ? null : p)
  }

  const renameChat = async (id: string, current: string): Promise<void> => {
    setRenaming({ kind: 'chat', id, value: current })
  }

  const deleteChat = async (id: string): Promise<void> => {
    const title = sessions.find((s) => s.id === id)?.title ?? 'чат'
    const ok = confirm(`Удалить чат «${title}»? Это действие необратимо.`)
    if (!ok) return
    try {
      await api.sessionDelete(id)
      setSessions((prev) => prev.filter((s) => s.id !== id))
      if (activeId === id) {
        setActiveId(null)
        setChat([])
      }
    } catch (err) {
      appendSystemNotice(
        setChat,
        'delerr',
        `Не удалось удалить чат: ${
          err instanceof Error ? err.message : String(err)
        }`
      )
    }
  }

  const commitRename = async (): Promise<void> => {
    const r = renaming
    if (!r) return
    const title = r.value.trim()
    setRenaming(null)
    if (!title) return
    try {
      if (r.kind === 'chat') {
        const current = sessions.find((s) => s.id === r.id)?.title
        if (current === title) return
        await api.sessionRename(r.id, title, activeProject?.path)
        setSessions((prev) => prev.map((s) => (s.id === r.id ? { ...s, title } : s)))
      } else {
        const p = projects.find((x) => x.id === r.id)
        if (!p || p.name === title) return
        const updated = await api.projectRename(r.id, title)
        if (updated) {
          setProjects((prev) => prev.map((x) => (x.id === r.id ? updated : x)))
          if (activeProject?.id === r.id) setActiveProject(updated)
        }
      }
    } catch {
      /* rename failed */
    }
  }

  const renameProject = (p: ProjectInfo): void => {
    setRenaming({ kind: 'project', id: p.id, value: p.name })
  }

  const renderRenameInput = (kind: 'chat' | 'project', id: string): React.ReactElement => {
    const r = renaming
    if (!r || r.kind !== kind || r.id !== id) return <></>
    return (
      <input
        autoFocus
        value={r.value}
        onChange={(e) => setRenaming({ ...r, value: e.target.value })}
        onBlur={() => {
          void commitRename()
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            void commitRename()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            setRenaming(null)
          }
        }}
        onClick={(e) => e.stopPropagation()}
        style={{
          flex: 1,
          minWidth: 0,
          border: `1px solid ${c.accent}`,
          borderRadius: 6,
          background: c.inputBg,
          color: c.text,
          fontSize: 13,
          fontFamily: 'inherit',
          padding: '3px 8px',
          outline: 'none'
        }}
      />
    )
  }

  const handleFiles = async (list: FileList | null): Promise<void> => {
    if (!list || list.length === 0) return
    for (const f of Array.from(list)) {
      if (f.size > 10 * 1024 * 1024) {
        setStatus(`Файл «${f.name}» пропущен: больше 10 МБ`)
        continue
      }
      const uri = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error ?? new Error('read failed'))
        reader.readAsDataURL(f)
      })
      setAttachments((prev) => [...prev, { uri, name: f.name }])
    }
  }

  const send = async (): Promise<void> => {
    if (!activeId) return
    const content = draft
    const files = attachments
    if (!content.trim() && files.length === 0) return
    if (busyRef.current) {
      const item = { sessionId: activeId, content, files }
      pendingRef.current = [...pendingRef.current, item]
      setPendingQueue(pendingRef.current)
      setDraft('')
      setAttachments([])
      if (draftRef.current) {
        draftRef.current.style.height = 'auto'
      }
      appendSystemNotice(
        setChat,
        'queued',
        'Сообщение добавлено в очередь — отправится после ответа на текущее.'
      )
      return
    }
    setDraft('')
    setAttachments([])
    if (draftRef.current) {
      draftRef.current.style.height = 'auto'
    }
    setBusy(true)
    busyRef.current = true
    setChat((prev) => [
      ...prev,
      {
        key: `local-${Date.now()}`,
        role: 'user',
        content,
        ts: Date.now(),
        attachments: files.length > 0 ? files : undefined
      }
    ])
    try {
      if (automation === 'auto') {
        await applyAutoModel(activeId, content, files.length)
      }
      await api.sessionSend(activeId, content, files)
    } catch (err) {
      appendSystemNotice(
        setChat,
        'err',
        `Ошибка отправки: ${err instanceof Error ? err.message : String(err)}`
      )
      setSessionBusy((prev) => {
        if (!(activeId in prev)) return prev
        const next = { ...prev }
        delete next[activeId]
        return next
      })
      setSessionAnswered((prev) =>
        prev[activeId] === true ? prev : { ...prev, [activeId]: true }
      )
    } finally {
      setBusy(false)
    }
  }

  const applyAutoModel = async (
    sessionId: string,
    content: string,
    fileCount: number
  ): Promise<void> => {
    const { complex } = assessComplexity(content, fileCount)
    const cheapPaid = PROVIDER_INFO.proxyapi.chainModel ?? PROVIDER_INFO.proxyapi.models[0]
    const strongPaid = settings.model
    const strongFree = (settings.apiKeys['github-copilot'] ?? '').trim()
      ? (PROVIDER_INFO['github-copilot'].chainModel ?? undefined)
      : undefined
    const cheapFree = FALLBACK_CHAIN.filter((id) => (settings.apiKeys[id] ?? '').trim())
      .map((id) => PROVIDER_INFO[id].chainModel)
      .filter((m): m is string => Boolean(m))[0]
    const target = billing === 'paid'
      ? (complex ? strongPaid : cheapPaid)
      : (complex ? strongFree : cheapFree)
    if (!target) return
    const current = sessionModels[sessionId] ?? settings.model
    if (current === target) return
    try {
      await api.sessionModelSet(sessionId, target)
      setSessionModels((m) => ({ ...m, [sessionId]: target }))
    } catch {
      /* keep current model if switch failed */
    }
  }

  const drainQueue = async (): Promise<void> => {
    if (sendingRef.current) return
    sendingRef.current = true
    try {
      while (pendingRef.current.length > 0) {
        const next = pendingRef.current[0]
        pendingRef.current = pendingRef.current.slice(1)
        setPendingQueue(pendingRef.current)
        setChat((prev) => [
          ...prev,
          {
            key: `local-${Date.now()}`,
            role: 'user',
            content: next.content,
            ts: Date.now(),
            attachments: next.files.length > 0 ? next.files : undefined
          }
        ])
        setBusy(true)
        busyRef.current = true
        try {
          if (automation === 'auto') {
            await applyAutoModel(next.sessionId, next.content, next.files.length)
          }
          await api.sessionSend(next.sessionId, next.content, next.files)
        } catch (err) {
          appendSystemNotice(
            setChat,
            'err',
            `Ошибка отправки: ${err instanceof Error ? err.message : String(err)}`
          )
          setSessionBusy((prev) => {
            if (!(next.sessionId in prev)) return prev
            const nb = { ...prev }
            delete nb[next.sessionId]
            return nb
          })
          setSessionAnswered((prev) =>
            prev[next.sessionId] === true ? prev : { ...prev, [next.sessionId]: true }
          )
        } finally {
          setBusy(false)
          busyRef.current = false
        }
      }
    } finally {
      sendingRef.current = false
    }
  }
  drainRef.current = drainQueue

  const interrupt = async (): Promise<void> => {
    if (!activeId) return
    try {
      await api.sessionInterrupt(activeId)
    } catch {
      /* session may be finished already */
    }
  }

  const changeSessionModel = async (model: string): Promise<void> => {
    if (!activeId || !model) return
    const prev = sessionModels[activeId] ?? settings.model
    setSessionModels((m) => ({ ...m, [activeId]: model }))
    try {
      await api.sessionModelSet(activeId, model)
    } catch (err) {
      setSessionModels((m) => ({ ...m, [activeId]: prev }))
      appendSystemNotice(
        setChat,
        'mdlerr',
        `Не удалось сменить модель: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  const running = engine?.state === 'running'
  const stateLabels: Record<string, string> = {
    stopped: 'Движок остановлен',
    starting: 'Движок запускается…',
    running: 'Движок запущен',
    stopping: 'Движок останавливается…',
    error: 'Ошибка движка'
  }
  const activeSession = sessions.find((s) => s.id === activeId) ?? null
  const activeModel = sessionModels[activeId ?? ''] ?? activeSession?.model ?? settings.model
  const headerProvider: ProviderId = providerSwitching ? settingsDraft.provider : settings.provider
  const staticHeaderModels: ModelInfo[] = (PROVIDER_INFO[headerProvider]?.models ?? []).map((m) => ({
    id: m,
    label: modelShortLabel(m),
    providerID: headerProvider
  }))
  const headerModels = [
    ...staticHeaderModels,
    ...dynamicModels.filter(
      (m) => m.providerID === headerProvider && !staticHeaderModels.some((s) => s.id === m.id)
    )
  ]
  const headerModelOptions = headerModels
    .map((m) => m.id)
    .sort((a, b) => {
      const af = a.endsWith(':free') ? 0 : 1
      const bf = b.endsWith(':free') ? 0 : 1
      return af - bf || a.localeCompare(b)
    })
  if (activeModel && !headerModelOptions.includes(activeModel)) {
    headerModelOptions.unshift(activeModel)
  }
  const engineStatusText = running
    ? `Движок запущен · порт ${engine?.port ?? '?'}`
    : engine
      ? stateLabels[engine.state] ?? `Состояние: ${engine.state}`
      : 'Движок не запущен'

  return (
    <div style={{ display: 'flex', height: '100vh', background: c.bg, color: c.text, fontFamily: 'system-ui, sans-serif', overflow: 'hidden' }}>
      <aside
        style={{
          width: 296,
          flexShrink: 0,
          background: c.sidebarBg,
          borderRight: `1px solid ${c.border}`,
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        <div style={{ padding: '16px 16px 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src={logoUrl} alt="MILUTTI" height={18} style={{ display: 'block', flexShrink: 0, width: 'auto' }} />
          <span style={{ fontSize: 18, fontWeight: 700, lineHeight: 1 }}>
            MILUTTI<span style={{ fontSize: 10, verticalAlign: 'super' }}>®</span>
          </span>
        </div>

        <button
          onClick={() => {
            void createSession()
          }}
          disabled={!running}
          style={{ ...navItemBase, color: c.text, opacity: running ? 1 : 0.5 }}
        >
          <span style={{ color: c.textSecondary, display: 'flex' }}>
            <IconPencil />
          </span>
          Новый чат
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 16px 6px',
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: c.textSecondary
          }}
        >
          ПРОЕКТЫ
          <button
            onClick={() => {
              void addProject()
            }}
            title="Добавить папку проекта"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              borderRadius: 6,
              border: 'none',
              background: 'transparent',
              color: c.textSecondary,
              cursor: 'pointer'
            }}
          >
            <IconPlus />
          </button>
        </div>

        <div>
          {projects.length === 0 && (
            <div style={{ padding: '2px 16px 6px', fontSize: 12.5, color: c.textSecondary }}>
              Папок ещё нет — добавьте через «+»
            </div>
          )}
          {projects.map((p) => {
            const selected = activeProject?.id === p.id
            const pBusy = Object.keys(sessionBusy).some(
              (sid) => sessionBusy[sid] && sessionProject[sid] === p.id
            )
            const pAnswered =
              !pBusy &&
              Object.keys(sessionProject).some(
                (sid) => sessionProject[sid] === p.id && sessionAnswered[sid] === true
              )
            return (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  width: 'calc(100% - 16px)',
                  margin: '0 8px',
                  borderRadius: 8,
                  background: selected ? c.selected : 'transparent'
                }}
                onMouseEnter={(e) => {
                  if (!selected) e.currentTarget.style.background = c.hover
                }}
                onMouseLeave={(e) => {
                  if (!selected) e.currentTarget.style.background = 'transparent'
                }}
              >
                <button
                  onClick={() => selectProject(p)}
                  title={p.path}
                  style={{ ...navItemBase, flex: 1, color: c.text, fontWeight: selected ? 600 : 400, minWidth: 0 }}
                >
                  <span style={{ color: c.textSecondary, display: 'flex', flexShrink: 0, width: 15, justifyContent: 'center' }}>
                    {pBusy ? (
                      <BusyIcon c={c} />
                    ) : pAnswered ? (
                      <AnsweredIcon c={c} />
                    ) : (
                      <IconFolder />
                    )}
                  </span>
                  {renaming?.kind === 'project' && renaming.id === p.id ? (
                    renderRenameInput('project', p.id)
                  ) : (
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                  )}
                </button>
                <button
                  onClick={() => {
                    void renameProject(p)
                  }}
                  title="Переименовать проект"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: c.textSecondary,
                    cursor: 'pointer',
                    padding: '4px 6px',
                    display: 'flex',
                    flexShrink: 0
                  }}
                >
                  <IconPencilSmall />
                </button>
                <button
                  onClick={() => {
                    void removeProject(p.id)
                  }}
                  title="Убрать проект из списка"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: c.textSecondary,
                    fontSize: 14,
                    cursor: 'pointer',
                    padding: '4px 8px 4px 2px',
                    flexShrink: 0
                  }}
                >
                  ×
                </button>
              </div>
            )
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 16px 6px',
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: c.textSecondary
          }}
        >
          ЧАТЫ{activeProject ? ` · ${activeProject.name}` : ''}
          <button
            onClick={() => {
              void createSession()
            }}
            disabled={!running}
            title="Новый чат"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              borderRadius: 6,
              border: 'none',
              background: 'transparent',
              color: c.textSecondary,
              cursor: running ? 'pointer' : 'default'
            }}
          >
            <IconPlus />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          {sessions.length === 0 && (
            <div style={{ padding: '6px 16px', fontSize: 12.5, color: c.textSecondary }}>
              {running ? 'Чатов пока нет' : 'Движок запускается…'}
            </div>
          )}
          {sessions.map((s) => {
            const selected = s.id === activeId
            const sBusy = sessionBusy[s.id] === true
            const sAnswered = !sBusy && sessionAnswered[s.id] === true
            return (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  width: 'calc(100% - 16px)',
                  margin: '0 8px',
                  borderRadius: 8,
                  background: selected ? c.selected : 'transparent'
                }}
                onMouseEnter={(e) => {
                  if (!selected) e.currentTarget.style.background = c.hover
                }}
                onMouseLeave={(e) => {
                  if (!selected) e.currentTarget.style.background = 'transparent'
                }}
              >
                <button
                  onClick={() => {
                    void selectChat(s.id)
                  }}
                  style={{ ...navItemBase, flex: 1, color: c.text, fontWeight: selected ? 600 : 400, minWidth: 0 }}
                >
                  <span style={{ color: c.textSecondary, display: 'flex', flexShrink: 0, width: 15, justifyContent: 'center' }}>
                    {sBusy ? (
                      <BusyIcon c={c} />
                    ) : sAnswered ? (
                      <AnsweredIcon c={c} />
                    ) : (
                      <IconChat />
                    )}
                  </span>
                  {renaming?.kind === 'chat' && renaming.id === s.id ? (
                    renderRenameInput('chat', s.id)
                  ) : (
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
                  )}
                </button>
                <button
                  onClick={() => {
                    void renameChat(s.id, s.title)
                  }}
                  title="Переименовать чат"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: c.textSecondary,
                    cursor: 'pointer',
                    padding: '4px 6px',
                    display: 'flex',
                    flexShrink: 0
                  }}
                >
                  <IconPencilSmall />
                </button>
                <button
                  onClick={() => {
                    void deleteChat(s.id)
                  }}
                  title="Удалить чат"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: c.textSecondary,
                    fontSize: 14,
                    cursor: 'pointer',
                    padding: '4px 8px 4px 2px',
                    flexShrink: 0
                  }}
                >
                  ×
                </button>
              </div>
            )
          })}
        </div>

        <div style={{ borderTop: `1px solid ${c.border}`, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: c.accent,
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 13,
                fontWeight: 700,
                flexShrink: 0
              }}
            >
              С
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>Локальный движок</span>
              <span style={{ fontSize: 11, color: c.textSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {status || engineStatusText}
              </span>
            </div>
            <button
              onClick={() => setView(view === 'settings' ? 'chat' : 'settings')}
              title="Настройки"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 8,
                border: `1px solid ${view === 'settings' ? c.accent : c.border}`,
                background: 'transparent',
                color: view === 'settings' ? c.accent : c.textSecondary,
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <IconSettings />
            </button>
          </div>
        </div>
      </aside>

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {update.state !== 'idle' &&
          update.state !== 'checking' &&
          update.state !== 'not-available' && (
            <UpdateBanner
              status={update}
              dismissed={updateDismissed}
              palette={c}
              onDismiss={() => setUpdateDismissed(true)}
              onDownload={() => {
                void api.updateDownload()
              }}
              onInstall={() => {
                void api.updateInstall()
              }}
            />
          )}
        {view === 'settings' ? (
          <SettingsView
            c={c}
            draft={settingsDraft}
            saved={settings}
            busy={settingsBusy}
            notice={settingsNotice}
            engineState={engine?.state ?? 'stopped'}
            onDraftChange={setSettingsDraft}
            onPickProvider={pickProvider}
            onSave={() => {
              void saveSettings()
            }}
            onNoticeClear={resetSettingsNotice}
            onBack={() => setView('chat')}
          />
        ) : (
          <>
        <header
          style={{
            height: 52,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 20px',
            borderBottom: `1px solid ${c.border}`
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {activeSession?.title ?? 'Новый чат'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <div
              style={{
                display: 'flex',
                border: `1px solid ${c.border}`,
                borderRadius: 8,
                overflow: 'hidden'
              }}
              title={`${BILLING_INFO[billing].hint}. ${AUTOMATION_INFO[automation].hint}`}
            >
              {(['paid', 'free'] as BillingMode[]).map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    void switchBilling(id)
                  }}
                  disabled={toggleSwitching || providerSwitching}
                  title={BILLING_INFO[id].hint}
                  style={{
                    border: 'none',
                    padding: '5px 12px',
                    fontSize: 12,
                    fontFamily: 'inherit',
                    cursor: toggleSwitching || providerSwitching ? 'default' : 'pointer',
                    background: billing === id ? c.accent : c.inputBg,
                    color: billing === id ? '#fff' : c.textSecondary,
                    fontWeight: billing === id ? 600 : 400
                  }}
                >
                  {BILLING_INFO[id].label}
                </button>
              ))}
            </div>
            <div
              style={{
                display: 'flex',
                border: `1px solid ${c.border}`,
                borderRadius: 8,
                overflow: 'hidden'
              }}
              title={AUTOMATION_INFO[automation].hint}
            >
              {(['auto', 'manual'] as AutomationMode[]).map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    void switchAutomation(id)
                  }}
                  disabled={toggleSwitching || providerSwitching}
                  title={AUTOMATION_INFO[id].hint}
                  style={{
                    border: 'none',
                    padding: '5px 12px',
                    fontSize: 12,
                    fontFamily: 'inherit',
                    cursor: toggleSwitching || providerSwitching ? 'default' : 'pointer',
                    background: automation === id ? c.accent : c.inputBg,
                    color: automation === id ? '#fff' : c.textSecondary,
                    fontWeight: automation === id ? 600 : 400
                  }}
                >
                  {AUTOMATION_INFO[id].label}
                </button>
              ))}
            </div>
            <select
              value={headerProvider}
              onChange={(e) => {
                void changeProvider(e.target.value as ProviderId)
              }}
              disabled={providerSwitching}
              title="Провайдер LLM"
              style={{
                border: `1px solid ${c.border}`,
                borderRadius: 8,
                background: c.inputBg,
                color: c.text,
                fontSize: 12,
                fontFamily: 'inherit',
                padding: '5px 8px',
                outline: 'none',
                maxWidth: 220
              }}
            >
              {(Object.keys(PROVIDER_INFO) as ProviderId[])
                .filter((id) => id === settings.provider || (settings.apiKeys[id] ?? '').trim().length > 0)
                .map((id) => (
                  <option key={id} value={id}>
                    {PROVIDER_INFO[id].label}
                  </option>
                ))}
            </select>
            <select
              value={activeModel}
              onChange={(e) => {
                void changeSessionModel(e.target.value)
              }}
              disabled={!activeId || providerSwitching}
              title="Модель этого чата"
              style={{
                border: `1px solid ${c.border}`,
                borderRadius: 8,
                background: c.inputBg,
                color: c.text,
                fontSize: 12,
                fontFamily: 'inherit',
                padding: '5px 8px',
                outline: 'none',
                maxWidth: 260
              }}
            >
              {headerModelOptions.map((m) => (
                <option key={m} value={m} style={isFreeModel(m) ? freeOptionStyle(c) : undefined}>
                  {modelShortLabel(m)}
                </option>
              ))}
            </select>
            <button
              onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark', true)}
              title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 8,
                border: `1px solid ${c.border}`,
                background: 'transparent',
                color: c.textSecondary,
                cursor: 'pointer'
              }}
            >
              {theme === 'dark' ? <IconSun /> : <IconMoon />}
            </button>
          </div>
        </header>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          <div style={{ maxWidth: 860, margin: '0 auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {chat.length === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: 120, gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>{activeSession ? 'Начните беседу' : 'Выберите сессию слева'}</span>
                <span style={{ fontSize: 13, color: c.textSecondary }}>
                  {activeSession ? 'Напишите сообщение ассистенту ниже' : 'Или создайте новую через «Новый чат»'}
                </span>
              </div>
            )}
            {chat.map((entry) => {
              const timeLine = (
                <div
                  style={{
                    fontSize: 11,
                    color: c.textSecondary,
                    marginTop: 4,
                    userSelect: 'none'
                  }}
                >
                  {formatMessageTime(entry.ts)}
                </div>
              )
              if (entry.role === 'user') {
                return (
                  <div key={entry.key} style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <div
                      style={{
                        maxWidth: '72%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-end'
                      }}
                    >
                      <div
                        style={{
                          background: c.userBubble,
                          borderRadius: 14,
                          padding: '10px 14px',
                          fontSize: 14,
                          lineHeight: 1.55,
                          whiteSpace: 'pre-wrap',
                          maxWidth: '100%'
                        }}
                      >
                        {entry.attachments && entry.attachments.length > 0 && (
                          <AttachmentStrip attachments={entry.attachments} c={c} />
                        )}
                        {entry.content || '…'}
                      </div>
                      {timeLine}
                    </div>
                  </div>
                )
              }
              if (entry.role === 'system') {
                return (
                  <div
                    key={entry.key}
                    style={{
                      background: c.errorBg,
                      color: c.errorText,
                      borderRadius: 10,
                      padding: '10px 14px',
                      fontSize: 13,
                      lineHeight: 1.5,
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    {entry.content}
                    {timeLine}
                  </div>
                )
              }
              return (
                <div key={entry.key} style={{ fontSize: 14, lineHeight: 1.6 }}>
                  {entry.attachments && entry.attachments.length > 0 && (
                    <AttachmentStrip attachments={entry.attachments} c={c} />
                  )}
                  {(() => {
                    const tc = parseRawToolJson(entry.content)
                    if (tc) return <ToolCallChip tool={tc.tool} raw={entry.content} c={c} />
                    return <div style={{ whiteSpace: 'pre-wrap' }}>{entry.content || '…'}</div>
                  })()}
                  {timeLine}
                </div>
              )
            })}
            {busy && <TypingIndicator c={c} />}
            <style>{typingKeyframes}</style>
            <div ref={chatEndRef} />
          </div>
        </div>

        <div style={{ flexShrink: 0, padding: '12px 24px 20px' }}>
          <div
            style={{
              maxWidth: 860,
              margin: '0 auto',
              border: `1px solid ${c.border}`,
              borderRadius: 18,
              background: c.inputBg,
              padding: '10px 12px 10px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}
          >
            <textarea
              ref={draftRef}
              value={draft}
              rows={1}
              onChange={(e) => {
                setDraft(e.target.value)
                const el = e.target
                el.style.height = 'auto'
                el.style.height = `${Math.min(el.scrollHeight, 180)}px`
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
              onPaste={(e) => {
                const items = e.clipboardData?.files
                if (items && items.length > 0) {
                  e.preventDefault()
                  void handleFiles(items)
                }
              }}
              onDrop={(e) => {
                const files = e.dataTransfer?.files
                if (files && files.length > 0) {
                  e.preventDefault()
                  void handleFiles(files)
                }
                if (e.dataTransfer && e.dataTransfer.items.length > 0) {
                  e.preventDefault()
                }
              }}
              placeholder={activeId ? 'Сообщение для ассистента…' : 'Сначала выберите или создайте сессию'}
              disabled={!activeId}
              style={{
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: c.text,
                fontSize: 14,
                fontFamily: 'inherit',
                padding: '4px 0',
                resize: 'none',
                overflowY: 'auto',
                maxHeight: 180,
                lineHeight: '20px'
              }}
            />
            {attachments.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {attachments.map((a, i) => {
                  const mime = attachmentMime(a.uri)
                  return (
                    <div
                      key={`${a.name ?? ''}-${i}`}
                      style={{ position: 'relative' }}
                    >
                      {isImageMime(mime) ? (
                        <img
                          src={a.uri}
                          alt={a.name ?? 'image'}
                          style={{
                            width: 64,
                            height: 64,
                            objectFit: 'cover',
                            borderRadius: 10,
                            border: `1px solid ${c.border}`,
                            display: 'block'
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            height: 64,
                            padding: '0 12px',
                            borderRadius: 10,
                            border: `1px solid ${c.border}`,
                            background: c.hover,
                            maxWidth: 220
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
                              fontSize: 12,
                              color: c.text,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {a.name ?? 'файл'}
                          </span>
                        </div>
                      )}
                      <button
                        onClick={() =>
                          setAttachments((prev) => prev.filter((_, idx) => idx !== i))
                        }
                        title="Убрать"
                        style={{
                          position: 'absolute',
                          top: -6,
                          right: -6,
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          border: 'none',
                          background: c.text,
                          color: c.inputBg,
                          fontSize: 11,
                          lineHeight: 1,
                          cursor: 'pointer',
                          padding: 0
                        }}
                      >
                        ×
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!activeId || busy}
                  title="Прикрепить файл"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    border: `1px solid ${c.border}`,
                    background: c.inputBg,
                    color: activeId && !busy ? c.text : c.disabledIcon,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 15,
                    lineHeight: 1,
                    padding: 0,
                    cursor: activeId && !busy ? 'pointer' : 'default'
                  }}
                >
                  ＋
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    void handleFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
                <span
                  style={{
                    fontSize: 12,
                    color: busy ? c.accent : c.textSecondary,
                    animation: busy ? 'svoyPulse 1.5s ease-in-out infinite' : undefined
                  }}
                >
                  {busy ? 'Ассистент отвечает…' : 'Enter — отправить, Shift+Enter — новая строка'}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {busy && activeId && (
                  <button
                    onClick={() => void interrupt()}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      border: `1px solid ${c.border}`,
                      background: c.inputBg,
                      color: c.text,
                      borderRadius: 8,
                      padding: '5px 10px',
                      fontSize: 12,
                      fontFamily: 'inherit',
                      cursor: 'pointer'
                    }}
                  >
                    <IconStop />
                    Стоп
                  </button>
                )}
                <button
                  onClick={() => void send()}
                  disabled={!activeId || (!draft.trim() && attachments.length === 0) || busy}
                  title="Отправить"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: 'none',
                    background:
                      activeId && (draft.trim() || attachments.length > 0) && !busy
                        ? c.accent
                        : c.disabledBtn,
                    color:
                      activeId && (draft.trim() || attachments.length > 0) && !busy
                        ? '#fff'
                        : c.disabledIcon,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor:
                      activeId && (draft.trim() || attachments.length > 0) && !busy
                        ? 'pointer'
                        : 'default'
                  }}
                >
                  <IconArrowUp />
                </button>
              </div>
            </div>
          </div>
        </div>
      </>
        )}
      </main>
    </div>
  )
}

export default App
