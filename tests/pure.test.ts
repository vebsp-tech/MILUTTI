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
import { chooseAutoModel } from '../apps/desktop/src/renderer/src/lib/modelSelection'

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
  it('inserts https:// for a bare address', () => {
    expect(normalizeBrowserUrl('example.com')).toBe('https://example.com')
  })

  it('keeps an explicit scheme and trims spaces', () => {
    expect(normalizeBrowserUrl('  http://localhost:5173/x  ')).toBe('http://localhost:5173/x')
    expect(normalizeBrowserUrl('file:///C:/tmp/a.html')).toBe('file:///C:/tmp/a.html')
  })

  it('returns empty string for blank input', () => {
    expect(normalizeBrowserUrl('   ')).toBe('')
  })
})

describe('readVersioned', () => {
  it('reads data from a versioned envelope', () => {
    expect(
      readVersioned({ schemaVersion: PERSISTENCE_SCHEMA_VERSION, settings: { provider: 'groq' } }, 'settings')
    ).toEqual({ provider: 'groq' })
  })

  it('returns undefined for legacy format so caller can fall back', () => {
    expect(readVersioned({ provider: 'groq' }, 'settings')).toBeUndefined()
    expect(readVersioned(null, 'settings')).toBeUndefined()
  })
})

describe('assessComplexity', () => {
  it('treats a short plain question as simple', () => {
    expect(assessComplexity('Привет, как дела?', 0).complex).toBe(false)
  })

  it('detects strong architecture signals', () => {
    const r = assessComplexity('Сделай рефакторинг архитектуры и оптимизацию', 0)
    expect(r.complex).toBe(true)
    expect(r.score).toBeGreaterThanOrEqual(5)
  })

  it('counts attachments', () => {
    const base = assessComplexity('посмотри это', 0).score
    expect(assessComplexity('посмотри это', 2).score).toBeGreaterThan(base)
  })
})

describe('buildFallbackChain', () => {
  it('keeps FALLBACK_CHAIN order and skips providers without keys', () => {
    const chain = buildFallbackChain({
      groq: 'k1',
      google: 'k2',
      openai: 'not-in-chain'
    })
    expect(chain).toEqual([
      PROVIDER_INFO.groq.chainModel,
      PROVIDER_INFO.google.chainModel
    ])
    expect(FALLBACK_CHAIN.indexOf('groq')).toBeLessThan(FALLBACK_CHAIN.indexOf('google'))
  })
})

describe('chooseAutoModel', () => {
  it('paid billing always selects the Milutti model', () => {
    expect(chooseAutoModel(settingsWith({}), 'paid', false)).toBe(
      PROVIDER_INFO.proxyapi.chainModel
    )
  })

  it('complex free requests use Copilot only when its key is present', () => {
    expect(chooseAutoModel(settingsWith({ 'github-copilot': 'k' }), 'free', true)).toBe(
      PROVIDER_INFO['github-copilot'].chainModel
    )
    expect(chooseAutoModel(settingsWith({}), 'free', true)).toBe(null)
  })

  it('simple free requests use the first configured fallback provider', () => {
    expect(chooseAutoModel(settingsWith({ cerebras: 'k' }), 'free', false)).toBe(
      PROVIDER_INFO.cerebras.chainModel
    )
    expect(chooseAutoModel(settingsWith({}), 'free', false)).toBe(null)
  })
})
