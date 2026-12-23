import {
  BANNER_INPAINT_MODEL,
  BANNER_INTEGRATE_MODEL,
  BANNER_INTEGRATE_QUALITIES,
  BILLING_MARKUP,
  IMAGE_MODELS,
  parseBannerSize,
  type BannerIntegrateQuality,
  type BannerSize
} from '@milutti/shared'

/**
 * Команда баннера прямо в чате:
 *   /баннер 1920x630 <описание фона> [текст=С НОВЫМ ГОДОМ|25%] [юр=…]
 *   /баннер 1000x1000                 — любой размер, второй аргумент обязателен
 *
 * Размер произвольный: «1920x630», «1080x1080», «1200x628» и т.п.
 * Текст — одно поле, строки разделяются |. Надписи рисует модель: они могут
 * оказаться в любых местах баннера. Юртекст верстается кодом, он точен.
 */
export type { BannerSize }

export interface BannerCommand {
  size: BannerSize
  /** Описание фона для AI; пустое — значит переиспользуем прошлый фон. */
  backgroundPrompt: string
  reuse: boolean
  /** Строки надписей из одного поля «текст». */
  text?: string[]
  /** Юртекст — как и раньше, отдельным полем и точной вёрсткой. */
  legal?: string[]
  /** Позиции юртекста: «legalY:566,legalSize:24». */
  layout?: Record<string, unknown>
  /**
   * Фото товара: model — маска + вклейка пикселей, local — наложение кодом,
   * integrate — модель сама рисует товар в сцене по вырезанному reference.
   */
  productMode: 'model' | 'local' | 'integrate'
  /** Качество режима integrate: hd (2560×854) или 4k (3072×1024). */
  integrateQuality?: BannerIntegrateQuality
  /** Стоимость генерации фона; 0, если фон переиспользуется. */
  cost: number
  model: string
}

export const BANNER_DEFAULT_TEXT = {
  text: ['С НОВЫМ ГОДОМ', 'доп. скидка 25%', 'промокод 25NG2026'],
  legal: [
    'Акция распространяется на изделия с бриллиантами с 25.12.2026 по 31.12.2026',
    'Реклама ООО “Даймонд Дистрикт” ОГРН 1227700460998 ИНН 9709084021'
  ]
}

/** Блок надписей для промпта: их рисует модель, место выбирает она сама. */
function textInstruction(text: string[] | undefined): string {
  const lines = (text ?? BANNER_DEFAULT_TEXT.text).map((line) => line.trim()).filter(Boolean)
  if (!lines.length) {
    return (
      'На изображении нет ни одного текста, буквы, цифры, логотипа или водяного знака — ' +
      'все надписи будут добавлены отдельно, поэтому оставь свободные зоны для текста. '
    )
  }
  return (
    `На баннере должны быть ровно такие надписи: ${lines.map((line) => `«${line}»`).join('; ')}. ` +
    'Размести их свободно и красиво, в разных местах, как подсказывает композиция. ' +
    'Передай кириллицу и цифры точно, без искажений и лишних слов. '
  )
}

/** AI рисует фон вместе с надписями — точный юртекст добавляет код. */
export function bannerBackgroundPrompt(
  task: string,
  size: BannerSize,
  text?: string[]
): string {
  return (
    `Фотореалистичный фон для рекламного баннера ${size}. ` +
    'Качественный рекламный свет, высокая детализация, стильная композиция. ' +
    textInstruction(text) +
    `Задача: ${task}`
  )
}

/** Поддерживаемые моделью размеры генерации под нужное соотношение сторон. */
export function bannerImageSize(size: BannerSize): string {
  const d = parseBannerSize(size)
  if (!d) return '1536x1024'
  const aspect = d.width / d.height
  if (aspect >= 1.3) return '1536x1024'
  if (aspect <= 0.75) return '1024x1536'
  return '1024x1024'
}

/** Стоимость одного фона — та же цена, что и у обычной картинки. */
export function bannerGenerationCost(): number {
  return Math.ceil((IMAGE_MODELS[0]?.imagePrice ?? 0) * BILLING_MARKUP)
}

/** Inpainting фона под товар — второй платный проход. */
export function bannerInpaintCost(): number {
  const price = IMAGE_MODELS.find((m) => m.id === BANNER_INPAINT_MODEL)?.imagePrice ?? 12.34
  return Math.ceil(price * BILLING_MARKUP)
}

/** Баннер с фото товара: фон + подстройка ткани под товар. */
export function bannerWithPhotoCost(): number {
  return bannerGenerationCost() + bannerInpaintCost()
}

