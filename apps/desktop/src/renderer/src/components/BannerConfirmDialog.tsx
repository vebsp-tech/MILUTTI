import { useState, type ReactElement } from 'react'
import {
  BANNER_INTEGRATE_MODEL,
  BANNER_INTEGRATE_QUALITIES,
  type BannerIntegrateQuality
} from '@milutti/shared'
import type { Palette } from '../lib/theme'
import {
  bannerIntegrateCost,
  bannerInpaintCost,
  type BannerCommand
} from '../lib/bannerCommands'

interface Props {
  palette: Palette
  command: BannerCommand
  hasPhoto?: boolean
  onConfirm: (command: BannerCommand) => void
  onCancel: () => void
}

type ProductMode = BannerCommand['productMode']

const MODES: Array<{ value: ProductMode; label: string; hint: string }> = [
  {
    value: 'model',
    label: 'Маска и вклейка',
    hint: 'Модель подстраивает ткань, пиксели изделия остаются как на фото.'
  },
  {
    value: 'local',
    label: 'Локальное наложение',
    hint: 'Без второго платного прохода, но ткань вокруг не перерисовывается.'
  },
  {
    value: 'integrate',
    label: 'Вписать в сцену',
    hint: 'Модель сама рисует товар со светом и тенью — без эффекта наклейки.'
  }
]

/** Подтверждение платного фона для баннера, вызванного командой из чата. */
export function BannerConfirmDialog({ palette: c, command, hasPhoto, onConfirm, onCancel }: Props): ReactElement {
  const [mode, setMode] = useState<ProductMode>(command.productMode)
  const [quality, setQuality] = useState<BannerIntegrateQuality>(command.integrateQuality ?? 'hd')

  const cost = !hasPhoto
    ? command.cost
    : mode === 'integrate'
      ? bannerIntegrateCost(quality)
      : command.cost + (mode === 'model' ? bannerInpaintCost() : 0)
  const model = hasPhoto && mode === 'integrate' ? BANNER_INTEGRATE_MODEL : command.model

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
          width: 'min(480px, calc(100vw - 40px))',
          background: c.bg, border: `1px solid ${c.border}`,
          borderRadius: 12, padding: 22, color: c.text
        }}
      >
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 8 }}>
          Баннер {command.size} — {cost} ₽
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
              lineHeight: 1.5, marginBottom: 14, maxHeight: 100, overflowY: 'auto'
            }}
          >
            {hasPhoto
              ? mode === 'integrate'
                ? 'Товар будет вырезан локально, а модель нарисует его прямо в сцене — отдельный фон не генерируется.'
                : mode === 'local'
                  ? 'Фон будет нарисован без предметов, а твой товар наложен поверх локально — без перерисовки ткани.'
                  : 'Фон будет нарисован без предметов, а твой товар наложен поверх без искажений.'
              : `Фон: ${command.backgroundPrompt}`}
          </div>
        )}
        {hasPhoto && (
          <div style={{ marginBottom: 14, display: 'grid', gap: 8 }}>
            {MODES.map((item) => (
              <label
                key={item.value}
                style={{ display: 'flex', gap: 9, alignItems: 'flex-start', fontSize: 13, lineHeight: 1.4, cursor: 'pointer' }}
              >
                <input
                  type="radio"
                  name="banner-product-mode"
                  checked={mode === item.value}
                  onChange={() => setMode(item.value)}
                  style={{ accentColor: c.accent, marginTop: 2 }}
                />
                <span>
                  <strong>{item.label}</strong>
                  <span style={{ display: 'block', color: c.textSecondary }}>{item.hint}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        {hasPhoto && mode === 'integrate' && (
          <div
            style={{
              marginBottom: 14, padding: 10, borderRadius: 8,
              border: `1px solid ${c.border}`, fontSize: 13
            }}
          >
            <div style={{ marginBottom: 8, color: c.textSecondary }}>Качество генерации:</div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              {(Object.keys(BANNER_INTEGRATE_QUALITIES) as BannerIntegrateQuality[]).map((key) => (
                <label key={key} style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="banner-integrate-quality"
                    checked={quality === key}
                    onChange={() => setQuality(key)}
                    style={{ accentColor: c.accent }}
                  />
                  <span>
                    {BANNER_INTEGRATE_QUALITIES[key].label} · {BANNER_INTEGRATE_QUALITIES[key].size} · {bannerIntegrateCost(key)} ₽
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div style={{ fontSize: 12, color: c.textSecondary, marginBottom: 18 }}>
          Модель: {model}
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
            onClick={() => onConfirm({ ...command, productMode: mode, integrateQuality: quality })}
            style={{
              padding: '8px 16px', borderRadius: 8, border: 'none',
              background: c.accent, color: c.bg, cursor: 'pointer',
              fontFamily: 'inherit', fontSize: 13, fontWeight: 600
            }}
          >
            Списать {cost} ₽ и собрать
          </button>
        </div>
      </div>
    </div>
  )
}
