export const IPC = {
  Ping: 'ping',
  EngineStart: 'engine:start',
  EngineStop: 'engine:stop',
  EngineStatus: 'engine:status',
  SessionCreate: 'session:create',
  SessionList: 'session:list',
  SessionSend: 'session:send',
  SessionInterrupt: 'session:interrupt',
  SessionRename: 'session:rename',
  SessionMessages: 'session:messages',
  SessionDelete: 'session:delete',
  SessionModel: 'session:model',
  SessionModelsMigrate: 'session:models:migrate',
  SessionFallbackSet: 'session:fallback:set',
  SessionEvents: 'session:events',
  ModelList: 'model:list',
  ModelsFetch: 'models:fetch',
  BalanceGet: 'balance:get',
  BillingHistory: 'billing:history',
  ProjectList: 'project:list',
  ProjectAdd: 'project:add',
  ProjectRemove: 'project:remove',
  ProjectRename: 'project:rename',
  ThemeSet: 'ui:theme:set',
  ThemeEvents: 'ui:theme',
  SettingsGet: 'settings:get',
  SettingsSave: 'settings:save',
  UpdateCheck: 'update:check',
  UpdateDownload: 'update:download',
  UpdateInstall: 'update:install',
  UpdateEvents: 'update:events',
  SpeechTranscribe: 'speech:transcribe',
  BrowserShow: 'browser:show',
  BrowserHide: 'browser:hide',
  BrowserNavigate: 'browser:navigate',
  BrowserBack: 'browser:back',
  BrowserForward: 'browser:forward',
  BrowserReload: 'browser:reload',
  BrowserBounds: 'browser:bounds',
  BrowserEvents: 'browser:events',
  AdminStatus: 'admin:status',
  SoundPlay: 'sound:play',
  ClipboardWrite: 'clipboard:write',
  AccountStatus: 'account:status',
  AccountLoginStart: 'account:login:start',
  AccountLoginCancel: 'account:login:cancel',
  AccountLogout: 'account:logout',
  AccountOpenUrl: 'account:open-url',
  AccountEvents: 'account:events',
  PlanGet: 'plan:get',
  QuestionReply: 'question:reply',
  QuestionReject: 'question:reject',
  QuestionEvents: 'question:events',
  MediaImageGenerate: 'media:image:generate',
  MediaVideoCreate: 'media:video:create',
  MediaVideoStatus: 'media:video:status',
  MediaSave: 'media:save',
  MediaLoad: 'media:load',
  /** Скачать удалённую картинку/видео в main и вернуть data URL (CSP рендерера запрещает https). */
  MediaFetch: 'media:fetch',
  /** Прочитать локальный файл (картинку) по абсолютному пути и вернуть data URL. */
  FileLoad: 'file:load',
  /** Список гарнитур, установленных в системе. */
  FontList: 'font:list',
  BannerCompose: 'banner:compose',
  BannerPlaceProduct: 'banner:place-product',
  BannerInpaint: 'banner:inpaint',
  BannerCutProduct: 'banner:cut-product'
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]

export interface PingRequest {
  nonce: number
}

export interface PingResponse {
  nonce: number
  pong: string
  ts: number
}

export type EngineState =
  | 'stopped'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'error'

export interface EngineStatus {
  state: EngineState
  pid?: number
  port?: number
  error?: string
}

export interface SessionInfo {
  id: string
  title: string
  createdAt: string
  updatedAt?: string
  model?: string
}

export interface ProjectInfo {
  id: string
  name: string
  path: string
}

export interface SessionMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  ts: number
}

export interface SessionAttachment {
  uri: string
  name?: string
  /** Имя сохранённого файла в каталоге медиа приложения. */
  path?: string
}

export interface ModelInfo {
  id: string
  label: string
  providerID: string
}

/** Ответ на запрос баланса ProxyAPI. */
export type BalanceResult =
  | { ok: true; balance: number; budget?: { limit: number; used: number } }
  | { ok: false; error: string }

/** Операция по балансу (списание, пополнение, возврат). */
export interface BillingTransaction {
  id: string
  type: 'image' | 'video' | 'topup'
  model?: string
  amount: number
  status: 'hold' | 'charged' | 'refunded'
  createdAt: number
  chargedAt?: number
  refundedAt?: number
}

export type BillingHistoryResult =
  | { ok: true; transactions: BillingTransaction[] }
  | { ok: false; error: string }

/** Статус аккаунта Milutti (по образцу device-code входа). */
export type AccountState = 'signed-out' | 'authorizing' | 'signed-in'

export interface AccountInfo {
  id: string
  email?: string
  plan?: string
}

export interface DeviceCode {
  deviceCode: string
  userCode: string
  verificationUrl: string
  expiresIn: number
  interval: number
}

export interface AccountStatus {
  state: AccountState
  account?: AccountInfo
  device?: DeviceCode
  error?: string
}

export type AccountEvent =
  | { type: 'status'; status: AccountStatus }
  | { type: 'device'; device: DeviceCode }

/** План/лицензия пользователя, синхронизируемые с сервером. */
export interface PlanSnapshot {
  active: boolean
  code?: string
  name?: string
  status?: string
  balance?: number
  credits?: number
  trialEndsAt?: string
  reason?: string
}

/** Запрос на выбор пользователя (инструмент question). */
export interface QuestionOption {
  label: string
  description?: string
}

export interface QuestionItem {
  header: string
  question: string
  options: QuestionOption[]
  multiple?: boolean
  /** Поле допускает произвольный текст пользователя вместо варианта. */
  custom?: boolean
}

export interface QuestionRequest {
  id: string
  sessionId: string
  questions: QuestionItem[]
}

export type QuestionEvent =
  | { type: 'request'; request: QuestionRequest }
  | { type: 'resolved'; id: string }

/** Генерация изображения через платный шлюз MILUTTI. */
export interface MediaImageRequest {
  prompt: string
  model: string
  size?: string
  n?: number
  /** Входное изображение (data URL), например фото товара для фона. */
  image?: string
}

export interface MediaImageResult {
  ok: boolean
  /** data:image/...;base64 — готовые картинки. */
  images?: string[]
  model?: string
  error?: string
}

/** Генерация видео: задача создаётся, затем опрашивается до завершения. */
export interface MediaVideoRequest {
  prompt: string
  model: string
  /** Опционально: картинка для анимации (data URL). */
  image?: string
  size?: string
  duration?: number
  /** Соотношение сторон: 16:9, 9:16, 1:1 и т.п. */
  aspectRatio?: string
  /** Входные кадры: первый и/или последний. */
  frames?: Array<{
    dataUrl: string
    type: 'first_frame' | 'last_frame'
  }>
  /** Выключаем звук, если провайдер блокирует генерацию по авторским правам. */
  generateAudio?: boolean
}

export interface MediaVideoTask {
  ok: boolean
  id?: string
  status?: 'queued' | 'in_progress' | 'completed' | 'failed' | 'cancelled'
  /** URL готового файла (иногда — data URL). */
  url?: string
  error?: string
}

