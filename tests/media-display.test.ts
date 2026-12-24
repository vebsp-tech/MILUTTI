import { describe, expect, it, vi } from 'vitest'
import { attachmentMime, isImageMime, mimeLabel } from '../apps/desktop/src/renderer/src/lib/uiFormat'
import { isRemoteUri, normalizeMediaUri } from '../apps/desktop/src/renderer/src/lib/mediaUri'
import type { IpcApi } from '../packages/shared/src/index'

describe('attachmentMime', () => {
  it('разбирает data URL как раньше', () => {
    expect(attachmentMime('data:image/png;base64,AAAA')).toBe('image/png')
    expect(isImageMime(attachmentMime('data:image/webp;base64,AAAA'))).toBe(true)
  })

  it('распознаёт картинку по расширению удалённой ссылки', () => {
    expect(isImageMime(attachmentMime('https://cdn.example/pic.PNG?token=1'))).toBe(true)
    expect(attachmentMime('https://cdn.example/clip.mp4')).toBe('video/mp4')
  })

  it('распознаёт формат по имени, если в URI расширения нет', () => {
    expect(attachmentMime('file:///media/abc', 'photo.jpeg')).toBe('image/jpeg')
  })

  it('не путает неизвестные форматы с картинками', () => {
    expect(attachmentMime('https://cdn.example/file.bin')).toBe('')
    expect(isImageMime(attachmentMime('https://cdn.example/file.bin'))).toBe(false)
    expect(mimeLabel('https://cdn.example/file.bin', 'документ.pdf')).toBe('PDF')
  })
})

describe('normalizeMediaUri', () => {
  it('удалённую ссылку превращает в data URL через main', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, dataUrl: 'data:image/png;base64,ZZZ' })
    const api = { mediaFetch: fetchMock } as unknown as IpcApi
    expect(isRemoteUri('https://cdn.example/pic.png')).toBe(true)
    expect(await normalizeMediaUri('https://cdn.example/pic.png', api)).toBe('data:image/png;base64,ZZZ')
    expect(fetchMock).toHaveBeenCalledWith({ url: 'https://cdn.example/pic.png' })
  })

  it('data URL и локальные пути не трогает', async () => {
    const fetchMock = vi.fn()
    const api = { mediaFetch: fetchMock } as unknown as IpcApi
    expect(await normalizeMediaUri('data:image/png;base64,AAA', api)).toBe('data:image/png;base64,AAA')
    expect(await normalizeMediaUri('C:\\media\\pic.png', api)).toBe('C:\\media\\pic.png')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('при ошибке загрузки оставляет исходную ссылку', async () => {
    const api = {
      mediaFetch: vi.fn().mockRejectedValue(new Error('network'))
    } as unknown as IpcApi
    expect(await normalizeMediaUri('https://cdn.example/pic.png', api)).toBe('https://cdn.example/pic.png')
  })
})
