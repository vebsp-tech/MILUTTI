import type { ChangeEvent, CSSProperties, ReactElement } from 'react'
import { useEffect, useState } from 'react'
import {
  DEFAULT_SETTINGS,
  MILUTTI_LOGO,
  PROVIDER_INFO,
  PROVIDER_LOGOS,
  SOCIAL_LOGOS,
  SOCIAL_NETWORKS,
  isPreferredModel,
  sortPreferredModels,
  type AppSettings,
  type EngineStatus,
  type IpcApi,
  type ProviderId,
  type SocialNetworkId
} from '@milutti/shared'
import { BrandLogo } from './BrandLogo'
import { IconBack } from './Icons'
import type { Palette } from '../lib/theme'
import { startupLabel } from '../lib/uiFormat'

const SETTINGS_TAB_KEY = 'milutti-settings-tab'
type SettingsTab = 'general' | 'providers' | 'social'

function initialTab(): SettingsTab {
  try {
    const value = localStorage.getItem(SETTINGS_TAB_KEY)
    if (value === 'general' || value === 'providers' || value === 'social') return value
  } catch {
    /* хранилище недоступно — начинаем с первой вкладки */
  }
  return 'general'
}

export function SettingsView({
  c,
  api,
  fontOptions,
  draft,
  saved,
  busy,
  notice,
  engineState,
  isSuperAdmin,
  onTestSound,
  onDraftChange,
  onPickProvider,
  onModelsFetch,
  onSave,
  onNoticeClear,
  onBack
}: {
  c: Palette
  api: IpcApi
  fontOptions: Array<{ value: string; label: string }>
  draft: AppSettings
  saved: AppSettings
  busy: boolean
  notice: { kind: 'ok' | 'err'; text: string } | null
  engineState: EngineStatus['state']
  isSuperAdmin: boolean
  onTestSound: () => void
  onDraftChange: (s: AppSettings) => void
  onPickProvider: (p: ProviderId) => void
  onModelsFetch: (provider: ProviderId, apiKey: string) => Promise<string[]>
  onSave: () => void
  onNoticeClear: () => void
  onBack: () => void
}): ReactElement {
  const meta = PROVIDER_INFO[draft.provider]
  const [tab, setTabState] = useState<SettingsTab>(initialTab)
  const setTab = (next: SettingsTab): void => {
    setTabState(next)
    try {
      localStorage.setItem(SETTINGS_TAB_KEY, next)
    } catch {
      /* вкладка просто не запомнится */
    }
  }
  const [models, setModels] = useState<string[]>([])
  const [modelsError, setModelsError] = useState('')
  // Список моделей принадлежит конкретному провайдеру: при смене провайдера
  // старый каталог показывать нельзя (иначе счётчик врёт, как с 887 моделями).
  useEffect(() => {
    setModels([])
    setModelsError('')
  }, [draft.provider])
  const vip = draft.vipMode
  /** Провайдеры, ключи и прокси настраиваются только в PRO-режиме. */
  const pro = vip && isSuperAdmin
  const dirty =
    draft.vipMode !== saved.vipMode ||
    draft.provider !== saved.provider ||
    draft.apiKey !== saved.apiKey ||
    draft.model !== saved.model ||
    draft.proxyUrl !== saved.proxyUrl ||
    draft.launchOnStartup !== saved.launchOnStartup ||
    draft.accentColor !== saved.accentColor ||
    draft.fontFamily !== saved.fontFamily ||
    draft.fontSize !== saved.fontSize ||
    JSON.stringify(draft.apiKeys) !== JSON.stringify(saved.apiKeys) ||
    JSON.stringify(draft.socialKeys) !== JSON.stringify(saved.socialKeys)
  const apiKeyNeeded = pro && meta.envKey !== ''

  const fieldStyle: CSSProperties = {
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

  const selectProvider = (e: ChangeEvent<HTMLSelectElement>): void =>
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

      <div style={{ display: 'flex', gap: 4, padding: '10px 20px 0', borderBottom: `1px solid ${c.border}` }}>
        {([
          ['general', 'Общие'],
          ['providers', 'Провайдеры LLM'],
          ['social', 'Соцсети']
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            style={{
              padding: '8px 14px',
              borderRadius: '8px 8px 0 0',
              border: 'none',
              borderBottom: `2px solid ${tab === id ? c.accent : 'transparent'}`,
              background: tab === id ? c.sidebarBg : 'transparent',
              color: tab === id ? c.text : c.textSecondary,
              fontSize: 13,
              fontWeight: tab === id ? 600 : 400,
              cursor: 'pointer',
              fontFamily: 'inherit'
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ maxWidth: 680, margin: '0 auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {tab === 'general' && (<>
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Оформление</span>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, color: c.textSecondary }}>Шрифт интерфейса</span>
              <select
                value={draft.fontFamily}
                onChange={(e) => onDraftChange({ ...draft, fontFamily: e.target.value })}
                style={fieldStyle}
              >
                {fontOptions.map((f) => (
                  <option key={f.value} value={f.value}>{f.label}</option>
                ))}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, color: c.textSecondary }}>
                Размер шрифта: {draft.fontSize} px
              </span>
              <input
                type="range"
                min={11}
                max={22}
                step={1}
                value={draft.fontSize}
                onChange={(e) => onDraftChange({ ...draft, fontSize: Number(e.target.value) })}
                style={{ width: '100%', accentColor: c.accent, cursor: 'pointer' }}
              />
            </label>
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                border: `1px solid ${c.border}`,
                background: c.sidebarBg,
                fontFamily: draft.fontFamily,
                fontSize: draft.fontSize,
                color: c.text,
                lineHeight: 1.5
              }}
            >
              Предпросмотр: Съешь же ещё этих мягких французских булок, да выпей чаю. 1234567890
            </div>
            <span style={{ fontSize: 11, color: c.textSecondary }}>
              Изменения видны сразу; чтобы сохранить — нажми «Сохранить» внизу.
            </span>
          </section>

          {isSuperAdmin && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={draft.vipMode}
                  onChange={(e) => {
                    onDraftChange({ ...draft, vipMode: e.target.checked })
                    setModels([])
                    setModelsError('')
                  }}
                  style={{ width: 16, height: 16, accentColor: c.accent, cursor: 'pointer' }}
                />
                <span style={{ fontSize: 13, fontWeight: 600 }}>PRO-режим — прямая работа с провайдерами</span>
              </label>
              <span style={{ fontSize: 12, color: c.textSecondary }}>
                Все провайдеры и все модели вручную.
              </span>
            </section>
          )}

          </>)}

          {tab === 'providers' && (<>
          {pro && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Провайдер LLM</span>
            {(Object.keys(PROVIDER_INFO) as ProviderId[])
              .filter((id) => pro)
              .map((id) => {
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
                    <BrandLogo
                      url={PROVIDER_LOGOS[id]}
                      src={id === 'proxyapi' ? MILUTTI_LOGO : undefined}
                      label={info.label}
                      api={api}
                      tint={['groq', 'cerebras', 'openai', 'yandexgpt'].includes(id) ? c.text : undefined}
                      size={22}
                    />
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
          )}

          {pro && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>Модель (любая из каталога провайдера)</span>
              <input
                list="vip-model-list"
                value={draft.model}
                onChange={(e) => onDraftChange({ ...draft, model: e.target.value.trim() })}
                placeholder="например openai/gpt-5.4 или proxyapi/tencent/hy4-flash"
                style={fieldStyle}
                spellCheck={false}
              />
              <datalist id="vip-model-list">
                {models.map((m) => <option key={m} value={m} />)}
              </datalist>
              {(() => {
                const preferred = sortPreferredModels(
                  draft.provider,
                  PROVIDER_INFO[draft.provider].models.filter((m) =>
                    isPreferredModel(draft.provider, m)
                  )
                )
                if (!preferred.length) return null
                return (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span style={{ fontSize: 11, color: c.textSecondary }}>Рекомендуем:</span>
                    {preferred.map((m) => (
                      <button
                        key={m}
                        onClick={() => onDraftChange({ ...draft, model: m })}
                        style={{
                          fontSize: 11, padding: '4px 8px', borderRadius: 6,
                          border: `1px solid ${c.goodText}`,
                          background: c.goodBg, color: c.goodText,
                          cursor: 'pointer', fontFamily: 'inherit'
                        }}
                        title="Нажми, чтобы выбрать эту модель"
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )
              })()}
              <button
                onClick={async () => {
                  setModelsError('')
                  try {
                    // Legacy-поле apiKey относится к тому провайдеру, который
                    // был выбран раньше: для OpenCode оно давало чужой ключ и 401.
                    const key = draft.apiKeys[draft.provider]?.trim() ||
                      (draft.provider === 'opencode' ? '' : draft.apiKey?.trim() || '')
                    const found = await onModelsFetch(draft.provider, key)
                    setModels(found)
                    if (!found.length) setModelsError('Провайдер вернул пустой список')
                  } catch (err) {
                    setModelsError(err instanceof Error ? err.message : String(err))
                  }
                }}
                style={{
                  alignSelf: 'flex-start',
                  fontSize: 12,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: `1px solid ${c.border}`,
                  background: 'transparent',
                  color: c.text,
                  cursor: 'pointer',
                  fontFamily: 'inherit'
                }}
              >
                Загрузить все модели провайдера
              </button>
              {modelsError && (
                <span style={{ fontSize: 12, color: c.errorText }}>{modelsError}</span>
              )}
              {models.length > 0 && (
                <span style={{ fontSize: 12, color: c.textSecondary }}>Загружено моделей: {models.length}</span>
              )}
            </section>
          )}

          {pro && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Платный доступ без VPN</span>
            <span style={{ fontSize: 12, color: c.textSecondary }}>
              Ключ ProxyAPI нужен только в PRO-режиме. В обычном режиме запросы идут через аккаунт Milutti, генерация — с баланса.
            </span>
            <input
              type="password"
              value={draft.apiKeys.proxyapi ?? ''}
              onChange={(e) =>
                onDraftChange({
                  ...draft,
                  apiKeys: { ...draft.apiKeys, proxyapi: e.target.value }
                })
              }
              placeholder="Ключ доступа"
              style={fieldStyle}
            />
            <button
              onClick={() => window.open('https://proxyapi.ru', '_blank', 'noopener')}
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
              Где взять ключ
            </button>
          </section>
          )}

          </>)}

          {tab === 'general' && (<>
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              onClick={onTestSound}
              style={{
                alignSelf: 'flex-start',
                fontSize: 12,
                padding: '6px 12px',
                borderRadius: 8,
                border: `1px solid ${c.border}`,
                background: 'transparent',
                color: c.text,
                cursor: 'pointer',
                fontFamily: 'inherit'
              }}
            >
              Проверить звук оповещения
            </button>
          </section>

          </>)}

          {tab === 'providers' && (<>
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

          </>)}

          {tab === 'general' && (<>
          {pro && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Прокси (необязательно)</span>
            <input
              value={draft.proxyUrl}
              onChange={(e) => onDraftChange({ ...draft, proxyUrl: e.target.value })}
              placeholder="http://127.0.0.1:7890"
              style={fieldStyle}
            />
          </section>
          )}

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
                {startupLabel()}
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

          </>)}

          {tab === 'social' && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Соцсети для контент-завода</span>
            <span style={{ fontSize: 12, color: c.textSecondary }}>
              Ключи хранятся локально и пока не используются для публикации — только заготавливаются.
            </span>
            {(Object.keys(SOCIAL_NETWORKS) as SocialNetworkId[]).map((id) => {
              const info = SOCIAL_NETWORKS[id]
              return (
                <div key={id} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px', borderRadius: 10, border: `1px solid ${c.border}` }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <BrandLogo url={SOCIAL_LOGOS[id]} label={info.label} api={api} size={20} />
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{info.label}</span>
                    </span>
                    {info.keysUrl && (
                      <span
                        onClick={() => window.open(info.keysUrl, '_blank', 'noopener')}
                        style={{ fontSize: 11, color: c.accent, textDecoration: 'underline', cursor: 'pointer' }}
                      >
                        Где взять ключ →
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: 11, color: c.textSecondary }}>{info.hint}</span>
                  <input
                    type="password"
                    value={draft.socialKeys?.[id] ?? ''}
                    onChange={(e) => onDraftChange({
                      ...draft,
                      socialKeys: { ...(draft.socialKeys ?? {}), [id]: e.target.value }
                    })}
                    placeholder="Ключ или токен"
                    style={fieldStyle}
                  />
                </div>
              )
            })}
          </section>
          )}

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