export type VideoQuality = '480p' | '720p' | '1080p' | '4K'

/** Сохранение сгенерированного медиа на диск для переживания перезапуска. */
export interface MediaSaveRequest {
  dataUrl: string
  name: string
  /** Папка проекта — туда кладём «Медиа». Без неё — каталог данных приложения. */
  projectPath?: string
}

/** Произвольный размер баннера: «1920x630», «1080x1080», «1200x628» и т.п. */
export type BannerSize = string

export interface BannerDimensions {
  width: number
  height: number
}

const BANNER_SIZE_RE = /^(\d{2,4})\s*[xх×]\s*(\d{2,4})$/i

/** Разбирает размер вида «1920x630» и проверяет разумные пределы. */
export function parseBannerSize(raw: string | undefined | null): BannerDimensions | null {
  if (typeof raw !== 'string') return null
  const match = BANNER_SIZE_RE.exec(raw.trim())
  if (!match) return null
  const width = Number(match[1])
  const height = Number(match[2])
  if (width < 200 || height < 200 || width > 4096 || height > 4096) return null
  return { width, height }
}

/** Размер, который принимает модель редактирования: обе стороны кратны 16. */
export function bannerEditSize(size: BannerSize): string {
  const d = parseBannerSize(size) ?? { width: 1920, height: 630 }
  const round = (n: number): number => Math.min(2048, Math.max(64, Math.ceil(n / 16) * 16))
  return `${round(d.width)}x${round(d.height)}`
}

/**
 * Сборка баннера: AI рисует фон вместе с надписями (одно поле «текст»),
 * а юртекст верстается кодом — он должен быть абсолютно точным.
 */
export interface BannerConfig {
  /** Фон с надписями от модели (data:image/...;base64). */
  background: string
  size: BannerSize
  /** Строки надписей — для справки и будущих пересборок. */
  text?: string[]
  /** true — надписи верстает код (режим «вписать», модель их не рисует). */
  renderText?: boolean
  /** Промо-блоки: крупный код и подпись под ним или справа от него. */
  promo?: Array<{
    code: string
    label?: string[]
    labelPosition?: 'under' | 'right' | 'left' | 'above'
  }>
  /** Логотип data URL — добавляется кодом при renderText. */
  logo?: string
  /** Шрифт надписей: 'bahnschrift' или по умолчанию Century Gothic. */
  font?: string
  /** Путь к шрифту юртекста; по умолчанию Roboto VF. */
  legalFont?: string
  /** Юртекст — верстается кодом без изменений. */
  legal?: string[]
  gold?: [number, number, number] | 'auto'
  layout?: Record<string, unknown>
}

export interface BannerResult {
  ok: boolean
  /** Готовый баннер PNG (data:image/png;base64). */
  dataUrl?: string
  /** Тот же баннер в WebP — легче для скачивания. */
  webpDataUrl?: string
  width?: number
  height?: number
  error?: string
}

/** Модель, которая умеет редактировать изображение по маске (inpainting). */
export const BANNER_INPAINT_MODEL = 'openai/gpt-image-2.6-flare'

/**
 * Проверенный рецепт «вписать товар в фон»: вырезанное фото подаётся модели
 * как reference, и она сама рисует украшение вместе со светом и тенью.
 * Вклейки исходных пикселей нет — поэтому товар не выглядит наклейкой.
 */
export const BANNER_INTEGRATE_MODEL = 'bytedance-seed/seedream-5-0-flash'

/**
 * Два рабочих размера генерации. Провайдер ограничивает вывод 4 624 220
 * пикселями, поэтому 3840x1280 не принимается — «4K» здесь значит 3072x1024.
 * providerCost — фактический расход провайдера, зафиксированный в тестах.
 */
export const BANNER_INTEGRATE_QUALITIES = {
  hd: { label: 'HD', size: '2560x854', providerCost: 5.15 },
  '4k': { label: '4K', size: '3072x1024', providerCost: 7.32 }
} as const
export type BannerIntegrateQuality = keyof typeof BANNER_INTEGRATE_QUALITIES

/** Локальная вырезка товара с прозрачным фоном — бесплатный шаг перед генерацией. */
export interface BannerCutProductRequest {
  /** Исходное фото товара (data:image/...;base64). */
  product: string
}

/**
 * Inpainting фона под товар: модель перерисовывает ткань вокруг кольца
 * (складки, тени, отражение), исходные пиксели товара вклеиваются поверх.
 */
export interface BannerInpaintRequest {
  /** Чистый фон без предметов (data:image/...;base64). */
  background: string
  /** Исходное фото товара (data:image/...;base64). */
  product: string
  size: BannerSize
  /** Что нарисовать вокруг товара. */
  prompt: string
  productHeight?: number
  centerX?: number
  centerY?: number
}

/** Наложение исходного фото товара на сгенерированный фон — без перерисовки товара. */
export interface BannerPlaceProductRequest {
  /** Чистый фон без предметов (data:image/...;base64). */
  background: string
  /** Исходное фото товара (data:image/...;base64). */
  product: string
  size: BannerSize
  productHeight?: number
  centerX?: number
  centerY?: number
}

export interface MediaLoadRequest {
  path: string
  projectPath?: string
}

export interface MediaSaveResult {
  ok: boolean
  /** Имя файла внутри каталога медиа (без путей). */
  path?: string
  error?: string
}

export interface MediaFetchRequest {
  url: string
}

export interface MediaFetchResult {
  ok: boolean
  /** data:<mime>;base64,… — готов к показу в ленте и сохранению на диск. */
  dataUrl?: string
  error?: string
}

export interface FileLoadRequest {
  path: string
}

export interface MediaModelInfo {
  id: string
  name: string
  description?: string
  /** Ориентировочная цена провайдера за 1 секунду по качествам, ₽ (видео). */
  prices?: Partial<Record<VideoQuality, number>>
  /** Ориентировочная цена провайдера за одну картинку, ₽. */
  imagePrice?: number
  /** Принимает входные кадры (frame_images: первый и/или последний). */
  supportsFrames?: boolean
  /** Размеры видео, которые реально принимает модель (поле size). */
  sizes?: string[]
}

/**
 * Наценка Milutti поверх стоимости провайдера. Должна совпадать с MARKUP в
 * apps/server/src/index.mjs — обе цены (в UI и при списании) считаются как
 * ceil(цена провайдера × BILLING_MARKUP).
 */
export const BILLING_MARKUP = 1.5

