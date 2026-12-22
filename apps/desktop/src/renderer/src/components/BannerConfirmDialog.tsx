import type { ReactElement } from 'react'
import type { Palette } from '../lib/theme'
import type { BannerCommand } from '../lib/bannerCommands'

interface Props {
  palette: Palette
  command: BannerCommand
  hasPhoto?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Подтверждение платного фона для баннера, вызванного командой из чата. */
export function BannerConfirmDialog({ palette: c, command, hasPhoto, onConfirm, onCancel }: Props): ReactElement {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 110,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(0,0,0,0.5)'
      }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel() }}
    >
      <div
        style={{
          width: 'min(460px, calc(100vw - 40px))',
          background: c.bg, border: `1px solid ${c.border}`,
          borderRadius: 12, padding: 22, color: c.text
        }}
      >
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 8 }}>
          Баннер {command.size} — {command.cost} ₽
        </div>
        <div style={{ fontSize: 13, color: c.textSecondary, lineHeight: 1.5, marginBottom: 14 }}>
          Запросы идут через Milutti, без VPN. Сумма спишется с баланса аккаунта;
          если генерация не удастся, деньги вернутся. Надписи рисует модель,
          а юртекст добавляется кодом.
        </div>
        {(command.backgroundPrompt || hasPhoto) && (
          <div
            style={{
              padding: 10, borderRadius: 8, background: c.inputBg,
              border: `1px solid ${c.border}`, fontSize: 13,
              lineHeight: 1.5, marginBottom: 14, maxHeight: 120, overflowY: 'auto'
            }}
          >
            {hasPhoto
              ? 'Фон будет нарисован без предметов, а твой товар наложен поверх без искажений.'
              : `Фон: ${command.backgroundPrompt}`}
          </div>
        )}
        <div style={{ fontSize: 12, color: c.textSecondary, marginBottom: 18 }}>
          Модель: {command.model}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button
            onClick={onCancel}
            style={{
              padding: '8px 16px', borderRadius: 8, border: `1px solid ${c.border}`,
              background: 'transparent', color: c.textSecondary,
              cursor: 'pointer', fontFamily: 'inherit', fontSize: 13
            }}
          >
            Отмена
          </button>
          <button
            onClick={onConfirm}
            style={{
              padding: '8px 16px', borderRadius: 8, border: 'none',
              background: c.accent, color: c.bg, cursor: 'pointer',
              fontFamily: 'inherit', fontSize: 13, fontWeight: 600
            }}
          >
            Списать {command.cost} ₽ и собрать
          </button>
        </div>
      </div>
    </div>
  )
}
