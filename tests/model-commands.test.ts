import { describe, expect, it } from 'vitest'
import { modelCommandHelp, parseModelCommand } from '../apps/desktop/src/renderer/src/lib/modelCommands'

describe('parseModelCommand', () => {
  it('обычное сообщение не считается командой', () => {
    expect(parseModelCommand('привет, как дела?', 'openai')).toBeNull()
    expect(parseModelCommand('/баннер 1920x630', 'openai')).toBeNull()
  })

  it('разбирает полный идентификатор модели', () => {
    expect(parseModelCommand('/модель openai/gpt-5.4', 'proxyapi')).toEqual({
      kind: 'set',
      model: 'openai/gpt-5.4',
      provider: 'openai'
    })
    expect(parseModelCommand('/model proxyapi/tencent/hy4-flash', 'openai')).toEqual({
      kind: 'set',
      model: 'proxyapi/tencent/hy4-flash',
      provider: 'proxyapi'
    })
  })

  it('добавляет текущий провайдер, если модель указана без него', () => {
    expect(parseModelCommand('/модель gpt-5.4', 'openai')).toEqual({
      kind: 'set',
      model: 'openai/gpt-5.4',
      provider: 'openai'
    })
  })

  it('разбирает команду провайдера и запрос справки', () => {
    expect(parseModelCommand('/провайдер openai', 'proxyapi')).toEqual({
      kind: 'provider',
      provider: 'openai'
    })
    expect(parseModelCommand('/модель', 'openai')).toEqual({ kind: 'help' })
    expect(modelCommandHelp('openai/gpt-5.4')).toContain('openai/gpt-5.4')
  })

  it('не принимает неизвестного провайдера', () => {
    expect(parseModelCommand('/модель unknown/model', 'openai')).toBeNull()
    expect(parseModelCommand('/провайдер unknown', 'openai')).toBeNull()
  })
})