/** Модели генерации изображений, доступные через шлюз. */
export const IMAGE_MODELS: MediaModelInfo[] = [
  { id: 'tencent/hy-image-v3.5-preview', name: 'HY Image 3.5 (бюджетная)', description: 'Самая экономная модель в каталоге. Подойдёт для черновиков и простых сцен.', imagePrice: 4 },
  { id: 'tencent/hy-world-2.1-panorama', name: 'HY World 2.1 Panorama (бюджетная)', description: 'Панорамные и широкие сцены от Tencent. Хороша для пейзажей и обзорных кадров.', imagePrice: 2.5 },
  { id: 'recraft/recraft-v4.1-flash', name: 'Recraft V4.1 Flash (бюджетная)', description: 'Быстрая и дешёвая модель от Recraft. Хороша для идей и простых иллюстраций.', imagePrice: 2.5 },
  { id: 'black-forest-labs/flux-3-image-klein', name: 'FLUX 3 Klein (бюджетная)', description: 'Облегчённая версия FLUX — низкая цена при хорошем качестве.', imagePrice: 3 },
  { id: 'krea/krea-2-medium-turbo', name: 'Krea 2 Medium Turbo (бюджетная)', description: 'Быстрая генерация по приятной цене. Для повседневных картинок.', imagePrice: 4.5 },
  { id: 'qwen/qwen-image-2.1-turbo', name: 'Qwen Image 2.1 Turbo (бюджетная)', description: 'Экономичная модель Qwen с хорошей детализацией.', imagePrice: 5 },
  { id: 'bytedance-seed/seedream-5-0-flash', name: 'Seedream 5.0 Flash (бюджетная)', description: 'Быстрая версия Seedream — аккуратные детали за небольшие деньги.', imagePrice: 5 },
  { id: 'qwen/qwen-image-3-pro', name: 'Qwen Image 3 Pro', description: 'Детальные сцены и работа с текстом на изображении. Полезна для сложных композиций.', imagePrice: 5.72 },
  { id: 'sourceful/riverflow-v2-fast', name: 'Riverflow V2 Fast', description: 'Необычные стили и быстрая генерация от Sourceful.', imagePrice: 6 },
  { id: 'bytedance-seed/seedream-4.5', name: 'Seedream 4.5', description: 'Проверенная модель ByteDance с приятной стилизацией.', imagePrice: 10 },
  { id: 'openai/gpt-image-2.6-flare', name: 'GPT Image 2.6 Flare', description: 'Универсальная по умолчанию: точно следует описанию, хорошо держит текст на картинке. Выбирай, если нужен предсказуемый результат.', imagePrice: 12.34 },
  { id: 'black-forest-labs/flux.2-klein-4b', name: 'FLUX 2 Klein', description: 'Быстрая и экономная модель. Подойдёт для черновиков, идей и простых картинок, когда важна скорость.', imagePrice: 15 },
  { id: 'microsoft/mai-image-2.7-flash', name: 'MAI Image 2.7 Flash', description: 'Оперативная генерация от Microsoft. Выбирай, когда нужно быстро получить результат.', imagePrice: 15 },
  { id: 'bytedance-seed/seedream-5-0-lite', name: 'Seedream 5.0 Lite', description: 'Аккуратные детали и приятная стилизация. Хороша для иллюстраций и дизайна.', imagePrice: 18.97 },
  { id: 'openai/gpt-image-2.6-sunburst', name: 'GPT Image 2.6 Sunburst', description: 'Более выразительная и яркая подача. Хороша для постеров, обложек и стилизованных сцен.', imagePrice: 22.39 }
]

/** Модели генерации видео, доступные через шлюз. */
export const VIDEO_MODELS: MediaModelInfo[] = [
  { id: 'x-ai/grok-imagine-video-1.5-lite', name: 'Grok Imagine 1.5 Lite (бюджетная)', description: 'Облегчённая версия Grok — одна из самых дешёвых в каталоге.', prices: { '480p': 2.74, '720p': 4.11, '1080p': 18.95 } },
  { id: 'bytedance/seedance-2.0-mini', name: 'Seedance 2.0 Mini (бюджетная)', description: 'Облегчённая версия Seedance для черновиков и простых сцен.', prices: { '480p': 4, '720p': 8 }, supportsFrames: true, sizes: ['480x480', '640x480', '854x480', '1120x480', '480x640', '480x854', '720x720', '960x720', '1280x720', '1680x720', '720x960', '720x1280'] },
  { id: 'google/veo-3.1-lite', name: 'Veo 3.1 Lite (бюджетная)', description: 'Облегчённый Veo с хорошим соотношением цены и качества.', prices: { '720p': 4.11, '1080p': 6.74 }, sizes: ['1280x720', '720x1280', '1920x1080', '1080x1920'] },
  { id: 'x-ai/grok-imagine-video', name: 'Grok Imagine Video (бюджетная)', description: 'Креативные сцены от xAI по низкой цене.', prices: { '480p': 6.74, '720p': 9.47 }, sizes: ['854x480', '1280x720', '480x854', '720x1280', '480x480', '720x720', '640x480', '960x720', '480x640', '720x960', '720x480', '1080x720', '480x720', '720x1080', '1120x480', '1680x720', '1200x480', '1800x720'] },
  { id: 'minimax/hailuo-3', name: 'Hailuo 3', description: 'Плавное движение и реалистичные люди. Лучше всего для сцен с персонажами.', prices: { '480p': 6.74, '1080p': 11.58 } },
  { id: 'alibaba/wan-3.0', name: 'Wan 3.0', description: 'Детализированные сцены и движения от Alibaba. Хороша для пейзажей и сложных сцен.', prices: { '480p': 6.74, '720p': 13.68, '1080p': 27.37 }, supportsFrames: true },
  { id: 'bytedance/seedance-2.0-fast', name: 'Seedance 2.0 Fast (бюджетная)', description: 'Быстрая версия Seedance для черновиков — дешевле полной модели.', prices: { '480p': 7, '720p': 16 }, supportsFrames: true, sizes: ['480x480', '640x480', '854x480', '1120x480', '480x640', '480x854', '720x720', '960x720', '1280x720', '1680x720', '720x960', '720x1280'] },
  { id: 'alibaba/wan-3.0-prime', name: 'Wan 3.0 Prime', description: 'Улучшенная Wan с более детальным движением.', prices: { '480p': 9.16, '720p': 18.95, '1080p': 37.89 }, supportsFrames: true },
  { id: 'google/veo-3.1-fast', name: 'Veo 3.1 Fast', description: 'Быстрая генерация от Google, видео со звуком. Хороша, когда важна скорость.', prices: { '720p': 11.58, '1080p': 13.68, '4K': 33.68 }, sizes: ['1280x720', '1080x1920', '1920x1080', '720x1280', '3840x2160', '2160x3840'] },
  { id: 'x-ai/grok-imagine-video-1.5', name: 'Grok Imagine Video 1.5', description: 'Креативные и необычные сцены от xAI. Для экспериментов и нестандартных идей.', prices: { '480p': 11.58, '720p': 18.95, '1080p': 33.68 } },
  { id: 'bytedance/seedance-2.6', name: 'Seedance 2.6', description: 'Универсальная по умолчанию: гибкие сцены, качество до 4K, со звуком.', prices: { '480p': 14, '720p': 54, '1080p': 132, '4K': 215 }, supportsFrames: true, sizes: ['1280x720', '1112x834', '960x960', '834x1112', '720x1280', '1470x630', '1920x1080', '1664x1248', '1440x1440', '1248x1664', '1080x1920', '2206x946', '3840x2160', '3326x2494', '2880x2880', '2494x3326', '2160x3840', '4398x1886'] },
  { id: 'kwaivgi/kling-v4.0-flash', name: 'Kling 4.0 Flash (бюджетная)', description: 'Быстрая версия Kling дешевле обычной.', prices: { '720p': 20 }, sizes: ['1280x720', '720x1280', '720x720', '960x720', '720x960', '1680x720'] },
  { id: 'kwaivgi/kling-v4.0', name: 'Kling 4.0', description: 'Кинематографичные планы и выразительное движение, со звуком. Для «красиво и как в кино».', prices: { '720p': 33, '1080p': 50, '4K': 115 }, sizes: ['1280x720', '720x1280', '720x720', '960x720', '720x960', '1680x720', '1920x1080', '1080x1920', '1080x1080', '1440x1080', '1080x1440', '2520x1080', '3840x2160', '2160x3840', '2160x2160', '2880x2160', '2160x2880', '5040x2160'] }
]