/** Фон без предметов: товар накладывается отдельно, чтобы не искажать его вид. */
export function bannerPhotoPrompt(command: BannerCommand): string {
  return (
    'Чистый фон для рекламного баннера ювелирного бренда: богатые текстуры, плавные ' +
    'градиенты, приглушённый свет, макросъёмка, ощущение роскоши и утончённости. ' +
    'На изображении нет ни одного предмета, кольца, украшения или товара — товар будет ' +
    'добавлен отдельно. ' +
    textInstruction(command.text) +
    (command.backgroundPrompt ? `Дополнительно: ${command.backgroundPrompt}. ` : '') +
    `Формат: ${command.size}.`
  )
}

/** Модель перерисовывает только ткань вокруг товара — сам товар и надписи не трогаем. */
export function bannerInpaintPrompt(command: BannerCommand): string {
  const task = command.backgroundPrompt ? ` Ткань: ${command.backgroundPrompt}.` : ''
  return (
    'Тот же кадр с тем же украшением в том же положении. Перерисуй только ткань вокруг него: ' +
    'мягкие складки, лёгкое вдавливание ткани под украшением, плотную контактную тень у контура, ' +
    'мягкую падающую тень и слабое отражение в ткани.' + task +
    ' Сохрани само украшение без изменений — его пиксели будут восстановлены отдельно. ' +
    'Сохрани все уже имеющиеся на кадре надписи в точности, без переписывания. ' +
    'Без других предметов и логотипов.'
  )
}

/** Стоимость вписывания товара: один проход, фон отдельно не генерируется. */
export function bannerIntegrateCost(quality: BannerIntegrateQuality = 'hd'): number {
  const providerCost = BANNER_INTEGRATE_QUALITIES[quality].providerCost
  return Math.ceil(providerCost * BILLING_MARKUP)
}

/**
 * Зафиксированный рецепт «вписать товар в фон»: модель сама рисует украшение
 * как часть сцены. Вклейки исходных пикселей нет — иначе товар выглядит наклейкой.
 */
export function bannerIntegratePrompt(command: BannerCommand): string {
  const extra = command.backgroundPrompt ? ` Дополнительно по фону: ${command.backgroundPrompt}.` : ''
  return (
    `Рекламный баннер для ювелирного бренда, формат ${command.size}, новогодняя тема. ` +
    'В качестве reference приложено конкретное ювелирное кольцо с сердцевидным ' +
    'розово-персиковым камнем и двумя багетными боковыми камнями в серебристом металле. ' +
    'Размести это точное кольцо СТРОГО ПО ЦЕНТРУ кадра. ' +
    'Нарисуй само кольцо заново как часть сцены: правильный рекламный свет, ' +
    'естественную контактную тень под ним, мягкую падающую тень и деликатное ' +
    'отражение в ткани. Сохрани форму сердца, огранку и пропорции кольца ' +
    'узнаваемыми, но без эффекта вырезанной наклейки. ' +
    'Фон: мягкая атласная ткань в фирменных цветах #6a4238, #a18e77 и #dcd1bf, ' +
    'богатые текстуры и плавные градиенты, новогодняя ёлка и золотые ёлочные шары, ' +
    'атмосфера роскоши и утончённости.' + extra +
    ' Максимальная детализация и резкость, фотореализм. ' +
    'На изображении нет ни одного текста, букв, логотипа и водяного знака — ' +
    'все надписи будут добавлены отдельно.'
  )
}

const ALIASES = ['баннер', 'banner', 'баннеры']

const OPTIONS: Record<string, string[]> = {
  background: ['фон', 'background', 'фонопис'],
  text: ['текст', 'text'],
  legal: ['юр', 'юртекст', 'legal'],
  layout: ['позиция', 'позиции', 'layout'],
  mode: ['режим', 'mode', 'способ'],
  quality: ['качество', 'quality', 'разреш', 'res'],
  // Старые поля теперь просто строки одного поля «текст» — обратная совместимость.
  legacy: [
    'заголовок', 'headline', 'текст1',
    'скидкаподпись', 'discountlabel', 'скидка', 'discount',
    'промоподпись', 'promolabel', 'промо', 'код',
    'заголовок2', 'headline2', 'скидкаподпись2', 'discountlabel2',
    'скидка2', 'discount2', 'промоподпись2', 'promolabel2',
    'промо2', 'код2'
  ],
  layout2: ['позиция2', 'layout2']
}

const SIZE_RE = /(\d{2,4})\s*[xх×]\s*(\d{2,4})/i

function tokenize(input: string): string[] {
  const out: string[] = []
  let current = ''
  let quote = ''
  for (const ch of input) {
    if (quote) {
      current += ch
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      current += ch
      continue
    }
    if (/\s/.test(ch)) {
      if (current) out.push(current)
      current = ''
      continue
    }
    current += ch
  }
  if (current) out.push(current)
  return out
}

