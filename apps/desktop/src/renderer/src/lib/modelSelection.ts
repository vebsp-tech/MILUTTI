import {
  PROVIDER_INFO,
  type AppSettings,
  type BillingMode,
  type ProviderId
} from '@milutti/shared'

/** Уровень сложности запроса: 0 — простой, 1 — средний, 2 — сложный. */
export type AutoLevel = 0 | 1 | 2

/** Порог сложности запроса (используется авто-выбором модели Milutti). */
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
  _settings: AppSettings,
  _billing: BillingMode,
  score: number
): string | null {
  const level = complexityLevel(score)
  // Все запросы идут через Milutti: модель выбирается по уровню сложности.
  return PAID_MODEL_BY_LEVEL[level] ?? PROVIDER_INFO.proxyapi.chainModel ?? null
}

/** Провайдер модели по её идентификатору вида "provider/model". */
export function modelProvider(model: string): ProviderId | null {
  const slash = model.indexOf('/')
  if (slash <= 0) return null
  return model.slice(0, slash) as ProviderId
}

/**
 * В обычном режиме доступен только Milutti (провайдер proxyapi).
 * PRO-режим управляет своими ключами отдельно и эти ограничения не накладывает.
 */
export function isModelAvailable(_billing: BillingMode, model: string): boolean {
  return modelProvider(model) === 'proxyapi'
}

/** Единственный провайдер обычного режима. */
export function availableProviders(_billing: BillingMode): ProviderId[] {
  return ['proxyapi']
}