export type SessionEvent =
  | { type: 'message'; sessionId: string; messageId: string; message: SessionMessage }
  /** Потоковый ответ: создание сообщения, приращение текста, завершение. */
  | { type: 'message-start'; sessionId: string; messageId: string; role: SessionMessage['role']; text: string; ts: number }
  | { type: 'message-delta'; sessionId: string; messageId: string; delta: string }
  | { type: 'message-end'; sessionId: string; messageId: string; text: string; ts: number }
  | { type: 'status'; sessionId: string; busy: boolean }
  | { type: 'title'; sessionId: string; title: string }
  | { type: 'model'; sessionId: string; model: string }
  | { type: 'fallback'; sessionId: string; from: string; to: string; reason?: string }
  | { type: 'fallback-exhausted'; sessionId: string; error: string; reason?: string }
  | { type: 'error'; sessionId: string; error: string }
  /** Промежуточные размышления модели. text — полный накопленный текст. */
  | { type: 'reasoning'; sessionId: string; text: string }
  /** Модель просит пользователя выбрать вариант(ы). */
  | { type: 'question'; request: QuestionRequest }
  | { type: 'question-resolved'; id: string }

export type ProviderId =
  | 'groq'
  | 'cerebras'
  | 'github-copilot'
  | 'openrouter'
  | 'google'
  | 'openai'
  | 'proxyapi'
  | 'opencode'
  | 'gigachat'
  | 'yandexgpt'

/** Соцсети, для которых храним ключи будущего контент-завода. */
export type SocialNetworkId =
  | 'telegram'
  | 'vk'
  | 'ok'
  | 'youtube'
  | 'zen'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  | 'x'
  | 'linkedin'
  | 'reddit'
  | 'pinterest'
  | 'medium'
  | 'substack'
  | 'discord'
  | 'slack'
  | 'twitch'
  | 'mastodon'
  | 'bluesky'
  | 'threads'
  | 'whatsapp'
  | 'signal'
  | 'viber'
  | 'snapchat'

export interface SocialNetworkMeta {
  label: string
  hint: string
  keysUrl?: string
}

export const SOCIAL_NETWORKS: Record<SocialNetworkId, SocialNetworkMeta> = {
  telegram: { label: 'Telegram', hint: 'Токен бота от BotFather', keysUrl: 'https://t.me/BotFather' },
  vk: { label: 'ВКонтакте', hint: 'Токен сообщества или пользователя', keysUrl: 'https://vk.com/dev/access_token' },
  ok: { label: 'Одноклассники', hint: 'Токен приложения', keysUrl: 'https://apiok.ru/dev/' },
  youtube: { label: 'YouTube', hint: 'OAuth-клиент или API-ключ', keysUrl: 'https://console.cloud.google.com/apis/credentials' },
  zen: { label: 'Дзен', hint: 'Токен для публикации', keysUrl: 'https://dzen.ru/' },
  tiktok: { label: 'TikTok', hint: 'Access token', keysUrl: 'https://developers.tiktok.com/' },
  instagram: { label: 'Instagram', hint: 'Токен Graph API', keysUrl: 'https://developers.facebook.com/docs/instagram-api/' },
  facebook: { label: 'Facebook', hint: 'Токен страницы', keysUrl: 'https://developers.facebook.com/' },
  x: { label: 'X (Twitter)', hint: 'Bearer token', keysUrl: 'https://developer.x.com/' },
  linkedin: { label: 'LinkedIn', hint: 'OAuth-токен', keysUrl: 'https://www.linkedin.com/developers/' },
  reddit: { label: 'Reddit', hint: 'Client ID и secret', keysUrl: 'https://www.reddit.com/prefs/apps' },
  pinterest: { label: 'Pinterest', hint: 'Access token', keysUrl: 'https://developers.pinterest.com/' },
  medium: { label: 'Medium', hint: 'Integration token', keysUrl: 'https://medium.com/me/settings' },
  substack: { label: 'Substack', hint: 'API-ключ', keysUrl: 'https://substack.com/' },
  discord: { label: 'Discord', hint: 'Токен бота', keysUrl: 'https://discord.com/developers/applications' },
  slack: { label: 'Slack', hint: 'Токен бота', keysUrl: 'https://api.slack.com/apps' },
  twitch: { label: 'Twitch', hint: 'OAuth-токен', keysUrl: 'https://dev.twitch.tv/console' },
  mastodon: { label: 'Mastodon', hint: 'Access token', keysUrl: 'https://docs.joinmastodon.org/' },
  bluesky: { label: 'Bluesky', hint: 'Пароль приложения', keysUrl: 'https://bsky.app/settings/app-passwords' },
  threads: { label: 'Threads', hint: 'Access token', keysUrl: 'https://developers.facebook.com/docs/threads/' },
  whatsapp: { label: 'WhatsApp', hint: 'Токен Cloud API', keysUrl: 'https://developers.facebook.com/docs/whatsapp/' },
  signal: { label: 'Signal', hint: 'Нужен отдельный мост', keysUrl: 'https://signal.org/' },
  viber: { label: 'Viber', hint: 'Токен бота', keysUrl: 'https://developers.viber.com/' },
  snapchat: { label: 'Snapchat', hint: 'Access token', keysUrl: 'https://developers.snap.com/' }
}

/**
 * Логотипы соцсетей. Simple Icons CDN отдаёт цветные SVG, но часть брендов
 * из него исчезла — для них берём SVG с Викисклада. Все URL превращаются
 * в data URL через mediaFetch, прямой src в рендерере запрещён CSP.
 */
const SIMPLE_ICONS_CDN = 'https://cdn.simpleicons.org/'
const WIKIMEDIA_CDN = 'https://upload.wikimedia.org/wikipedia/commons/'

