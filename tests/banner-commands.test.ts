import { describe, expect, it } from 'vitest'
import { bannerEditSize, BILLING_MARKUP, IMAGE_MODELS, parseBannerSize } from '../packages/shared/src/index'
import {
  bannerBackgroundPrompt,
  bannerGenerationCost,
  bannerImageSize,
  bannerIntegrateCost,
  bannerIntegratePrompt,
  bannerPhotoPrompt,
  parseBannerCommand
} from '../apps/desktop/src/renderer/src/lib/bannerCommands'

describe('parseBannerCommand', () => {
  it('не считает обычное сообщение командой', () => {
    expect(parseBannerCommand('Привет, как дела?')).toBeNull()
    expect(parseBannerCommand('/картинка кот')).toBeNull()
  })

  it('разбирает произвольный размер и одно поле текста', () => {
    const cmd = parseBannerCommand(
      '/баннер 1200x628 "зимний город" текст=С НОВЫМ ГОДОМ|"доп. скидка 30%"'
    )
    expect(cmd).not.toBeNull()
    if (!cmd) return
    expect(cmd.size).toBe('1200x628')
    expect(cmd.backgroundPrompt).toBe('зимний город')
    expect(cmd.reuse).toBe(false)
    expect(cmd.text).toEqual(['С НОВЫМ ГОДОМ', 'доп. скидка 30%'])
    const price = IMAGE_MODELS[0]?.imagePrice ?? 0
    expect(cmd.cost).toBe(Math.ceil(price * BILLING_MARKUP))
  })

  it('понимает кириллический размер и кавычки', () => {
    const cmd = parseBannerCommand('/баннер 1000х1000 фон="золотой фон" текст="ИТОГИ ГОДА"')
    expect(cmd?.size).toBe('1000x1000')
    expect(cmd?.text).toEqual(['ИТОГИ ГОДА'])
  })

  it('старые поля превращаются в строки того же поля текста', () => {
    const cmd = parseBannerCommand('/баннер 1080x1080 заголовок=С НОВЫМ|ГОДОМ скидка=50%')
    expect(cmd?.size).toBe('1080x1080')
    expect(cmd?.text).toContain('С НОВЫМ')
    expect(cmd?.text).toContain('ГОДОМ')
    expect(cmd?.text).toContain('50%')
  })

  it('команда без описания фона переиспользует прошлый фон и бесплатна', () => {
    const cmd = parseBannerCommand('/баннер 1000x1000 текст=КВАДРАТ')
    expect(cmd?.reuse).toBe(true)
    expect(cmd?.cost).toBe(0)
    expect(cmd?.text).toEqual(['КВАДРАТ'])
  })

  it('дефолтный размер — большой', () => {
    const cmd = parseBannerCommand('/баннер новогодний фон')
    expect(cmd?.size).toBe('1920x630')
    expect(cmd?.backgroundPrompt).toBe('новогодний фон')
  })

  it('режим товара по умолчанию — модель, локальный задаётся отдельно', () => {
    const model = parseBannerCommand('/баннер 1920x630 шёлк')
    expect(model?.productMode).toBe('model')
    const local = parseBannerCommand('/баннер 1920x630 шёлк режим=локально')
    expect(local?.productMode).toBe('local')
    expect(local?.backgroundPrompt).toBe('шёлк')
    expect(parseBannerCommand('/баннер 1920x630 шёлк mode=local')?.productMode).toBe('local')
  })

  it('режим вписать товар понимает качество hd и 4k', () => {
    const base = parseBannerCommand('/баннер 1920x630 "новогодний фон" режим=вписать')
    expect(base?.productMode).toBe('integrate')
    expect(base?.integrateQuality).toBe('hd')
    const hi = parseBannerCommand('/баннер 1920x630 режим=вписать качество=4k')
    expect(hi?.productMode).toBe('integrate')
    expect(hi?.integrateQuality).toBe('4k')
    expect(parseBannerCommand('/баннер 1920x630 режим=вписать quality=HD')?.integrateQuality).toBe('hd')
  })
})

describe('баннер: размеры', () => {
  it('проверяет произвольный размер', () => {
    expect(parseBannerSize('1920x630')).toEqual({ width: 1920, height: 630 })
    expect(parseBannerSize('1000х1000')).toEqual({ width: 1000, height: 1000 })
    expect(parseBannerSize('50x50')).toBeNull()
  })

  it('размер редактирования кратен 16', () => {
    expect(bannerEditSize('1920x630')).toBe('1920x640')
    expect(bannerEditSize('1000x1000')).toBe('1008x1008')
    expect(bannerEditSize('1200x628')).toBe('1200x640')
  })

  it('подбирает поддерживаемый размер генерации', () => {
    expect(bannerImageSize('1920x630')).toBe('1536x1024')
    expect(bannerImageSize('1000x1000')).toBe('1024x1024')
    expect(bannerImageSize('600x1000')).toBe('1024x1536')
  })
})

describe('баннер: промпты и стоимость', () => {
  it('просит модель нарисовать надписи из поля текст', () => {
    const prompt = bannerBackgroundPrompt('зимний город', '1920x630', ['С НОВЫМ ГОДОМ'])
    expect(prompt).toContain('С НОВЫМ ГОДОМ')
    expect(prompt).toContain('зимний город')
    expect(prompt).not.toContain('нет ни одного текста')
  })

  it('фон под фото товара не содержит предметов', () => {
    const cmd = parseBannerCommand('/баннер 1920x630 "шёлк с золотыми нитями" текст=SALE')
    expect(cmd).not.toBeNull()
    if (!cmd) return
    const prompt = bannerPhotoPrompt(cmd)
    expect(prompt).toContain('нет ни одного предмета')
    expect(prompt).toContain('шёлк с золотыми нитями')
    expect(prompt).toContain('SALE')
  })

  it('фон с фото стоит столько же, сколько обычная картинка', () => {
    const price = IMAGE_MODELS[0]?.imagePrice ?? 0
    expect(bannerGenerationCost()).toBe(Math.ceil(price * BILLING_MARKUP))
  })

  it('рецепт вписывания не вклеивает пиксели и не просит текст', () => {
    const cmd = parseBannerCommand('/баннер 1920x630 "ёлка с шарами" режим=вписать')
    expect(cmd).not.toBeNull()
    if (!cmd) return
    const prompt = bannerIntegratePrompt(cmd)
    expect(prompt).toContain('СТРОГО ПО ЦЕНТРУ')
    expect(prompt).toContain('#6a4238')
    expect(prompt).toContain('ёлка с шарами')
    expect(prompt).toContain('нет ни одного текста')
    expect(prompt).not.toContain('пиксели будут восстановлены')
  })

  it('стоимость вписывания растёт с качеством', () => {
    expect(bannerIntegrateCost('hd')).toBe(Math.ceil(5.15 * BILLING_MARKUP))
    expect(bannerIntegrateCost('4k')).toBe(Math.ceil(7.32 * BILLING_MARKUP))
    expect(bannerIntegrateCost('4k')).toBeGreaterThan(bannerIntegrateCost('hd'))
  })
})
