import {
  FALLBACK_CHAIN,
  PROVIDER_INFO,
  type AppSettings,
  type BillingMode
} from '@milutti/shared'

/**
 * Чистая политика выбора модели для режима «Авто».
 *
 * Раньше эта логика жила внутри applyAutoModel() в App.tsx: она зависела от
 * React-состояния и была дублирована (cheapPaid и strongPaid были одним и тем
 * же значением). Здесь решение зависит только от входных данных, поэтому его
 * можно покрыть юнит-тестами и переиспользовать.
 */
export function chooseAutoModel(
  settings: AppSettings,
  billing: BillingMode,
  complex: boolean
): string | null {
  if (billing === 'paid') {
    return PROVIDER_INFO.proxyapi.chainModel ?? PROVIDER_INFO.proxyapi.models[0] ?? null
  }

  if (complex) {
    return (settings.apiKeys['github-copilot'] ?? '').trim()
      ? PROVIDER_INFO['github-copilot'].chainModel ?? null
      : null
  }

  for (const id of FALLBACK_CHAIN) {
    if (!(settings.apiKeys[id] ?? '').trim()) continue
    const model = PROVIDER_INFO[id].chainModel
    if (model) return model
  }
  return null
}