export const SOCIAL_LOGOS: Partial<Record<SocialNetworkId, string>> = {
  telegram: `${SIMPLE_ICONS_CDN}telegram`,
  vk: `${SIMPLE_ICONS_CDN}vk`,
  ok: `${SIMPLE_ICONS_CDN}odnoklassniki`,
  youtube: `${SIMPLE_ICONS_CDN}youtube`,
  zen: `${WIKIMEDIA_CDN}5/59/Zen_logo_2024.svg`,
  tiktok: `${SIMPLE_ICONS_CDN}tiktok`,
  instagram: `${SIMPLE_ICONS_CDN}instagram`,
  facebook: `${SIMPLE_ICONS_CDN}facebook`,
  x: `${SIMPLE_ICONS_CDN}x`,
  linkedin: `${WIKIMEDIA_CDN}8/81/LinkedIn_icon.svg`,
  reddit: `${SIMPLE_ICONS_CDN}reddit`,
  pinterest: `${SIMPLE_ICONS_CDN}pinterest`,
  medium: `${SIMPLE_ICONS_CDN}medium`,
  substack: `${SIMPLE_ICONS_CDN}substack`,
  discord: `${SIMPLE_ICONS_CDN}discord`,
  slack: `${WIKIMEDIA_CDN}d/d5/Slack_icon_2019.svg`,
  twitch: `${SIMPLE_ICONS_CDN}twitch`,
  mastodon: `${SIMPLE_ICONS_CDN}mastodon`,
  bluesky: `${SIMPLE_ICONS_CDN}bluesky`,
  threads: `${SIMPLE_ICONS_CDN}threads`,
  whatsapp: `${SIMPLE_ICONS_CDN}whatsapp`,
  signal: `${SIMPLE_ICONS_CDN}signal`,
  viber: `${SIMPLE_ICONS_CDN}viber`,
  snapchat: `${SIMPLE_ICONS_CDN}snapchat`
}

/** Единственный рабочий режим: всё через Milutti, оплата с баланса пользователя. */
export type BillingMode = 'paid'

export type AutomationMode = 'auto' | 'manual'

export interface ToggleInfo {
  label: string
  hint: string
}

export const BILLING_INFO: Record<BillingMode, ToggleInfo> = {
  paid: {
    label: 'Milutti',
    hint: 'Все запросы идут через Milutti, без VPN. Генерация картинок и видео — с баланса аккаунта.'
  }
}

export const AUTOMATION_INFO: Record<AutomationMode, ToggleInfo> = {
  auto: {
    label: 'Авто',
    hint: 'Приложение само определяет сложность запроса и переключает модель'
  },
  manual: {
    label: 'Ручной',
    hint: 'Модель выбираете вы — приложение её не меняет'
  }
}

const PROVIDER_NPM: Record<ProviderId, string | undefined> = {
  groq: '@ai-sdk/groq',
  cerebras: '@ai-sdk/cerebras',
  'github-copilot': '@ai-sdk/openai-compatible',
  openrouter: '@openrouter/ai-sdk-provider',
  google: '@ai-sdk/google',
  openai: '@ai-sdk/openai',
  proxyapi: '@ai-sdk/openai-compatible',
  opencode: '@ai-sdk/openai-compatible',
  gigachat: '@ai-sdk/openai-compatible',
  yandexgpt: '@ai-sdk/openai-compatible'
}

const PROVIDER_ENV: Record<ProviderId, string> = {
  groq: 'GROQ_API_KEY',
  cerebras: 'CEREBRAS_API_KEY',
  'github-copilot': 'COPILOT_GITHUB_TOKEN',
  openrouter: 'OPENROUTER_API_KEY',
  google: 'GOOGLE_API_KEY',
  openai: 'OPENAI_API_KEY',
  proxyapi: 'PROXYAPI_API_KEY',
  // Бесплатные модели OpenCode работают без ключа, платные — с ключом Console.
  opencode: 'OPENCODE_API_KEY',
  gigachat: 'GIGACHAT_API_KEY',
  yandexgpt: 'YANDEXGPT_API_KEY'
}

export interface ProviderMeta {
  label: string
  envKey: string
  npm?: string
  models: string[]
  chainModel?: string
  hint: string
  keysUrl?: string
  baseURL?: string
}

