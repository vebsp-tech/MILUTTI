import { describe, expect, it } from 'vitest'
import {
  FALLBACK_CHAIN,
  PROVIDER_INFO,
  assessComplexity,
  buildFallbackChain,
  normalizeBrowserUrl,
  readVersioned,
  PERSISTENCE_SCHEMA_VERSION
} from '../packages/shared/src/index'
import {
  chooseAutoModel,
  complexityLevel,
  PAID_MODEL_BY_LEVEL,
  availableProviders,
  isModelAvailable,
  modelProvider
} from '../apps/desktop/src/renderer/src/lib/modelSelection'

const settingsWith = (
  keys: Partial<Record<keyof typeof PROVIDER_INFO, string>>
) => ({
  provider: 'groq' as const,
  apiKey: '',
  model: PROVIDER_INFO.groq.models[0],
  proxyUrl: '',
  billing: 'free' as const,
  automation: 'auto' as const,
  launchOnStartup: false,
  accentColor: '#6c3d98',
  apiKeys: keys as never
})

describe('normalizeBrowserUrl', () => {
  it('добавляет https:// к адресу без схемы', () => {
    expect(normalizeBrowserUrl('example.com')).toBe('https://example.com')
  })

  it('сохраняет явную схему и обрезает пробелы', () => {
    expect(normalizeBrowserUrl('  http://localhost:5173/x  ')).toBe('http://localhost:5173/x')
    expect(normalizeBrowserUrl('file:///C:/tmp/a.html')).toBe('file:///C:/tmp/a.html')
  })

  it('возвращает пустую строку для пустого ввода', () => {
    expect(normalizeBrowserUrl('   ')).toBe('')
  })
})

describe('readVersioned', () => {
  it('читает данные из версионированной обёртки', () => {
    expect(
      readVersioned({ schemaVersion: PERSISTENCE_SCHEMA_VERSION, settings: { provider: 'groq' } }, 'settings')
    ).toEqual({ provider: 'groq' })
  })

  it('возвращает undefined для старого формата, чтобы вызывающий сам решил', () => {
    expect(readVersioned({ provider: 'groq' }, 'settings')).toBeUndefined()
    expect(readVersioned(null, 'settings')).toBeUndefined()
  })
})

describe('assessComplexity', () => {
  it('короткий простой вопрос считается простым', () => {
    expect(assessComplexity('Привет, как дела?', 0).complex).toBe(false)
  })

  it('распознаёт сильные сигналы архитектуры', () => {
    const r = assessComplexity('Сделай рефакторинг архитектуры и оптимизацию', 0)
    expect(r.complex).toBe(true)
    expect(r.score).toBeGreaterThanOrEqual(5)
  })

  it('учитывает вложения', () => {
    const base = assessComplexity('посмотри это', 0).score
    expect(assessComplexity('посмотри это', 2).score).toBeGreaterThan(base)
  })
})

describe('buildFallbackChain', () => {
  it('сохраняет порядок FALLBACK_CHAIN и пропускает провайдеров без ключей', () => {
    const chain = buildFallbackChain({
      groq: 'k1',
      google: 'k2',
      proxyapi: 'not-in-chain'
    })
    expect(chain).toEqual([
      PROVIDER_INFO.groq.chainModel,
      PROVIDER_INFO.google.chainModel
    ])
    expect(FALLBACK_CHAIN.indexOf('groq')).toBeLessThan(FALLBACK_CHAIN.indexOf('google'))
  })
})

describe('complexityLevel', () => {
  it('делит баллы на три уровня', () => {
    expect(complexityLevel(0)).toBe(0)
    expect(complexityLevel(2)).toBe(0)
    expect(complexityLevel(3)).toBe(1)
    expect(complexityLevel(6)).toBe(1)
    expect(complexityLevel(7)).toBe(2)
    expect(complexityLevel(20)).toBe(2)
  })
})

describe('chooseAutoModel', () => {
  it('в платном режиме простой запрос берёт hy4-flash', () => {
    expect(chooseAutoModel(settingsWith({}), 'paid', 0)).toBe('proxyapi/tencent/hy4-flash')
  })

  it('в платном режиме средний запрос берёт hy4-flash', () => {
    expect(chooseAutoModel(settingsWith({}), 'paid', 4)).toBe('proxyapi/tencent/hy4-flash')
  })

  it('в платном режиме сложный запрос берёт hy4-flash', () => {
    expect(chooseAutoModel(settingsWith({}), 'paid', 9)).toBe('proxyapi/tencent/hy4-flash')
  })

  it('в платном режиме все уровни сложности используют одну и ту же модель', () => {
    expect(PAID_MODEL_BY_LEVEL[0]).toBe(PAID_MODEL_BY_LEVEL[1])
    expect(PAID_MODEL_BY_LEVEL[1]).toBe(PAID_MODEL_BY_LEVEL[2])
  })

  it('сложный запрос в бесплатном режиме использует Copilot только при наличии ключа', () => {
    expect(chooseAutoModel(settingsWith({ 'github-copilot': 'k' }), 'free', 6)).toBe(
      PROVIDER_INFO['github-copilot'].chainModel
    )
    expect(chooseAutoModel(settingsWith({}), 'free', 6)).toBe(null)
  })

  it('простой запрос в бесплатном режиме берёт первого провайдера из цепочки с ключом', () => {
    expect(chooseAutoModel(settingsWith({ cerebras: 'k' }), 'free', 0)).toBe(
      PROVIDER_INFO.cerebras.chainModel
    )
    expect(chooseAutoModel(settingsWith({}), 'free', 0)).toBe(null)
  })
})

describe('availableProviders', () => {
  it('в платном режиме доступен только ProxyAPI', () => {
    expect(availableProviders('paid')).toEqual(['proxyapi'])
  })

  it('в бесплатном режиме доступны только провайдеры из цепочки', () => {
    expect(availableProviders('free')).toEqual(FALLBACK_CHAIN)
    expect(availableProviders('free')).not.toContain('proxyapi')
  })
})

describe('isModelAvailable', () => {
  it('определяет провайдера модели', () => {
    expect(modelProvider('openrouter/nvidia/nemotron:free')).toBe('openrouter')
    expect(modelProvider('нет-слеша')).toBe(null)
  })

  it('в платном режиме пропускает только модели ProxyAPI', () => {
    expect(isModelAvailable('paid', 'proxyapi/tencent/hy4-flash')).toBe(true)
    expect(isModelAvailable('paid', 'groq/openai/gpt-oss-120b')).toBe(false)
    expect(isModelAvailable('paid', 'unknown/gpt-5.4')).toBe(false)
  })

  it('в бесплатном режиме скрывает платные модели', () => {
    expect(isModelAvailable('free', 'groq/openai/gpt-oss-120b')).toBe(true)
    expect(isModelAvailable('free', 'proxyapi/tencent/hy4-flash')).toBe(false)
    expect(isModelAvailable('free', 'unknown/gpt-5.4')).toBe(false)
  })

  it('в бесплатном режиме OpenRouter доступен только с :free', () => {
    expect(isModelAvailable('free', 'openrouter/nvidia/nemotron:free')).toBe(true)
    expect(isModelAvailable('free', 'openrouter/anthropic/claude-sonnet-4.6')).toBe(false)
  })
})
