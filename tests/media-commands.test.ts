import { describe, expect, it } from 'vitest'
import { parseMediaCommand } from '../apps/desktop/src/renderer/src/lib/mediaCommands'
import { IMAGE_MODELS, VIDEO_MODELS, BILLING_MARKUP } from '../packages/shared/src/index'

describe('parseMediaCommand', () => {
  it('не считает обычное сообщение командой', () => {
    expect(parseMediaCommand('Привет, как дела?')).toBeNull()
    expect(parseMediaCommand('/help')).toBeNull()
  })

  it('разбирает /картинка с параметрами по-русски', () => {
    const cmd = parseMediaCommand(
      '/картинка кол-во=2 размер=1536x1024 кот в космосе'
    )
    expect(cmd?.kind).toBe('image')
    if (cmd?.kind !== 'image') return
    expect(cmd.prompt).toBe('кот в космосе')
    expect(cmd.count).toBe(2)
    expect(cmd.size).toBe('1536x1024')
    expect(cmd.model).toBe(IMAGE_MODELS[0]?.id)
    const price = IMAGE_MODELS[0]?.imagePrice ?? 0
    expect(cmd.cost).toBe(Math.ceil(price * 2 * BILLING_MARKUP))
  })

  it('разбирает /видео с англоязычными параметрами', () => {
    const cmd = parseMediaCommand(
      '/video model=kwaivgi/kling-v4.0 quality=1080p duration=8 orientation=9:16 ночной город'
    )
    expect(cmd?.kind).toBe('video')
    if (cmd?.kind !== 'video') return
    expect(cmd.prompt).toBe('ночной город')
    expect(cmd.model).toBe('kwaivgi/kling-v4.0')
    expect(cmd.size).toBe('1080p')
    expect(cmd.duration).toBe(8)
    expect(cmd.aspectRatio).toBe('9:16')
    const price = VIDEO_MODELS.find((m) => m.id === 'kwaivgi/kling-v4.0')?.prices?.['1080p'] ?? 0
    expect(cmd.cost).toBe(Math.ceil(price * 8 * BILLING_MARKUP))
  })

  it('понимает точный размер у модели, которая его поддерживает', () => {
    const cmd = parseMediaCommand(
      '/видео модель=bytedance/seedance-2.6 размер=1920x1080 ночной город'
    )
    expect(cmd?.kind === 'video' && cmd.size).toBe('1920x1080')
    const price = VIDEO_MODELS.find((m) => m.id === 'bytedance/seedance-2.6')?.prices?.['1080p']
    expect(cmd?.kind === 'video' && cmd.cost).toBe(
      Math.ceil((price ?? 0) * 4 * BILLING_MARKUP)
    )
  })

  it('не отправляет неподдерживаемый размер модели', () => {
    const cmd = parseMediaCommand(
      '/видео модель=alibaba/wan-3.0 размер=1920x1080 ночной город'
    )
    expect(cmd?.kind === 'video' && cmd.size).toBe('480p')
  })

  it('подставляет модель по умолчанию при неизвестном id', () => {
    const cmd = parseMediaCommand('/картинка модель=нет-такой-модели закат')
    expect(cmd?.kind === 'image' && cmd.model).toBe(IMAGE_MODELS[0]?.id)
  })

  it('возвращает пустое описание, если параметров нет', () => {
    const cmd = parseMediaCommand('/видео')
    expect(cmd?.kind === 'video' && cmd.prompt).toBe('')
  })

  it('ограничивает количество и длительность', () => {
    const image = parseMediaCommand('/картинка кол-во=99 тест')
    expect(image?.kind === 'image' && image.count).toBe(4)
    const video = parseMediaCommand('/видео длительность=999 тест')
    expect(video?.kind === 'video' && video.duration).toBe(20)
  })
})