export const PROVIDER_INFO: Record<ProviderId, ProviderMeta> = {
  groq: {
    label: 'Groq',
    envKey: 'GROQ_API_KEY',
    npm: '@ai-sdk/groq',
    models: ['groq/openai/gpt-oss-120b', 'groq/qwen/qwen3.8-27b'],
    chainModel: 'groq/openai/gpt-oss-120b',
    hint: 'Бесплатно: ~30 запросов/мин, ~1000/день, ~200K токенов/день.',
    keysUrl: 'https://console.groq.com/keys'
  },
  cerebras: {
    label: 'Cerebras',
    envKey: 'CEREBRAS_API_KEY',
    npm: '@ai-sdk/cerebras',
    models: ['cerebras/qwen-3.8-27b', 'cerebras/gpt-oss-120b'],
    chainModel: 'cerebras/gpt-oss-120b',
    hint: 'Бесплатно: ~30 запросов/мин, ~1M токенов/день.',
    keysUrl: 'https://cloud.cerebras.ai'
  },
  'github-copilot': {
    label: 'GitHub Models',
    envKey: 'COPILOT_GITHUB_TOKEN',
    npm: '@ai-sdk/openai-compatible',
    models: [
      'github-copilot/openai/gpt-5.4-mini',
      'github-copilot/openai/gpt-5.3-codex',
      'github-copilot/anthropic/claude-haiku-4.5',
      'github-copilot/anthropic/claude-sonnet-4.6'
    ],
    chainModel: 'github-copilot/openai/gpt-5.4-mini',
    hint: 'Бесплатно с GitHub-токеном: ~15 запросов/мин, ~150/день.',
    keysUrl: 'https://github.com/settings/tokens'
  },
  openrouter: {
    label: 'OpenRouter',
    envKey: 'OPENROUTER_API_KEY',
    npm: '@openrouter/ai-sdk-provider',
    models: [
      'openrouter/nvidia/nemotron-3.5-lightning:free',
      'openrouter/nvidia/nemotron-3.5-super-vl:free',
      'openrouter/baidu/ernie-5.5-flash-preview:free',
      'openrouter/recursive/flint-v1.0:free',
      'openrouter/liquid/lfm-3-1.7b:free'
    ],
    chainModel: 'openrouter/nvidia/nemotron-3.5-lightning:free',
    hint: 'Бесплатные модели :free (~50/день при балансе <10$, ~1000/день при ≥10$).',
    keysUrl: 'https://openrouter.ai/settings/keys'
  },
  google: {
    label: 'Gemini (Google AI Studio)',
    envKey: 'GOOGLE_API_KEY',
    npm: '@ai-sdk/google',
    models: [
      'google/gemini-3.8-flash',
      'google/gemini-3.5-flash-lite',
      'google/gemini-3.1-pro-preview'
    ],
    chainModel: 'google/gemini-3.8-flash',
    hint: 'Бесплатный тариф AI Studio: ключ выдаётся бесплатно, лимиты по запросам/мин и /день. Контекст до 1M токенов.',
    keysUrl: 'https://aistudio.google.com/apikey'
  },
  openai: {
    label: 'OpenAI',
    envKey: 'OPENAI_API_KEY',
    npm: '@ai-sdk/openai',
    baseURL: 'https://api.openai.com/v1',
    models: [
      'openai/gpt-5.4',
      'openai/gpt-5.1',
      'openai/gpt-4.1'
    ],
    hint: 'Прямые запросы к OpenAI по вашему ключу, без наценки.',
    keysUrl: 'https://platform.openai.com/api-keys'
  },
  proxyapi: {
    label: 'Milutti',
    envKey: 'PROXYAPI_API_KEY',
    npm: '@ai-sdk/openai-compatible',
    baseURL: 'https://api.proxyapi.ru/v1',
    models: [
      'proxyapi/tencent/hy4-flash',
      'proxyapi/deepseek/deepseek-v4.1-flash',
      'proxyapi/z-ai/glm-5.4',
      'proxyapi/moonshotai/kimi-k3.1-pro',
      'proxyapi/qwen/qwen4-max',
      'proxyapi/openai/gpt-5.4'
    ],
    chainModel: 'proxyapi/tencent/hy4-flash',
    hint: 'Запросы идут через Milutti, без vpn'
  },
  opencode: {
    label: 'OpenCode',
    envKey: 'OPENCODE_API_KEY',
    npm: '@ai-sdk/openai-compatible',
    baseURL: 'https://opencode.ai/inference/openai/v1',
    models: [
      'opencode/big-pickle',
      'opencode/deepseek-v4.1-flash-free',
      'opencode/flint-v1.1-free',
      'opencode/hy4-flash-free',
      'opencode/iceman-free',
      'opencode/mimo-v2.6-flash-free',
      'opencode/muse-ember-1.1-free',
      'opencode/nemotron-3.5-lightning-free',
      'opencode/nemotron-3.5-super-vl-free',
      'opencode/amazon-ergo-1.0',
      'opencode/claude-fable-5',
      'opencode/claude-fable-5-1',
      'opencode/claude-fable-5-2',
      'opencode/claude-haiku-4-5',
      'opencode/claude-haiku-5-5',
      'opencode/claude-opus-4-5',
      'opencode/claude-opus-4-6',
      'opencode/claude-opus-4-7',
      'opencode/claude-opus-4-8',
      'opencode/claude-opus-5',
      'opencode/claude-opus-5-5',
      'opencode/claude-opus-5-6',
      'opencode/claude-sonnet-4-6',
      'opencode/claude-sonnet-5',
      'opencode/claude-sonnet-5-5',
      'opencode/claude-sonnet-5-6',
      'opencode/deepseek-v4.1-flash',
      'opencode/deepseek-v4.1-flash-fast',
      'opencode/deepseek-v4.1-flash-ultra-fast',
      'opencode/deepseek-v4-pro',
      'opencode/gemini-3.5-flash',
      'opencode/gemini-3.5-flash-lite',
      'opencode/gemini-3.6-flash',
      'opencode/gemini-3.7-flash',
      'opencode/gemini-3.8-flash',
      'opencode/gemini-4-argon',
      'opencode/gemini-4-carbon',
      'opencode/gemini-4-hydrogen',
      'opencode/gemini-4-neon',
      'opencode/gemini-helium',
      'opencode/glm-5.3',
      'opencode/glm-5.3-fast',
      'opencode/glm-5.3-flash',
      'opencode/gpt-5',
      'opencode/gpt-5.1',
      'opencode/gpt-5.1-codex',
      'opencode/gpt-5.1-codex-max',
      'opencode/gpt-5.1-codex-mini',
      'opencode/gpt-5.2',
      'opencode/gpt-5.2-codex',
      'opencode/gpt-5.3-codex',
      'opencode/gpt-5.3-codex-spark',
      'opencode/gpt-5.4',
      'opencode/gpt-5.4-mini',
      'opencode/gpt-5.4-nano',
      'opencode/gpt-5.4-pro',
      'opencode/gpt-5.5',
      'opencode/gpt-5.5-pro',
      'opencode/gpt-5.6-luna',
      'opencode/gpt-5.6-sol',
      'opencode/gpt-5.6-terra',
      'opencode/gpt-5-codex',
      'opencode/gpt-6.1-sol',
      'opencode/gpt-6.2-astra',
      'opencode/gpt-6.2-sol',
      'opencode/gpt-6.3-astra',
      'opencode/gpt-6-astra',
      'opencode/gpt-6-luna',
      'opencode/gpt-6-sol',
      'opencode/grok-4.5',
      'opencode/grok-4.6',
      'opencode/grok-4.7',
      'opencode/grok-build-0.1',
      'opencode/hy4',
      'opencode/kimi-k3',
      'opencode/kimi-k3.1-pro',
      'opencode/kimi-k3.1-pro-fast',
      'opencode/minimax-m2.5',
      'opencode/minimax-m2.7',
      'opencode/minimax-m3',
      'opencode/minimax-m3.1-flash',
      'opencode/mistral-large-4',
      'opencode/muse-ember-1.0',
      'opencode/muse-ember-1.1',
      'opencode/muse-spark-1.2',
      'opencode/muse-spark-1.3',
      'opencode/muse-wonder-1.0',
      'opencode/nemotron-3.5-super-vl',
      'opencode/qwen3.5-plus',
      'opencode/qwen3.6-plus',
      'opencode/qwen3.8-flash',
      'opencode/qwen3.8-max',
      'opencode/qwen3.8-omni-flash'
    ],
    // По умолчанию везде hy4-flash через Milutti; бесплатные модели
    // остаются в каталоге, но больше не выбираются автоматически.
    chainModel: 'proxyapi/tencent/hy4-flash',
    keysUrl: 'https://opencode.ai/console',
    hint: 'Бесплатные модели (Big Pickle, hy4-flash-free и др.) работают без ключа. Платные модели OpenCode требуют ключ Console — оплата напрямую OpenCode.'
  },
  gigachat: {
    label: 'Гигачат',
    envKey: 'GIGACHAT_API_KEY',
    npm: '@ai-sdk/openai-compatible',
    baseURL: 'https://gigachat.devices.sberbank.ru/api/v1',
    models: [
      'gigachat/GigaChat-2',
      'gigachat/GigaChat-2-Pro',
      'gigachat/GigaChat-2-Max',
      'gigachat/GigaChat-2-Lite'
    ],
    chainModel: 'gigachat/GigaChat-2',
    keysUrl: 'https://developers.sber.ru/docs/ru/gigachat/quickstart/start-api',
    hint: 'Авторизация пока не настроена: ключ передаётся как Bearer. OAuth-токен живёт около 30 минут.'
  },
  yandexgpt: {
    label: 'ЯндексGPT',
    envKey: 'YANDEXGPT_API_KEY',
    npm: '@ai-sdk/openai-compatible',
    baseURL: 'https://llm.api.cloud.yandex.net/v1',
    models: [
      'yandexgpt/yandexgpt/latest',
      'yandexgpt/yandexgpt-lite/latest',
      'yandexgpt/yandexgpt-32k/latest'
    ],
    chainModel: 'yandexgpt/yandexgpt/latest',
    keysUrl: 'https://yandex.cloud/ru/docs/yandexgpt/quickstart',
    hint: 'Нужен folder ID: укажи модель в формате gpt://folder_id/yandexgpt/latest.'
  }
}

