import { describe, expect, it } from 'vitest'
import {
  PROVIDER_INFO,
  adminFallbackChain,
  defaultModelForProvider,
  isFreeModel,
  isPreferredModel,
  sortPreferredModels
} from '../packages/shared/src/index'

describe('приоритетные модели', () => {
  it('hy4-flash первый в Milutti и является дефолтом', () => {
    expect(PROVIDER_INFO.proxyapi.models[0]).toBe('proxyapi/tencent/hy4-flash')
    expect(defaultModelForProvider('proxyapi')).toBe('proxyapi/tencent/hy4-flash')
  })

  it('подсвечивает hy4-flash в Milutti', () => {
    expect(isPreferredModel('proxyapi', 'proxyapi/tencent/hy4-flash')).toBe(true)
    expect(isPreferredModel('proxyapi', 'proxyapi/deepseek/deepseek-v4.1-flash')).toBe(false)
  })

  it('все чатовые модели OpenCode есть в каталоге, бесплатные идут первыми', () => {
    expect(PROVIDER_INFO.opencode.envKey).toBe('OPENCODE_API_KEY')
    expect(PROVIDER_INFO.opencode.models.length).toBeGreaterThan(90)
    expect(PROVIDER_INFO.opencode.models[0]).toBe('opencode/big-pickle')
    expect(PROVIDER_INFO.opencode.models.slice(0, 9).every((m) => isFreeModel('opencode', m))).toBe(true)
    expect(PROVIDER_INFO.opencode.models).toContain('opencode/hy4-flash-free')
    expect(PROVIDER_INFO.opencode.models).toContain('opencode/gpt-5.4')
    expect(defaultModelForProvider('opencode')).toBe('opencode/hy4-flash-free')
  })

  it('бесплатные модели OpenCode не требуют ключ, платные требуют', () => {
    expect(isFreeModel('opencode', 'opencode/big-pickle')).toBe(true)
    expect(isFreeModel('opencode', 'opencode/hy4-flash-free')).toBe(true)
    expect(isFreeModel('opencode', 'opencode/gpt-5.4')).toBe(false)
    expect(isPreferredModel('opencode', 'opencode/big-pickle')).toBe(true)
    expect(isPreferredModel('opencode', 'opencode/gpt-5.4')).toBe(false)
  })

  it('подсвечивает бесплатные модели OpenRouter', () => {
    expect(isPreferredModel('openrouter', 'openrouter/nvidia/nemotron-3.5-lightning:free')).toBe(true)
    expect(isPreferredModel('openrouter', 'openrouter/anthropic/claude-sonnet-4.5')).toBe(false)
  })

  it('цепочка суперадмина: три бесплатные 1M-модели, затем платный слой', () => {
    expect(adminFallbackChain()).toEqual([
      'opencode/hy4-flash-free',
      'opencode/nemotron-3.5-super-vl-free',
      'opencode/muse-ember-1.1-free',
      'proxyapi/tencent/hy4-flash'
    ])
    expect(adminFallbackChain().slice(0, 3).every((m) => isFreeModel('opencode', m))).toBe(true)
  })

  it('ставит подсвеченные модели первыми без потери остальных', () => {
    const list = sortPreferredModels('openrouter', [
      'openrouter/anthropic/claude-sonnet-4.5',
      'openrouter/nvidia/nemotron-3.5-lightning:free',
      'openrouter/liquid/lfm-3-1.7b:free'
    ])
    expect(list[0]).toContain(':free')
    expect(list[1]).toContain(':free')
    expect(list[2]).toBe('openrouter/anthropic/claude-sonnet-4.5')
    expect(new Set(list).size).toBe(3)
  })
})
