import { describe, expect, it } from 'vitest'
import {
  PROVIDER_INFO,
  defaultModelForProvider,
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

  it('бесплатный Big Pickle доступен в PRO без ключа', () => {
    expect(PROVIDER_INFO.opencode.envKey).toBe('')
    expect(PROVIDER_INFO.opencode.models).toEqual(['opencode/big-pickle'])
    expect(defaultModelForProvider('opencode')).toBe('opencode/big-pickle')
    expect(isPreferredModel('opencode', 'opencode/big-pickle')).toBe(true)
  })

  it('подсвечивает бесплатные модели OpenRouter', () => {
    expect(isPreferredModel('openrouter', 'openrouter/nvidia/nemotron-3.5-lightning:free')).toBe(true)
    expect(isPreferredModel('openrouter', 'openrouter/anthropic/claude-sonnet-4.5')).toBe(false)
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