/**
 * Логотипы провайдеров. Где Simple Icons CDN не отдаёт иконку, берём
 * набор LobeHub (версия зафиксирована), Гигачат — с Викисклада,
 * ProxyAPI — с официального сайта.
 */
const LOBE_ICONS_CDN = 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.107.0/icons/'

export const PROVIDER_LOGOS: Partial<Record<ProviderId, string>> = {
  groq: `${LOBE_ICONS_CDN}groq.svg`,
  cerebras: `${LOBE_ICONS_CDN}cerebras.svg`,
  'github-copilot': `${SIMPLE_ICONS_CDN}github`,
  openrouter: `${SIMPLE_ICONS_CDN}openrouter`,
  google: `${SIMPLE_ICONS_CDN}google`,
  openai: `${LOBE_ICONS_CDN}openai.svg`,
  opencode: `${SIMPLE_ICONS_CDN}opencode`,
  proxyapi: 'https://proxyapi.ru/images/logo.svg',
  gigachat: 'https://thumb.wikimedia.org/wikipedia/ru/thumb/1/1c/Gigachat_sber_logo.png/120px-Gigachat_sber_logo.png',
  yandexgpt: `${LOBE_ICONS_CDN}yandex.svg`
}

/** Бесплатная модель OpenCode: работает без ключа и без аккаунта. */
export function isFreeModel(provider: ProviderId, model: string): boolean {
  if (provider === 'openrouter') return model.toLowerCase().includes(':free')
  if (provider === 'proxyapi') return model === PROVIDER_INFO.proxyapi.chainModel
  if (provider !== 'opencode') return false
  const id = model.slice(model.indexOf('/') + 1)
  return id === 'big-pickle' || id.endsWith('-free')
}

/** Модель провайдера по умолчанию: для Milutti это всегда hy4-flash. */
export function defaultModelForProvider(id: ProviderId): string {
  const info = PROVIDER_INFO[id]
  return info.chainModel ?? info.models[0] ?? DEFAULT_SETTINGS.model
}

/**
 * Модели, которые выделяем светло-зелёным фоном:
 * hy4-flash в Milutti и все бесплатные модели OpenRouter (суфикс :free).
 */
export function isPreferredModel(provider: ProviderId, model: string): boolean {
  if (provider === 'proxyapi') return model === PROVIDER_INFO.proxyapi.chainModel
  if (provider === 'opencode') return isFreeModel(provider, model)
  if (provider === 'openrouter') return model.toLowerCase().includes(':free')
  return false
}

/** Сортировка списка моделей: приоритетные (зелёные) идут первыми. */
export function sortPreferredModels(provider: ProviderId, models: string[]): string[] {
  return [...new Set(models)].sort(
    (a, b) => Number(isPreferredModel(provider, b)) - Number(isPreferredModel(provider, a))
  )
}

export const FALLBACK_CHAIN: ProviderId[] = ['groq', 'cerebras', 'github-copilot', 'openrouter', 'google']

/** Дефолт суперадмина: платный слой через Milutti. */
export const PAID_FALLBACK_MODEL = 'proxyapi/tencent/hy4-flash'

/** Цепочка суперадмина: только hy4-flash, бесплатные модели не навязываются. */
export function adminFallbackChain(): string[] {
  return [PAID_FALLBACK_MODEL]
}

export function buildFallbackChain(available: Partial<Record<ProviderId, string>>): string[] {
  const chain: string[] = []
  for (const id of FALLBACK_CHAIN) {
    const model = PROVIDER_INFO[id].chainModel
    if (available[id] && model) chain.push(model)
  }
  return chain
}

export interface ComplexityResult {
  complex: boolean
  score: number
}

const HARD_SIGNALS: Array<{ re: RegExp; weight: number }> = [
  { re: /рефактор[ияу]|refactor/i, weight: 3 },
  { re: /архитектур|архитектор/i, weight: 3 },
  { re: /оптимиз(?:ир|аци)/i, weight: 2 },
  { re: /перепиш(?:и|ем|ите)|rewrite/i, weight: 2 },
  { re: /многопот|параллельн|конкурент|race condition|deadlock/i, weight: 3 },
  { re: /алгоритм|сложность алгоритма|big.?o/i, weight: 2 },
  { re: /отлад|debug|почему (?:не|ошибка)|разберис(?:я|ь) почему/i, weight: 2 },
  { re: /миграц|migration/i, weight: 2 },
  { re: /прототип|архитектурн[аоы]|дизайн паттерн|design pattern/i, weight: 2 },
  { re: /производительность|performance|узкое место|bottleneck/i, weight: 2 },
  { re: /безопасн|уязвим|security|vulnerab|sql.?инъекц|xss|csrf/i, weight: 2 },
  { re: /интеграция|интегрируй|api интеграц/i, weight: 1 },
  { re: /тест(?:ов|ы)\b.*покрыт|test coverage/i, weight: 1 },
  { re: /docker|kubernetes|ci[\/ ]?cd|devops/i, weight: 2 }
]

function complexityScore(text: string): number {
  let score = 0
  let matchedKinds = 0
  for (const { re, weight } of HARD_SIGNALS) {
    if (re.test(text)) {
      score += weight
      matchedKinds += 1
    }
  }
  if (matchedKinds >= 3) score += 2
  const codeFences = (text.match(/```/g) ?? []).length
  if (codeFences >= 2) score += 2
  if (/^(?:напиши|сделай|создай|найди|fix|add|write)\b/i.test(text.trim()) && text.length < 120) score -= 2
  return score
}

export function assessComplexity(text: string, attachmentCount: number): ComplexityResult {
  const len = text.length
  let score = complexityScore(text)
  if (len > 800) score += 2
  else if (len > 300) score += 1
  if (attachmentCount > 0) score += 1
  return { complex: score >= 5, score }
}

/** Версия формата персистентных файлов (settings.json / projects.json). */
export const PERSISTENCE_SCHEMA_VERSION = 2

/**
 * Читает данные из версионированной обёртки. Возвращает undefined для
 * legacy-формата без schemaVersion — вызывающий решает, как его читать.
 */
export function readVersioned<T>(raw: unknown, key: string): T | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  if (typeof obj.schemaVersion !== 'number' || !(key in obj)) return undefined
  return obj[key] as T
}

/** Добавляет https:// к адресу без схемы. Чистая функция для тестов. */
export function normalizeBrowserUrl(raw: string): string {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value) || /^file:\/\//i.test(value)) return value
  return `https://${value}`
}

export interface AppSettings {
  provider: ProviderId
  apiKey: string
  model: string
  proxyUrl: string
  billing: BillingMode
  automation: AutomationMode
  launchOnStartup: boolean
  accentColor: string
  /** Шрифт интерфейса (CSS font-family). */
  fontFamily: string
  /** Базовый размер шрифта интерфейса в пикселях. */
  fontSize: number
  apiKeys: Partial<Record<ProviderId, string>>
  /** Ключи соцсетей для будущего контент-завода. */
  socialKeys: Partial<Record<SocialNetworkId, string>>
  /** PRO-режим: работа напрямую с провайдерами по своим ключам, без биллинга Milutti. */
  vipMode: boolean
}

/** Гарнитуры, доступные в настройках интерфейса (значения — CSS font-family). */
export const FONT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'system-ui, sans-serif', label: 'Системный' },
  { value: 'Inter, system-ui, sans-serif', label: 'Inter' },
  { value: 'Arial, sans-serif', label: 'Arial' },
  { value: 'Helvetica, Arial, sans-serif', label: 'Helvetica' },
  { value: 'Verdana, sans-serif', label: 'Verdana' },
  { value: 'Tahoma, sans-serif', label: 'Tahoma' },
  { value: 'Segoe UI, system-ui, sans-serif', label: 'Segoe UI' },
  { value: '"Times New Roman", serif', label: 'Times New Roman' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: 'Garamond, Georgia, serif', label: 'Garamond' },
  { value: '"Courier New", monospace', label: 'Courier New' },
  { value: 'Consolas, "Courier New", monospace', label: 'Consolas' },
  { value: '"Trebuchet MS", sans-serif', label: 'Trebuchet MS' },
  { value: 'Impact, sans-serif', label: 'Impact' }
]

