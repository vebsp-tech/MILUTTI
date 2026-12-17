import {
  FALLBACK_CHAIN,
  PROVIDER_INFO,
  type AppSettings,
  type BillingMode,
  type ProviderId
} from '@milutti/shared'

/** Уровень сложности запроса: 0 — простой, 1 — средний, 2 — сложный. */
export type AutoLevel = 0 | 1 | 2

/** Порог, выше которого бесплатный режим считает запрос сложным (как и раньше). */
export const COMPLEX_THRESHOLD = 5

/**
 * Переводит числовой балл сложности в трёхуровневую шкалу.
 * Балл приходит из assessComplexity().
 */
export function complexityLevel(score: number): AutoLevel {
  if (score >= 7) return 2
  if (score >= 3) return 1
  return 0
}

/**
 * Платная модель для авто-режима. Сейчас на всех уровнях сложности
 * используется только hy4-flash: у неё контекст от 1M токенов и приемлемая
 * стоимость. Если не будет справляться — вернём градацию по уровням.
 */
export const PAID_MODEL_BY_LEVEL: Record<AutoLevel, string> = {
  0: 'proxyapi/tencent/hy4-flash',
  1: 'proxyapi/tencent/hy4-flash',
  2: 'proxyapi/tencent/hy4-flash'
}

/**
 * Чистая политика выбора модели для режима «Авто».
 *
 * Раньше эта логика жила внутри applyAutoModel() в App.tsx: она зависела от
 * состояния React и была продублирована. Здесь решение зависит только от
 * входных данных, поэтому его можно покрыть юнит-тестами и переиспользовать.
 */
export function chooseAutoModel(
  settings: AppSettings,
  billing: BillingMode,
  score: number
): string | null {
  const level = complexityLevel(score)

  if (billing === 'paid') {
    // Платный режим: модель по уровню сложности (экономия затрат).
    return PAID_MODEL_BY_LEVEL[level] ?? PROVIDER_INFO.proxyapi.chainModel ?? null
  }

  // Бесплатный режим: сложные запросы — на сильную модель, если есть ключ Copilot.
  if (score >= COMPLEX_THRESHOLD) {
    return (settings.apiKeys['github-copilot'] ?? '').trim()
      ? PROVIDER_INFO['github-copilot'].chainModel ?? null
      : null
  }

  // Простые запросы — первый провайдер из резервной цепочки с ключом.
  for (const id of FALLBACK_CHAIN) {
    if (!(settings.apiKeys[id] ?? '').trim()) continue
    const model = PROVIDER_INFO[id].chainModel
    if (model) return model
  }
  return null
}

/**
 * Провайдеры, доступные в бесплатном режиме: у всех них есть бесплатный тариф.
 * У OpenRouter доступны только модели с суффиксом :free.
 */
export const FREE_PROVIDERS: ProviderId[] = [...FALLBACK_CHAIN]

/** Провайдер модели по её идентификатору вида "provider/model". */
export function modelProvider(model: string): ProviderId | null {
  const slash = model.indexOf('/')
  if (slash <= 0) return null
  return model.slice(0, slash) as ProviderId
}

/**
 * Доступна ли модель в текущем режиме оплаты.
 * Платный режим — только модели ProxyAPI, остальные платные скрыты.
 * Бесплатный режим — только бесплатные провайдеры, у OpenRouter только :free.
 */
export function isModelAvailable(billing: BillingMode, model: string): boolean {
  const provider = modelProvider(model)
  if (!provider) return false
  if (billing === 'paid') return provider === 'proxyapi'
  if (!FREE_PROVIDERS.includes(provider)) return false
  if (provider === 'openrouter') return model.endsWith(':free')
  return true
}

/** Провайдеры, которые можно выбрать в текущем режиме оплаты. */
export function availableProviders(billing: BillingMode): ProviderId[] {
  return billing === 'paid' ? ['proxyapi'] : [...FALLBACK_CHAIN]
}
