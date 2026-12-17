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
  SessionFallbackSet: 'session:fallback:set',
  SessionEvents: 'session:events',
  ModelList: 'model:list',
  BalanceGet: 'balance:get',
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
  SoundPlay: 'sound:play'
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

export type SessionEvent =
  | { type: 'message'; sessionId: string; messageId: string; message: SessionMessage }
  /** Потоковый ответ: создание сообщения, приращение текста, завершение. */
  | { type: 'message-start'; sessionId: string; messageId: string; role: SessionMessage['role']; text: string; ts: number }
  | { type: 'message-delta'; sessionId: string; messageId: string; delta: string }
  | { type: 'message-end'; sessionId: string; messageId: string; text: string; ts: number }
  | { type: 'status'; sessionId: string; busy: boolean }
  | { type: 'title'; sessionId: string; title: string }
  | { type: 'model'; sessionId: string; model: string }
  | { type: 'fallback'; sessionId: string; from: string; to: string }
  | { type: 'fallback-exhausted'; sessionId: string; error: string }
  | { type: 'error'; sessionId: string; error: string }
  /** Промежуточные размышления модели. text — полный накопленный текст. */
  | { type: 'reasoning'; sessionId: string; text: string }

export type ProviderId =
  | 'groq'
  | 'cerebras'
  | 'github-copilot'
  | 'openrouter'
  | 'google'
  | 'proxyapi'

export type BillingMode = 'paid' | 'free'

export type AutomationMode = 'auto' | 'manual'

export interface ToggleInfo {
  label: string
  hint: string
}

export const BILLING_INFO: Record<BillingMode, ToggleInfo> = {
  paid: {
    label: 'Платно',
    hint: 'Запросы идут через Milutti, без vpn'
  },
  free: {
    label: 'Бесплатно',
    hint: 'Бесплатные провайдеры: Groq, Cerebras, GitHub Models, OpenRouter, Gemini'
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
  proxyapi: '@ai-sdk/openai-compatible'
}

const PROVIDER_ENV: Record<ProviderId, string> = {
  groq: 'GROQ_API_KEY',
  cerebras: 'CEREBRAS_API_KEY',
  'github-copilot': 'COPILOT_GITHUB_TOKEN',
  openrouter: 'OPENROUTER_API_KEY',
  google: 'GOOGLE_API_KEY',
  proxyapi: 'PROXYAPI_API_KEY'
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
  proxyapi: {
    label: 'ProxyAPI',
    envKey: 'PROXYAPI_API_KEY',
    npm: '@ai-sdk/openai-compatible',
    baseURL: 'https://api.proxyapi.ru/v1',
    models: [
      'proxyapi/deepseek/deepseek-v4.1-flash',
      'proxyapi/tencent/hy4-flash',
      'proxyapi/z-ai/glm-5.4',
      'proxyapi/moonshotai/kimi-k3.1-pro',
      'proxyapi/qwen/qwen4-max',
      'proxyapi/openai/gpt-5.4'
    ],
    chainModel: 'proxyapi/tencent/hy4-flash',
    hint: 'Платный провайдер proxyapi.ru: рублёвый баланс, один ключ на все модели.',
    keysUrl: 'https://proxyapi.ru'
  }
}

export const FALLBACK_CHAIN: ProviderId[] = ['groq', 'cerebras', 'github-copilot', 'openrouter', 'google']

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
  apiKeys: Partial<Record<ProviderId, string>>
}

export const DEFAULT_SETTINGS: AppSettings = {
  provider: 'groq',
  apiKey: '',
  model: PROVIDER_INFO.groq.models[0],
  proxyUrl: '',
  billing: 'free',
  automation: 'auto',
  launchOnStartup: false,
  accentColor: '#6c3d98',
  apiKeys: {}
}

export interface SettingsSaveResult {
  ok: boolean
  settings: AppSettings
  engineRestarted: boolean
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
  sessionFallbackSet(chain: string[]): Promise<void>
  modelList(): Promise<ModelInfo[]>
  balanceGet(): Promise<BalanceResult>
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
}

export const IPC_API_KEY = '__miluttiIpcApi__'
