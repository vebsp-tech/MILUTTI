import type { ReactElement } from 'react'
import type { UpdateStatus } from '@milutti/shared'
import type { Palette } from '../lib/theme'

export function UpdateBanner({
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
}): ReactElement | null {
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