function unquote(value: string): string {
  let trimmed = value.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    if ((first === '"' || first === "'") && trimmed.endsWith(first)) {
      return trimmed.slice(1, -1)
    }
  }
  // Кавычки могут оказаться в середине токена: «ГОДОМ|"доп. скидка 30%»».
  // Токенайзер разбивает такой фрагмент на части — снимаем остатки по краям.
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) trimmed = trimmed.slice(1)
  if (trimmed.endsWith('"') || trimmed.endsWith("'")) trimmed = trimmed.slice(0, -1)
  return trimmed
}

function splitLines(value: string): string[] {
  return value
    .split('|')
    .map((line) => unquote(line))
    .filter(Boolean)
}

function parseLayout(value?: string): Record<string, unknown> | undefined {
  if (!value) return undefined
  const out: Record<string, unknown> = {}
  for (const pair of value.split(',')) {
    const [rawKey, rawValue] = pair.split(':')
    if (!rawKey || !rawValue) continue
    const key = rawKey.trim()
    const num = Number(rawValue.trim())
    out[key] = Number.isFinite(num) ? num : rawValue.trim()
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function normalizedKey(token: string): { key: string; value: string } | null {
  const eq = token.indexOf('=')
  if (eq <= 0) return null
  const raw = token.slice(0, eq).trim().toLowerCase()
  for (const [key, names] of Object.entries(OPTIONS)) {
    if (names.includes(raw)) return { key, value: unquote(token.slice(eq + 1)) }
  }
  return null
}

function parseProductMode(raw: string | undefined): BannerCommand['productMode'] {
  const mode = raw ?? ''
  if (/локальн|local|прост|быстр|без.?модел/i.test(mode)) return 'local'
  if (/вписать|integr|сцен|встро/i.test(mode)) return 'integrate'
  return 'model'
}

export function parseBannerCommand(raw: string): BannerCommand | null {
  const text = raw.trim()
  const first = /^\/([^\s]+)/.exec(text)
  if (!first) return null
  const command = first[1]?.toLowerCase() ?? ''
  if (!ALIASES.includes(command)) return null

  const tokens = tokenize(text.slice(first[0].length).trim())
  const values: Record<string, string> = {}
  const textParts: string[] = []
  const free: string[] = []
  let size: BannerSize | undefined

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i] as string
    const option = normalizedKey(token)
    if (option) {
      const parts: string[] = []
      while (i + 1 < tokens.length) {
        const next = tokens[i + 1] as string
        if (normalizedKey(next) || (SIZE_RE.test(next) && !size)) break
        parts.push(next)
        i += 1
      }
      const value = [option.value, ...parts.map(unquote)].join(' ').trim()
      if (option.key === 'text' || option.key === 'legacy') textParts.push(value)
      else values[option.key] = value
      continue
    }
    const match = SIZE_RE.exec(token)
    if (match && !size) {
      const candidate = `${match[1]}x${match[2]}`
      if (parseBannerSize(candidate)) {
        size = candidate
        continue
      }
    }
    free.push(unquote(token))
  }

  const model = IMAGE_MODELS[0]?.id ?? ''
  const price = IMAGE_MODELS[0]?.imagePrice
  const backgroundPrompt = values.background ?? free.join(' ').trim()
  const reuse = !backgroundPrompt
  const combinedText = [values.text, ...textParts].filter(Boolean).join('|')

  return {
    size: size ?? '1920x630',
    backgroundPrompt,
    reuse,
    text: combinedText ? splitLines(combinedText) : undefined,
    legal: values.legal ? splitLines(values.legal) : undefined,
    layout: parseLayout(values.layout ?? values.layout2),
    productMode: parseProductMode(values.mode),
    integrateQuality: /4k|uhd|3072/i.test(values.quality ?? '') ? '4k' : 'hd',
    cost: reuse || !price ? 0 : Math.ceil(price * BILLING_MARKUP),
    model
  }
}

export const BANNER_COMMAND_HELP =
  'Формат: /баннер ШиринаxВысота описание фона [текст=Надпись1|Надпись2] [юр=…]. ' +
  'Размер любой, например 1920x630, 1080x1080, 1200x628. ' +
  'Надписи из поля «текст» рисует модель и размещает в разных местах баннера. ' +
  'Юртекст верстается кодом и остаётся точным; задать другой можно полем «юр=…». ' +
  'Можно прикрепить фото товара — фон рисуется без предметов, а товар накладывается поверх без искажений. ' +
  'Добавь режим=локально, чтобы наложить товар локально без второго платного прохода. ' +
  'Добавь режим=вписать, чтобы модель сама нарисовала товар в сцене; качество=hd или качество=4k ' +
  'выбирает размер генерации (по умолчанию hd). ' +
  'Строки надписей разделяй |, значения с пробелами бери в кавычки.'