export const DEFAULT_SETTINGS: AppSettings = {
  provider: 'proxyapi',
  apiKey: '',
  model: 'proxyapi/tencent/hy4-flash',
  proxyUrl: '',
  billing: 'paid',
  automation: 'auto',
  launchOnStartup: false,
  accentColor: '#6c3d98',
  fontFamily: 'system-ui, sans-serif',
  fontSize: 14,
  apiKeys: {},
  socialKeys: {},
  vipMode: false
}

export interface SettingsSaveResult {
  ok: boolean
  settings: AppSettings
  engineRestarted: boolean
  error?: string
}

/** Результат загрузки всех моделей провайдера (только PRO-режим). */
export interface ModelsFetchResult {
  ok: boolean
  models: string[]
  error?: string
}

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface UpdateStatus {
  state: UpdateState
  version?: string
  releaseNotes?: string
  progress?: number
  error?: string
}

/** Прямоугольник области контента в CSS-пикселях окна. */
export interface BrowserBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface BrowserState {
  url: string
  title: string
  loading: boolean
  canBack: boolean
  canForward: boolean
}

export type BrowserEvent = { type: 'state'; state: BrowserState }

export interface IpcApi {
  ping(req: PingRequest): Promise<PingResponse>
  engineStart(): Promise<EngineStatus>
  engineStop(): Promise<EngineStatus>
  engineStatus(): Promise<EngineStatus>
  sessionCreate(title: string, directory?: string): Promise<SessionInfo>
  sessionList(directory?: string): Promise<SessionInfo[]>
  sessionMessages(sessionId: string, directory?: string): Promise<SessionMessage[]>
  sessionRename(sessionId: string, title: string, directory?: string): Promise<void>
  sessionDelete(sessionId: string): Promise<void>
  sessionSend(sessionId: string, content: string, files?: SessionAttachment[]): Promise<void>
  sessionInterrupt(sessionId: string): Promise<void>
  sessionModelGet(sessionId: string): Promise<string | null>
  sessionModelSet(sessionId: string, model: string): Promise<void>
  sessionModelsMigrate(targetModel: string): Promise<{ migrated: number }>
  sessionFallbackSet(chain: string[]): Promise<void>
  modelList(): Promise<ModelInfo[]>
  modelsFetch(provider: ProviderId, apiKey: string): Promise<ModelsFetchResult>
  clipboardWrite(text: string): Promise<void>
  balanceGet(): Promise<BalanceResult>
  billingHistory(): Promise<BillingHistoryResult>
  onSessionEvent(listener: (event: SessionEvent) => void): () => void
  projectList(): Promise<ProjectInfo[]>
  projectAdd(): Promise<ProjectInfo | null>
  projectRemove(id: string): Promise<void>
  projectRename(id: string, name: string): Promise<ProjectInfo | null>
  setTheme(mode: 'light' | 'dark'): Promise<void>
  onThemeEvent(listener: (mode: 'light' | 'dark') => void): () => void
  settingsGet(): Promise<AppSettings>
  settingsSave(settings: AppSettings): Promise<SettingsSaveResult>
  updateCheck(): Promise<UpdateStatus>
  updateDownload(): Promise<UpdateStatus>
  updateInstall(): Promise<void>
  onUpdateEvent(listener: (status: UpdateStatus) => void): () => void
  speechTranscribe(audio: { data: ArrayBuffer; mime: string }): Promise<{ text: string }>
  browserShow(bounds: BrowserBounds): Promise<void>
  browserHide(): Promise<void>
  browserNavigate(url: string): Promise<void>
  browserBack(): Promise<void>
  browserForward(): Promise<void>
  browserReload(): Promise<void>
  browserBounds(bounds: BrowserBounds): Promise<void>
  onBrowserEvent(listener: (event: BrowserEvent) => void): () => void
  adminStatus(): Promise<boolean>
  soundPlay(): Promise<void>
  accountStatus(): Promise<AccountStatus>
  accountLoginStart(): Promise<AccountStatus>
  accountLoginCancel(): Promise<void>
  accountLogout(): Promise<void>
  accountOpenUrl(url: string): Promise<void>
  onAccountEvent(listener: (event: AccountEvent) => void): () => void
  planGet(): Promise<PlanSnapshot>
  questionReply(id: string, answers: string[][]): Promise<void>
  questionReject(id: string): Promise<void>
  onQuestionEvent(listener: (event: QuestionEvent) => void): () => void
  mediaImageGenerate(req: MediaImageRequest): Promise<MediaImageResult>
  mediaVideoCreate(req: MediaVideoRequest): Promise<MediaVideoTask>
  mediaVideoStatus(id: string): Promise<MediaVideoTask>
  mediaSave(req: MediaSaveRequest): Promise<MediaSaveResult>
  mediaLoad(req: MediaLoadRequest): Promise<string>
  mediaFetch(req: MediaFetchRequest): Promise<MediaFetchResult>
  fileLoad(req: FileLoadRequest): Promise<MediaFetchResult>
  fontList(): Promise<string[]>
  bannerCompose(req: BannerConfig): Promise<BannerResult>
  bannerPlaceProduct(req: BannerPlaceProductRequest): Promise<BannerResult>
  bannerInpaint(req: BannerInpaintRequest): Promise<BannerResult>
  bannerCutProduct(req: BannerCutProductRequest): Promise<BannerResult>
}

export const IPC_API_KEY = '__miluttiIpcApi__'
