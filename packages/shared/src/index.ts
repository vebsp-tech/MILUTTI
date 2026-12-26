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
 * набор LobeHub (версия зафиксирована), Гигачат — с Викисклада.
 * Логотип Milutti зашит в код как data URL и не зависит от локальных файлов.
 */
const LOBE_ICONS_CDN = 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.107.0/icons/'

/**
 * Наш логотип, встроенный в код. Передаётся прямо в <img>, поэтому не требует
 * ни сети, ни локального файла — работает сразу после установки приложения.
 */
export const MILUTTI_LOGO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGkAAABACAYAAAAZIVnEAAAACXBIWXMAAAsTAAALEwEAmpwYAAAgAElEQVR4nO19B1RUWbY25s493WYlKShITiKiCEjOKEFB' +
  'xZxzFlMpIEGC5AxCkQuoTA5FziIiKkbMoc0BBerW/f51C7DtCe/NzJuZ93r+2WvtdU5V3XNP+M4O55x9b0lI/BsQA4xRg2nX2FUPsxOXXkkKV9u/8lvxjwLa' +
  '6P/t9v1/TzSBQAxC+utmjRUPcupd3uRh+bs8GDRHX5kVE6wrHiCaGKgR/98P1v8GxbW1jaFS1utOxx0vi986vsyDbQ+dcLyXQjg/z4Z2TWK/bFrsTvHFDMYo' +
  'CeA/QP2rCMCIYRVX8OHm0WOvqvose9JJm9uphFUPHfZ36XDoSRU5Psgk5lSlQCY97Ox/gPpXEiRGABhJZQvfd58J7euAxe10wvZGmsj2VjqsbqfD5lYarG6m' +
  'w+Z2BmnZnSaULUqBTGZUrLg8jUaV/Y9E/TOJAYglKPfdlaA03IDVrUzC/HoqaXUzAxY3MmB5IwMWVP5mBsxvpMP2TgYWtCYLp7ESoZwdHzII9CDI/6F/IkDp' +
  'rzt8eHiA1Xe4A0ZXUkmr7jRYdKfBrDt9iKn84GfTaxmwupEBldI4oRQrGer58Xu+cCb+Q/9QgBiDNij5ddtiRl93v8+zehheppOm1ygg0mB6NROmV7NgejX7' +
  'jzgHZt25WNSeRkoxIkmpvHiRTm60FXUvl6F7/of+AUQbUk/JT9tU6R8uv0p5dwlLr+aKDC9nwKQrE4svZ2JxV9af58tZMOrMhMnVbKiVJYqmMWIhlx973aUw' +
  'aaL45v/x+P5BBLHrPOL8u66yPPIODtwtJxZdTMPiS5kwupQF40vZMLqULU7/lKnfs2DcmQWjjizIMCKFUtxkzMmLSRDf+z/S9KfEYLiMGmYaTWIk5a39NXYo' +
  '+uXFTXThTcS+6BA6dHGw6EI2jNpzYNjOgNFFBowu5PyXbNiWDZOOHKiVJpHTM8JJ2bwYUocRZTg4CcQe3381S0bQaBhJSTSlIqklgMS/K+EvAEIDbSRNYDia' +
  'Au43AzCUpwkEX0W9utie3NuN4z3VIuPmLCy4kIOFrdlY1JqDhW1Umo1FLX/MOTBoyYZBc5aYKaDmN2RCJjuakGInQi4/vmyopt+2i4aRhjTBaBcG/vwCmPru' +
  '3xWoLtDG3v/FbNG9R8bmPQ9sjK7f95j+52blZ2kbWrDGPW/bGtt7DVHP2onlXTzoNGZAnwKnKQcLG7Oh35SNhS05WNj8WzYQp1lf8CBws7mJmJoeScoyk6DB' +
  'TBE7EYYC2mhDGkb/ucGPa3v0zdra6zPXd73Qdb/23njDpReS4h/+nYACJMTqpOeJutHDX6TIBy+k0fPLDLT0KL/MvGZyOeeqDZveYX0g65KDQUnHfvHG6DB4' +
  'aTcKf4h60XY99lUH/B40iIybc6HXlAvTC1zoNzKwoDEXC+sZWNCUJ84vaMiFfgPjMy9oZGBhYy7063OgW52BRc15UC9Lw9S0SEKanYIZjMSCLxa5YlqS3yRp' +
  'mNLutoDeHT4/7U6dXn7PbZvGFx8s29+KLG8Dlp3PC/8dQRJ3pueZPP/Rm4m4/GDyQMeDqaLyHjVk3DJGdo8ZMu5aIv6qDRnZYd8T2eESGt22RY8qE/GsxSn8' +
  '9UWEP24R7b4ugE5VNqxbebC7WATd2mzMr2dAvzYH+rUM6NX9lufX5UKvLg/z6pmYV8eEcnEq9OpZ0KnKh0x2AimZFQ/p7MRP+ow0hU3+ZT8uiOzcMT+6u1Qn' +
  '+uoH3dR70M15DJ3sp9DJeQCDiqcwqnsmMm56QVh29WJF1yt7qn1ilfjvIkX3npvq3HoyTXTl4VRcfCBFNtyTA71rIRnfaSyK7TQlYi5ZCSMv2pLRV50QeXMF' +
  '/NqXk6fqVxUFP2xsCXpxCeceNZGuFwqgVJ6B1ZcrYdPCh5YgC/NqcqBblY151TnQq8nDvJo86H7B82rYYtav40K5MA3qpdmYX8eDPPM8pqfHQpKRgJnn81pU' +
  'zrQ/0Iq5i7lx90jt6JvQjL5GaCZcE+okXRdpJ10T6bPvkYZ1v8Cw9hlhflkIh4uviv5tpAmQEM+0+89Vzj18L4lL96SE7felUH5bFXGXzRFzyRKRnTYIu2SP' +
  'cxeWIPiCq8inzU14tNGZPH3lBAKftpPe95rhda8FhnVs6FTlYeeNOhjUsKAtyMXcz5yPuQIm5lb9lnWr2NAVsKFXzYEyPwMKnFTMr+ViDi8NkumJkMxOJmUy' +
  '86B85jLUfS4QGoGXCK3QLlIjvAsaUV3QirsGrfgrmJt2A4sET2FU/ZQ0a3gJy+ZXA64Nd7W+XMf9rtXc/ft7f77xaNb9q49lcKFnhqj53kxwuucjutMakZds' +
  'ca7DAYEXlyCgzRk+rctwrMkNe2qWwvNSJOF1v1N05l4LDl5vgHpFHswbeNh9vQZa5XnQLs+HlpiZQ2neUPoraw/9pl3BgkphFmQZCYP5gixMS4uHZPp5SKUl' +
  'iBTOVItUT1yA6pkL0Ai8BPWQTmiEXoZmxFVoRF+BRtwVLCp8BKOqJzCueUpYdgzAuvEX39+9ygNcxI2/92SR3a1f5HDhrqyopUcONXcpVbdYLD0hl+xwtn0p' +
  '/NqccabNDSeaVuJArQd2VK8ij15l4njPZfjcbcOWyzVQLMzHqnYBtl4RQLkoFxqlLGiUsqFRwoFGCRvqJcxBLs7/zOJrSljQLGVDtSgP09PjoFbEFF8/NT0J' +
  '0+jJmJ6RgNkBJeScQy2kyslWaPhchObZTmgGX4bmuS6ohndBPbwDBnl3YVz5BIsrnojMGt/BouHV1fM9PV/9rtXesKq7+Uwz7OabGWi6Ky+s75FH2e05iOy0' +
  'RGD7Uvi3O+JMmyu8W5fjRKsH9tWvwrbKleTBhj2k9+16eN66gNN3LsCtVYDZPBZ2XWnAqrZSzCnIg2YpVwyQejEHGsVsqBcNM+sza1IAUr8XDaZSGUlQYOdA' +
  'vZSP6Vl0TKMnYUp6IvRTiqB2sI1UPNwMtZMXoHWmE5p+ndA42wnVkC5oBF+EHv0GFhU/hlHxI9K4/ClMal+Sbq1vdH+3Km9Y1VGudMd9lQsdz2ag6paCqPrW' +
  'bPBuaCLooj382tzg3eqCk63uONm2Coeb12G7wAMby1fj7OXoAa/bF0hKzZ281QKb2hLM4bNxuLsJDvWlUODlQbWQBeVCFtSKWFArZEG1iP2nPPS9SgETahRI' +
  'mechw0iHahEfklnpmJqajAn0ZJjls3qNjrd9nLGrDkqerVA71QF1rw5o+F6GWsBVaPhdgnbsNejzH8Cg4D4WFT8kTJo+wqH+2Taqn4ZDx/i/S5BuPdkyqbVH' +
  '8Zem+0qouKlCVt5SRs41Y/hfWAbvVjfQWt1xrMUDni1rsLd+A7lBsAVrSje+9urI3n+4u+3jwe5WeHa3kkblPGgWcnCkuwlGglIosNhQ5XOgwudBScxcKPH+' +
  'Ms/hUY4DD9JZmZiWkQ7lgiJIZeZgckqqaFpOLuSz08vn7a2JmbWvDXP21ROqx9qhfrITml5XoO7dBQ2fLmiHXMMC9l0Y8O5hUcEDwqS+F7YVj87/bu3SsOvd' +
  'eltJt/GuAgR3lFFyU4ssuakB+hVTnG51x4lWdxxvXo0jTetwoHkdttZsEq2t2Y0VhRs6jl2pX7Svqwn7u5px+GorqVfMh15ZITyvNWFhaREUmRwocXlQ5PKg' +
  'wPnveTabCwUuD5JZOZhMT4cilw8pKn8+VTQtKw8yGWn1C3eVrp21ox6ztlWJlA62QM2zAxonOqFyqgMqXp3Q9O+CfvZ9LMy7h4WsB4RJ5XuYlj5q+d3apGGn' +
  'ofHOvGUtT5VRfEuVYHXrgNutjcROCxxvpqRnNQ41rcO+xo3Y3bQZqyu3ECtrD8GNvyOD1nVdd9/VNuzsqCf3djaRWjwuDMvKcKSrFfMKizA7lwMFJgezmVzM' +
  'yudAnsmFfP4XzPyVZzF54u9ms/iYnpGDSefTxJ8lM3MxKYkumpyWDZn0tJtO3mVGcusr+uW3CKCwu4FUOtgGFc8LmHP8AlROdkDV+xL06XexIOsBBZbIqOgF' +
  'FvMe3A1g133/uwRKIDAU6+ime8aeLc+Vwb2hIUzqMkJe9zxEdNjhYNMG7GveiD2NW7GjYRO2NWyHW/EuoWvdcdhzdxzxufqL1p7uTmy92ETuuNQCVXYhzMor' +
  'sf9yM3R4RZDP4UIhj4tZuTzI5XExM5f3G57BGGS5PP4g5/Ihn1+I6en5mJiUhRmMAkxPZ2FSYiY5OTUHUqmZj9ck82bJeRTek1srgOLWWpHS3jYo7m+D0iEK' +
  'rHaoHb+IuUm3MT+tB3rJt8lFnMcw5d7/sFnQI0v1ldopl/g9EWNIkspuzD9T/UwbzG59YVSnBbKuLUBwuyN2NW7Gzuat2NawE5vqtmJD7U44Fu4l7AXHsJi5' +
  'ycXn+jONHVc6sKGtntzS3gRlViksyiuxu7MRmqwCyGfzMSuXDzkGHzNz+ZDNoZj3JzyDwRczlZ+ZW4BpafkYn5gF2WweptKZmJSYRU5MzYVUcvZT3+ay8XLu' +
  'BbVyqyqhuKGaUN7ZCoVdLVDY0wSl/c1QOdgKnZjb0E26De3oblI/9x70mXexkH1XSdzp3ytI7G7NwJLHesi6ZiwMueiAtKtG8G1zxrb6bdjauB0b63dhXe1O' +
  'eNTsgxV3n8iqlIalrL3Wnt0P1LZ0tGJtUy25qa2BVGWWwKy0Atvb66GWX4QZGQWQy+JDLrsAM7ILIZNV8AXzP+dlswshm10EmUzqugJMS83H+IQsyGTyMTWF' +
  'iYkJWaKJdCYkExh3AMYolRWFhXIryjHbo4xQ3tIMxa1NUNzRDJU9bVDZfwE64TegG30DmsHXoJ/ZA928u9Bm3Fb9XYOUf0M7qPDRfCRfMRKebluOlC4LeLV6' +
  'YHPdbmys24G19buxvvYQ3KuOwIR9SLSYT4N99l7jI533Zq5prINHUx3WNjWQmswSmJZUYFNLI1TzyiBF50M2vQAyGRQXDjL1+Y9YNrMYMzJLMCOzCLIZBZia' +
  'xMT42BxIp/ExJYmFCXEMYhKdg0nxOe1Ue2c55ebOXF6GmcuLhYobGqGwqQmKW1ugsv0ClHa1QTf0GnRDu6F+pgsL0+5BL+MmdLKvqvyuQWLeMDnDfbQY0Z3m' +
  'wsPNqxF32QonW1dhXc0+rKvdh1U1B7Cq+gicKo+SC/M9yYUsGhYn7jTuAb5aVdfw1r2hBavqG0md/BIYF1ZiXXMLlHNLMT2FC2k6H5KpXDFL0XmQTiuAdFrh' +
  'INOpfAGk6YWQSSuGTHqR+PPkxHwxSNPOszExPhfjY7KICXQeJsTmVlDtlbFLS5d1KsEMpwKhokctZq+tx6wNDVDY3AKFrc3QPXsN2n5XoHqiE/OT7kCffhPz' +
  'szt+nyBRJ61UyrrmdID5wArhHXbC3Q0bEXzJQbwuWlV1BKtqjsKtyhPLqjxhV36C1Mk5Ts7P88biZE8zquxyQf11t4YLWFnTIJrHrsBCbiU8GhqhzCjFtCQe' +
  'pM7zMO08V8zTz/MhmVL4Jzz9fBEkU0ogmUKlBZiUwMT4mFxMS+ZgUkI+xkdnEz+n8iATy4ig6pSyTsuStCuCjD1PqOheBYWVNZi1uh4K65sxZ2MzdH27xesn' +
  '5UNtpF7cHSxIuNlnR++SF/f59ypJaZds7FNvWiL8ooNoa/1WHG9zw+GWNVhe5QnX6uNwqjyFJRUnYV12GhpZJ0TaeWdgmuu/lCrrVlWX6dbcCfeqBuECbhXm' +
  'savhVtsMzVwBJiUUQjK5ENOSizE9uQTTkorJaUnFws+cWExMSyoipyWVgeKpSSWYmlSICbEs/BSVh8kJfPwczcLPUXnEBDofU2IYHlSdMtZ0zjTrIkjZ8oUK' +
  'rtVQXF6LWSvqobCqEUrrmqB7phtKB9qgtK9NpBfzEPpRt+/tDEv74XfpglNxC1RKv2WjEtVlLQzucMKa2t3k3oYNONiyHk5Vh7G0+hgcK71hV+4N81JfqGae' +
  'ItTyArAoM2gdVdattHy3U30nllTUE0b8aujk1cBV0IK5edUYH1eIqYnFmBJfiqlxpaIp5ysxNaMB0zIbMC2rAVPSazE5oZScHF8imhRfislxxZiSUIyfozn4' +
  'Q0Q+JsZy8VMkk/wxKh8/x+b36yTmi1XWDIuMiqkmXEhacolZTgLMcq7CTNdqyC2vheK6RujSroGyVSr7Ooh5UY+gH3azebDHvxOAqK0ggDYSVEBJnLb4iYfi' +
  'ruCfwy+5PAnpXIa11fvJdTV7sad5PZwER2ElOAnbSh9YlfvCpCwQKumnhcq5IVBNCThMlV1VVjXfprgetsX1MOHWkbo51VhS1gw9Zg1+iirExGiKS0VTEusw' +
  'Na7wvlQCL3xSQun+KYnFB2QSSnImJ1X1TkyuxqTYItHEmGJMiCnEH8K5+EM4B+Oj+PgpgiP6PqYQE6M4VwCMotFoI6UNMzumGuVD0pQrmmUvgLyDADOWVkFu' +
  'aTXmrG2G+sFOzHavhereTkI37DEWhXSKt4UsLQvH0QwFoxkuDPF9/k+B9hkUxqB6++2Pg/t35y6tKgq96oatdXuIJVUnsLlhG5wrTsC08gzMy32xuNQXi0pC' +
  'oJzhK5yVFQqt1JBkqlxYYdg464LqSxYlLTDh1IoWMGphWdCIRaw6TIwqw4SoUtHExDrIRpdHBdI7Bh8aowZnSO2oRZdpTouvvDYpsQYTIgtFP0cW4MdQLv4Q' +
  'xsNPEXz8GMoR/hhXBulojjhGfN76zMnSCzJfTF2QC2nTAnKmVTXkrGsgZ1cHeTsBFNc1Q2VLG+Rdq6F0oFOoE3QXRmcvbqfKUtFFf9T5EQwXjKL4fyUEjKoU' +
  'AsPRfxyihbqD33/grVR/m+Vo+5rutPcJ3W0H9X3gxfV7g6+vxebavYR5mReWC45iaeUJmJYHwrjEH/pFAZhfGgGFzCBCMiUQs88HNgzf05JfG2BSdhGL2fXC' +
  'hYwaGLNqYMhqwJSoUuLnhAZMjatMHWrUCAlqoARDPDRomgkC+clRVY/Gx1bgD+E80XchbPwQxsOPYVzy+3Mc/BTGhWokexF17Tz7zHlTddMxZV4WJI0KSWkz' +
  'AWTMqyBrVQNZ63Iorm6C3LI6yDtVk+oHOqBJ6yTMgy+rU2W9bPkHI2zLtyS5NpimbqqVbtsUN+Y3YyMG7F8Q1iwGRxwbNwwORjwX7FB8xXfd1s90YRFZrneI' +
  'THuIMm1FYDmByHG+Tl3lf3Gb8snW9cId9dtgUn6GtCjzh02lFwyLg7Gw6Bx0uOcwryQGCtkh5OSEs5CMD37hkJUlRZV1YAk09Jl1wgX59dDPrSP1c2uxML+B' +
  'lI6rwISw4g+Lkktn/cVIVBpjLJXIxVUfGJ9Yh+/PFRDfhvDx3bkCfB/CI76LKMeEUF69wHAweH+mQdrmqfMYmKSdRkgtLIasURlkjcoha1oJGasyyLvUQspK' +
  'gNnODSLNQ1cx98iFTqpcyNKymRHWbX3J9heRaN+CeIf6XvqyC+3pqy9FMzZccmbsbfj58xjSMJKSrn/aXhyoiFMJCYk3tUd++lDgsrGX6yjo49n2o3gJUORM' +
  'knlLIUxdgk9JtsSHJBu8jrd5/DRh+WSqzIGmLbW723fBssKHMCgJhmFZEPSKw6FbFIU5eeegyYvBnNwojI8NEU1KisKchEjr4boNWS3s+dxL0M2qJ+blNGB+' +
  'biMhR2/B+KCCwWCQv+T6DoVp6USXqPwYXCz8KrgYXwcVkt8GF+HbQC7xfWQV5MML1w9fLjUvmT5ZJxuTNemElF4JJOdzIbOgGDKGpZAxr8AMqxrIWFRBYXkz' +
  'oX7wFvT3N/iJqzHl2Qeb1CLMvGYgyrJWFGfXhHSXLjBX3ibZHj1genQ/Zq2/GcPfdU17eIJTUkUB9g8BhwYJsc2h8ugI/HagdPmeAb7dA1Q4AmUOpJBjjf58' +
  'e2Ig10nYn+Ug6kuxJz8m2ZHvEqxFnxLt8IK+XLzm2dd8ZN/uzkOwKTslnFcchLnFYdAqjoFmUSxmMaMgkxmKOZwU/BQTSvyYFIMp0aHhw22wyGsxnZvdCq20' +
  'BlI7vRFzM5qESlmd+CGwfFDV/aXODtkCpcjmKeODKl9/FViCr88WkN8E8kVfnSvFT6ElV/bTS8S2bMUK2g+TNRPuTdKkY6p2logCaYpOPqTmFUBmfimkF5VD' +
  'yrgS0qYVpKJ7C1S3XBgw3VOqQ5X1WVx8ONSkGcGmNcIwyxpEWdeSCQ7NBN3lojDL7TLB8riNko1PULCxR1i0+UZh5f4788TNG7Jb/3P1NoR8b7mLM1Fidw01' +
  'DhAV25IDHGuin21DDOTbk8JcB4hyl6A/Ywl6k2zRm2CDd9FWBJLs8DZ66UGqvJ/AT3Zd/eEXDtU06PIDSfXCCKgXxECVF4c53CSMPx8MOVYqJifHir6LjcRP' +
  '0RE317ETB48AJCQkdDPasjWyO6GaXEeopjQRKtmXIRVayvprJEk7vFjx+4Cyga8CSvC1fwH5jV8h8V1YDWSCitYMX6poFGUzVTsFkzWiRdJz8yGtw8F07RzM' +
  '1CuBrF7JIFD6pZBdXEEoru6E6oYm7nDZk0Z83lnjOvgtriSCzQSIsqpFomML6K4Xkbm8E9lul8n8VVeF3HU3ScG2Z6jc/kBYuv1OWvGxm2KVLjAUjP67nAvK' +
  'a6PSJ/W0SX3ljumosQXKbUgh35oY4NqIBjg2EDJtIcp3BJHriAGGI/oyl+BDog16Y63wNsqKIONt0BthOxghSs3WmhNBzs0BmMcPJpT5sVAuiIMCJxFK/DRM' +
  'SAnH+PPRmJaeitGhoaKvYqIhnxRvO1zWKr1BVSO17b1ScjPmJDeKlOgtkI2ofK7oUzT1S0B+Q3GDDz7LBpdv/ia4DmN9S4ixvkXEuKBaTAiqEIgn4JAxl9WN' +
  'TJuqdR7TNOKJmfPYmK6ZCtm5TMjplUBatwjSesWQnleIGeaVIjn3FqisqRCr4/0r8ycd0ec99jIog/eiUpGfcSnCzasQb9eI5KVtSHO5iMxll8Bw7wLT4xo4' +
  '664TxVtuE417XkKw4+GzqgP33cXjzcAoSrL+BoAG1duzuk1yH6uW3EGDPYgiS0LItxIRfBsIubYYYNtCyHQAkecIIcMR/dlLMJDljA9JdpQU4V2ELdkbYYe3' +
  'wZZvHoRtEMdO76wIk7OvCny5oDQcczjnyVm8ZMzkpGAmOx1SDDrGRZzDBDodo8LDCYnoWPwUHsb5crDnJrUdUUy7ilnx9cLZiXWEdGIbJvhX+A+CNOTRUYNO' +
  'HWVvGixDC2v64Tvfistj/AUY61NGjD5Tga/9q3uVA8vmDvdXwzR0lpRGxLupalGQ0qSTUlqpmK6RCDndQsjpFkFGtxAyukWQ0isi5KxbobC0fjDMWEJC4vAC' +
  'rt1JvTKc1C8QnTYoho9hCUIsqxBr34zEpW1IcbqIDNdO5Lh1In/VVbDXdIO34SZZtPk2Ub39Cdl64A1qDjwIop4DHtRcfwVQXwSQjELP+WK02ENYZDYgKrSB' +
  'kG+LAZ4tKCnqZ9phIM8BwjwKIAd8okDKdsHH80vwJtIK78Ns8TbYhhCF2eKXQIfPxtm6Muykfl0iZnNTCDk2HTLsdExjZWM6MxdfxcZgbEQ0vo1JJCWCwvBV' +
  'SJhIPjhMb9h7o2zj7JjGshmJ7ZCNrBbKRjbgu4A6TPApHXzEcngmDnXUJII5frpPNW+Mfx3GnC4WjfUuFY4LasK0syX7xNe5DHp/srqRwZIa8ZiqGklIaaZg' +
  'qmooZLVzIC8GiY+ZugWYoVtAyhmUQcGiqn+hE19sUyg6pMNJPaFTCs+5bOEJvQJ4GZQiyLwaUWIvrw1JS9uR6tKJzOWXkbfqKphrusFZe4OyTyjecldUufmR' +
  '8Jp3H65nP4rGUDDLfylRwyi+v82ZTDwsLcKzMnysXCYSFlqBKLDBAN8G/Vxb9LNt0cd0QF+uAwYYFEAO6Mt2Rl+GEz6lOuF1hBXehljhbYAFMRBshTdBNpXD' +
  'dQSwA76fW5pweVZJBqSZdNE0Vg5+ZuVhApOFnzIyMSIoFGPD4zAqOJIYGRaNn4LD2Z8lRUJCwiC8ZMbMiPr7khGNkDpXS/x4tl402qcBP3hVV0r5lG+RPlOy' +
  'QNa7wnyid4nPV95VD0b7N2GUV4VolFe5cOzZVkzwKad/eT89c195Sc3Q11PVwjFdPYqcphoJKY1oyM9lQl6HBfm5bMyYy4esDk+oYFQPFYuSwOG+7DY8L7tH' +
  'Ne/1QQ02jmizyGO6PHiLQapBqHUjouxaEbekHclOHUh3uYRs9y4wVl0De81N8NbfoUBC6ea7aPN+OPCM/x5X0u9whx87/YtADduh/qcFqqJXJX2ih4Xor9tJ' +
  'DvCtQRTYY4BnI5aiAdagFA2IQXJEX9agquvLcEY/3RmvI2zwKtASr/0tyJe+ZnjlZ4HHAS6DD2xRM5yfZDqzIF00mZUjGp+fR37PZOE7Bhs/5rAxLjoJEv7n' +
  'MDIwgpTwP0eODQrHjLAQO6qc0tC6RztUsFDyXMOHqSENmBTYQIw5VSUa5dOCMWfaMPp0DcZ4N2C0XxtGna7DyOOV5KjjlcKRZ9rww2lB9bZIxnfiRgytjWS1' +
  'zyZJakRhmmoQIakWAkmVMMhpZUBBhwEF7Vwo6DAhp8MjZuhVYM6i0rb9++nfSkgMOiq7tDNO7FMuwF6VPOKQJhNHdNg4bVCGs2a1CLFoQLhNE2Ic2pCwpB0p' +
  'zoNORM6KK2B53ABn7S0UbryN4s230BZ2R3Q77wnuMJ5d6zk/GGz5V6k90UNOM14I0N8VLerjW0JI2SIKILYNhPl2GMi1FzsMwpylGMhcCmGGMwbSXDCQ6or3' +
  '0Y54edYKr/2s8NzbjOgLsMZLH4dc6r5xcZvEtkKek3VifHExvs9jCr/L4+LbHD6+yebjm0w2RoVEQcI3CCP8gkUjAsPwTeC5zhVhYeKdZu0h+zTbt8xycmDr' +
  'pwlnW/GtV7VoxPEqQuJ4LSFxvAYjjlWTI47VCEccqxZJeFYKR55uw/cnBS2GtIwJ4ntoD+4GqOj7WktpBEFK9fVtGVEAABPCSURBVCwpqRpASqsEYaZaLBS0' +
  'szFHOw9ztHIxRytPNGsuB7P1Cl5rWmaqDY/PPtugCVsVMx7sVMzHTmUGuVc9H4d0ODi9qBIBJo0ItmhBqFULIu0uINaxfUjtXUKW+xUwV3WDs+Ym+OtuomzX' +
  'LbQn3CYeMN/iZuaT09S9BX+yxfQn0jQobsQj/i68LIOwh0P0la9FP8cSA1w7CFl26M+1xUCOPfpzHDGQRQHkhH6K6c7oP++KTwkueBVohRc+Fnh22ox8TjPH' +
  'q5MWxC+nnQzEmoZGG01JrSSLz/imuBzfZLOF32Tx8HUWB19lcjEuOQcjfUMg4ROIET6BxMigCEwICA7//Gj/UCemeFVZ/+Tb+u5bv3ZQoEgcrYLE0WpSwrOG' +
  'lPAUpwOjvDvx7dGq+mGAhl8NYG5O+3mGhn+3lCoFUoBISiUAM1WioKyZAWWtbChp5UJJi0EqajNFirpckcb8TGeqnKV84Tgq3ayU4L11Vg42zaIT2+dkYZdK' +
  'Dg7P5eHUwgr4GtXhrGkjQiyaEG7dgmi7ViQ4tiHZ6SLSl11GrvtVsFbdAHvVDdScuENeSr2PyymP+jpTHognwX+7yB1WeX23mbNFd1lvcZ+L/lZfso9phQHO' +
  'UvTnO6CPYY+BnCXoy3ZCXyYFkDP60pzxKcUZn5JdIUx2w7tzdvjFyxQUQC9OmBP9NCu8OmZVSYXjYuitJDQu95uJTH75V7xyfJXBFo5L5+DrNBa+TmNjXFQa' +
  'RviEQMIrCCNOB4jG+AZDyjfI/o+BUjlbN/8Hn8Z7o3wuYeTBauHIgwJyxKEqQuJwPTGKdgETjlakrwsYCrmiPD+XQc9VTut0srRqGCSV/Qgp1QDMUA6Gkloy' +
  '1LUYUNfKgopWlkhFM1+kpsvHXIP8DWJ1qzSobtcuDFNaPTP+7Rq581g7K4XcpJCB7UoUSIU4oV8OH8Ma+C9uQJBZPUItmxBhM+xEXBCvnXLcKKCugb22G83h' +
  'd4kbOS/QRX/I/6vV3JfSJOrhROKXYgi7M4hPRSvRn2cLIcsFA7nOGGC44FOWC/rSnTGQ7oxPdGd8THbBpyRXDCQthzDeVSxJz09Y4IWnJX45bEb0HrXEc097' +
  '8a4xg+Yi7vCKwsIffs7hlH/DrsRYOkf4DZ1Lfp3CwdfJHIwNTcEIWhBGnAoQSXiF4Btv/x6LkKO/rouGokatI/lTfj5VVzyGdhkSB+tFEkdaMO5Ik3CqZ/nR' +
  'wWsxcnDBO7RHp3vSTVrNH5JKfiIpFR/MUAmEklo81DXoUNdMg4ZGOqGmxRCp6rCgsyBncJfbUDCaJjE4gVfKxxasnJGKVTMTidVyKVgnn4adqkx4zivFMb0y' +
  'eC0U4IxhLQIW1yLEvAFhlk2Io2yTYytSXS8gy70TWc6XUXygG62Jd0Td6c9xMe2hq3hc/tpI2GFpen+NpSq6w+zFHRb6WwLI/lx7DOS5Qshdif5sJ/SmUSC5' +
  'oD/dCR9TnNCb7IqPia74FO8CYcJyvAu0x1NPU7w4bI4nB0zIXw4sxssDZm97Djtpfmmfghsavp6Sxc/6llmBsclcYlwCWzQukYuvE9gYE5SMESeDIHH8LDHS' +
  'Jww/nfLjifcQKZCoWSf2hqj1BW3k1JOVu8ftq/r49QFBu4qPQLxlI5Y4YISLxKAE6cz3VJmu5vNyqpIPps2hkbJKQVBWi4emejI0NJJJdc0UoaYWA5o62R90' +
  '52e4iO9hSBs9bMdWK4bt8ZBNg5t0PLFSNhGrZiRjrVwadquxcXhuETx1S3BKvxLeBlXwN64RSxPlRERYNYrVXbbHVaQ6tSPHoxO1IbeIS8mP0RZ/t/qLgP+/' +
  'YUE77AreYwbgcQH6r2US/SXb0Z9hiT7uWnzibsEnuj360lzEaq432Qkfk5bhU6IrPsa5YiDWDQORy/ELzQqPD5rh6QFTPN5jLHp70AzP9pq31h08+P2wfaIG' +
  'kVrMSZ/PP/FdCocYm1qIMfEc4dhYDvlVHAdjz6Vh1ImzGOF5VjjKOwITab4hv3n1DAXY0M6B5rF6GUOa4A+fAaI6PaTizMy2TJJRPdU1TcUP05VOimYrB0FN' +
  'LREaasnQVk0QaaolEzqaedDTSum2NEkTL3YNKYAkBgHy0IxctFw69qOrTDyWy8SRK2QSsEomGRtn52C3Gh8HtCiQSnFCvwKnDarga1SDsyb1CDZvQLhVAzI3' +
  'XEaSSxuS7FtR4NmNuohbZFvMfbTF3TMflKK/8Sjj85qpgz5JdDv3Pm7lo78jUdTPdMdAhj36yo6hl7kJ/ecd0Zfqho/JzmKA+hKW4WP8MvTHuGMgyg0fQlxx' +
  '74AJHu41xtPdJni610z4do8Znu60zhKDIyExwoXawB1qoEYq0/APicxrY+nlGBvPF42NZBHfRLHJccHZGEULxYgjXsSYU8GYcMxvSJUNgizOD6sK6vMQaC5D' +
  'KbWBKqd+vHq6si+kFE8Tiir+0FGJwjzVeEJbNZbQVU/FPPVUkYF2StwKy8GYBaosBRKVX7vQb+aymTEPnKWT4TIzWbRMNgHuMgnwmEHHJgUWdqoWYa96MQ6K' +
  'gSrBsfnlOL2wCn7Unp5hHZLWXECiRysiLOvB2HQZlYG3hB2xL9Ac0yNet/3dZ02fPb3unJW4kweii04MNJ/DpywnCDOWY0BwFh+zVqM/2Qmfhrw6Sop6Y13Q' +
  'F+2GvvBl6At3x2ufpbi32xCPdhji+X4bPN5pSbzZZoqHO6zixPVISIxkuPwKVDCj4etp8Xm076PZ78cmleDrSC45JpRDjA1mEKO9YkmJo37EmOP+mHzcx1Pc' +
  'UKqDw3t3lO0ZBs3wV09OTu10tbSSD2YqniLmKgeR85XChAuUI0QGqgmkvkYy5mmEt5sZRC8W30KCNpKK/DEcsmGbLEKmOstHX3KWTYLTjHjCSSYBTtLxWDGD' +
  'skfZ2KjAxjaVAuxSLcB+jUIcmVuMo/PKcGpBJbz0qxGzvBnnt7Yi2KQOScvbUHymW1QTfA8NoQ9ulQdfnP6lUPx9QA0NnLArNRB3ciHsSBMO1ASgN9UJn3K2' +
  'Qlgdgk/pK/EpwQmfEt3wKW45emOW42OUGz6Gu+ND2Ap8DPHAq+MOuL9lEe5vNsUbT1c83GZOvNmyGHc3W8b8CVBDA24RUyQrGck+930489XYuBKMDi8kxwSz' +
  'yTG+6cKRx0P7xxzzwYTDxyKG2zis/qgYg2EJUDU5MnOqyokOWcUzUJ3j/Wmu0lmRgVIEDJUSyEVKMVioFnrBdEG0O21ooTwoeb+W91gcPN1hZmTHUplYOMkl' +
  'Eq7y5+EgGQNn6QR4zM7EOoU8rJ/NxGZFDrYp87BbjYdD2pQ0leGYTjlClzQgY1cHAkwFCLdvBPNoJ1nkc5WsCLxDlgVetxFL0f/0sZlhhG8Uho0b6EgWoDsN' +
  'RGuKcKDCC+8pO5S/F/3V5/ApbR0+xjjhY+xyfIhahg8R7ngfvgJvw9zxPsQDn4I88OKwPe6vM8b97ZZ4c9IN9zYsFr5Yb4BbG83SG4L3fk3VIzA0HC0O5Bhy' +
  'CCSojdVIxpQp4Xn7fwzObfkmMLd/XHgRxoQWk6N8UkSjTkXih8Pe5fq07dOGGjxiuJz83CO20ionnsup+GGB0lnSVCWCNFQJwyKVoF+MNcKzjLSCLH61A7SR' +
  'LmLbRfssQe56war2M0Ov20lFwXFGnNB1VjrspWLhKJ0I99lZWKuUj7Vz2Fg7m431s1jYPIeNHapc7NUoxD71QgTaViN9Vzt8zWoQYF6NnAPtKDjdSQgCelAU' +
  'cOX4PwSgz0ANzez39fRJwguJF9GVAVFzvHCgzBvvE53wkbUfwuooCNO34GOEM3ojKZDc8D7MHe9CKZBW4l3gSvQGrsHzI864vsYAj7Za4M2pFejZYCx8ttIA' +
  'd1aaNd7f5iIOMoSLyyixVH0Ga5Ao50I3jKE07Wzu9h/98xjf+7KufevN/jDuTB5+PBH7SvpkyE7qzSarrc9Omad2LE5L2RuLFH0GLFX9Hpur+dcsVg0INtMJ' +
  'tNvrkvD5OJsCdFB6KA+QMYo2tOXjourvbD0j5LW1ZCQcZqYSrgq5sJOKhL1UDJbLM+ChxMdqRTZWK3CwVpGH9bPZYpC2KXOwQ5UHX/typO5sgvfiCpwxrUbG' +
  '3nbkH70oLPO5DZ5XR/I/JZhy2C1HW9wEUWtSIy6fh7AuSjhQFoAP9HX4mHsYAxUx+JR1GB8iVuHTuWX4dM4NH86txPvglXh7dhXe+K/G64C1eHnEBT2rjXB/' +
  'sxnenVyJh1vtiMfLDXHXddHz7tV264ellwILFFBipo4ifntmFBcXN8Y4pUJOKZinO8UrfelMn9g9K/LzJZcs8FI30PJa47TA22i3xTmF1avPD3p7XxAFCAUO' +
  'tZEpzksMToZ16xK/N5/lG2knGQKr6WGkw+xUkatiLqylImEnE4vlCrlwm8PBCkUOVlKswIGHIgdr5nCxZjYX29X58HOsQtzGRtCMSnDGsgypO1rJjP1twsJT' +
  't8E6cTFF3DcaRv5N50d/LQ2rhnc1SRP7G2Lq0ZGMvppo4UB5MPkpez8+ME6hvzgYH/NO4H30RrwRA+SBj4Gr8eGsB975rcZr3zX44LMGH2geuLfFCvfWm+LN' +
  'kdV4vncV8WiFmeiJkwGuOxoWX3e1EUfhQEJiBLUuotSgGLxhwP5mbwgjKDtDASN2DD7bnV+BN5ntvcxE5swdK+lwWMlGE0sUc0iH2XRYykbDfhYdzor5cFPk' +
  'YLkiG26KbKycw8EqCqjZbHgoMLFjXiHOuFQieIUAJ4zLEGBfhfNbW0T0HReJ3EPXke3ZFjZ4HPFXnhv9vfQ53kFw/qu+qohoNMVBKIgghSUhRH+eN9mX64OP' +
  'vLPoY/rgffJevDy3EW/PrsEHfw+891uNd2fW4K23B957r8GH0xvx6qA7Hm+2xZsDa/Dm8Eby0eYlxJPli3Hbdn7/ZZv559tdLJWGwfosXRQPvQPvs0ocdDjE' +
  'AzBoXyhJcREDMrxAHHYohlXa4HeC0ZYqx61NpM9Um0mFw1w2hrSYnUHYqvFJK4VsWMunwHFOLpxUC7FUOQ+uc1hwm8OGuyIH7gpcuCuwsF6dh4NmRfB2qYKP' +
  'azlOWJcg0KWOjF7XRJzf2IG0HZ0D9IOtewfr+ydJ0J8P7RqcyR8rIt36yyJeoToCREEgMcAOIPry/fAx1wf9DB/0ZZzEu+jdeBuwDu98PPDm9Eq89/LAh9Nr' +
  '8e7Eerw9sRFvj23EmwPr8ObwJrw9vBmv960jnm1eJnq50hY37RZ8ajfXzm82n2/Lttf/HPPwP6UVhjslzWaf3mYs7d1uIhsGc/k0WCqxCEtVvshSvRDWKnzY' +
  'KHFgr1IIR5UCLFXlY6kKB85zWHBRYMFVgQ0PdR52GRbjuH0FTjtX4tTSSngtrSJ9XGqEQSsaRfHruhCzrv5m3M464+EJ8S8NlKRsBYb+YuBTWfTMAX5QBlEQ' +
  'TKLkHPqY/qLeXF/iU7a/qC/DB/300xhI8ERv6G6899uMD17r8WEIoNfH1uGt5wa889yM14c24vX+TXizfxveHNhOvt6/Q/h6+yayd8MqPHZ3xA0nqzs3nJzo' +
  'd1at2/h0l+fkLyXsv20vMMJibup8A4Xo4yYK0QWGCtFvjOZkYbFyHozUWCJT9QLCTK0AlqoFsFThw1qlALbKBbBR5sNemQdHZQ4clblwUuZihSYXGxcW4aBl' +
  'BY7ZlOOYXQlO2JeLTi6pEHotrRYFLW9D4LLagXOrBaGMw20/DgP0vxZ6TEnU8OwQckNNPuT5CPpZ/kLwzoHI8cfHVG9Rb/JpYW/ySVFvwknyY/QxvA8+gHd+' +
  'u/D+1Da8Ob4Rr49swuvDW/Dq4Ca83LcVL/duJ5/v2ip6sWsr8Wrn1oHXO3YTH3cfILHnMF5t2vn60YbdQc8OHJjy14M02D6r+dmORup51421q2GoVU0uUi8h' +
  'DNQL+heq8YQm6nyRmRqPtFDjw0KFBytlDqyVubBR4cJBjQsnTR7cdIuwblEptplVYLdlJbnfskx00KJMeNiqXESzryL9nFrhvbR64IxLBeOse4kGVSelWv8l' +
  'kav/7RBQxw9fxIK/yfed+4HhH92bfuYxkekLZPtBlOqN3riTeB15lHgVdkT4LuSIsNf/kPCD9z7hu9N7hW+O7xK+PLxd+PLgDuLlvu3km3270LdvN4h9u/Fm' +
  '5w7i+dZ9HU+3Hd7/8IjveHGdf+cL2KmXHToaMM2NtbhsQzV+r6lmJUw0K0lTjWKYafBJC40iwlqjUGirwRfaaxcQrnqlhPuCUsLDqIxYY1wuXL+4VLjJpEy0' +
  '3UyAfZY1OGbXSJ6wq8VR25InNIfKaJ/Vg+CI63LBsE38v0ODUvVro8CI+7GX7uX4Jvl04vuEUx0fo4/3krGngDgvIOoUEEoDQk4CQScAP0/A+zCEtEN4d2QP' +
  '+XLvzhfPd2+vfb5755kn+4/MEwztJlDgUGHBf49uH95NGP5sZ0CfYanP2mmuy+eYaXEfmmnySJu5lViiVwsX/Rq4LqjFCoMGrDaswxrjKqw3qcNGs0ZsNqvG' +
  'ZpOSvl2WZdf225Un0VyLHc/tHtrUHZKe4T3D/7NEgTU8qJ+/EwhGf0z0lnkScczlRfjJvX3BRz17zxz2eu21P/YNbV/862M7fN6c2n/4xfEDa14eOTD/HY02' +
  '4TflJSRGgALnz8XX/W00gjobkhhaFw3TwXXs750W8udZzWW4O+rxT9rr8KOXLSrKWmFcxFplwmeuMOInr1pcErjGvPDAejOu3T7HstlxQ0f5w0RJzj8DnP8H' +
  'YkYEJPY7a7oAAAAASUVORK5CYII='

export const PROVIDER_LOGOS: Partial<Record<ProviderId, string>> = {
  groq: `${LOBE_ICONS_CDN}groq.svg`,
  cerebras: `${LOBE_ICONS_CDN}cerebras.svg`,
  'github-copilot': `${SIMPLE_ICONS_CDN}github`,
  openrouter: `${SIMPLE_ICONS_CDN}openrouter`,
  google: `${SIMPLE_ICONS_CDN}google`,
  openai: `${LOBE_ICONS_CDN}openai.svg`,
  opencode: `${SIMPLE_ICONS_CDN}opencode`,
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
