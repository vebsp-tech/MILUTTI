import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import {
  IPC_API_KEY,
  DEFAULT_SETTINGS,
  FONT_OPTIONS,
  PROVIDER_INFO,
  BANNER_INTEGRATE_MODEL,
  BANNER_INTEGRATE_QUALITIES,
  defaultModelForProvider,
  isFreeModel,
  parseBannerSize,
  assessComplexity,
  type AppSettings,
  type BalanceResult,
  type BillingMode,
  type EngineStatus,
  type IpcApi,
  type ModelInfo,
  type ProjectInfo,
  type ProviderId,
  type QuestionRequest,
  type SessionEvent,
  type SessionInfo,
  type SessionAttachment,
  VIDEO_MODELS,
  type SettingsSaveResult,
  type UpdateStatus
} from '@milutti/shared'
import { chooseAutoModel, modelProvider } from './lib/modelSelection'
import { modelCommandHelp, parseModelCommand } from './lib/modelCommands'
import {
  AnsweredIcon,
  BusyIcon,
  IconArrowUp,
  IconChat,
  IconFolder,
  IconGlobe,
  IconImage,
  IconMic,
  IconMoon,
  IconPencil,
  IconPencilSmall,
  IconPlus,
  IconSettings,
  IconStop,
  IconSun
} from './components/Icons'
import { RichText } from './components/RichText'
import { AttachmentStrip, ToolCallChip, TypingIndicator, typingKeyframes } from './components/ChatParts'
import { SettingsView } from './components/SettingsView'
import { UpdateBanner } from './components/UpdateBanner'
import { AccountPanel } from './components/AccountPanel'
import { QuestionCard, type QuestionFlow } from './components/QuestionDialog'
import { MediaConfirmDialog } from './components/MediaConfirmDialog'
import { BannerConfirmDialog } from './components/BannerConfirmDialog'
import { MediaView } from './components/MediaView'
import { ChatModelControls } from './components/ChatModelControls'
import { MEDIA_COMMAND_HELP, parseMediaCommand, type MediaCommand } from './lib/mediaCommands'
import {
  BANNER_COMMAND_HELP,
  BANNER_DEFAULT_TEXT,
  bannerBackgroundPrompt,
  bannerGenerationCost,
  bannerImageSize,
  bannerPhotoPrompt,
  bannerInpaintPrompt,
  bannerIntegrateCost,
  bannerIntegratePrompt,
  bannerWithPhotoCost,
  parseBannerCommand,
  type BannerCommand,
  type BannerSize
} from './lib/bannerCommands'
import { loadStoredMedia, saveStoredMedia } from './lib/mediaStorage'
import {
  ACCENT_KEY,
  BROWSER_MAX,
  BROWSER_MIN,
  BROWSER_WIDTH_KEY,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  SIDEBAR_WIDTH_KEY,
  THEME_KEY,
  navItemBase,
  palettes,
  type ThemeMode
} from './lib/theme'
import { appendSystemNotice, type ChatEntry, type PendingItem } from './lib/chat'
import {
  appendItem,
  applySavedOrder,
  chatOrderKey,
  moveItem,
  PROJECT_ORDER_KEY,
  recallOrder,
  rememberOrder
} from './lib/listOrder'
import {
  attachmentMime,
  formatMessageTime,
  formatRelativeTime,
  isImageMime,
  mimeLabel,
  modelShortLabel,
  parseRawToolJson
} from './lib/uiFormat'
import { isRemoteUri, normalizeMediaUri } from './lib/mediaUri'
import { playAnswerSound, primeSound } from './lib/sound'
import {
  recallActiveProject,
  recallLastChat,
  rememberActiveProject,
  rememberLastChat
} from './lib/lastChat'
import logoUrl from '../assets/logo.png'

declare global {
  interface Window {
    [IPC_API_KEY]: IpcApi
  }
}

const api = window[IPC_API_KEY]

if (!api) {
  throw new Error('Preload API is not available')
}

function App(): React.ReactElement {
  const [status, setStatus] = useState('')
  const [balance, setBalance] = useState<BalanceResult | null>(null)
  const balanceRefreshRef = useRef<() => void>(() => {})
  balanceRefreshRef.current = (): void => {
    void api.balanceGet()
      .then(setBalance)
      .catch(() => setBalance({ ok: false, error: 'Не удалось получить баланс' }))
  }
  useEffect(() => {
    balanceRefreshRef.current()
    const timer = setInterval(() => balanceRefreshRef.current(), 60000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    // Браузер разрешает звук только после действия пользователя.
    const prime = (): void => {
      primeSound()
      window.removeEventListener('pointerdown', prime)
      window.removeEventListener('keydown', prime)
    }
    window.addEventListener('pointerdown', prime)
    window.addEventListener('keydown', prime)
    return () => {
      window.removeEventListener('pointerdown', prime)
      window.removeEventListener('keydown', prime)
    }
  }, [])
  const [isSuperAdmin, setIsSuperAdmin] = useState(false)
  useEffect(() => {
    void api.adminStatus().then(setIsSuperAdmin).catch(() => setIsSuperAdmin(false))
  }, [])
  const [engine, setEngine] = useState<EngineStatus | null>(null)
  const [questionFlow, setQuestionFlow] = useState<QuestionFlow | null>(null)
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<SessionAttachment[]>([])
  const [chat, setChat] = useState<ChatEntry[]>([])
  const [mediaConfirm, setMediaConfirm] = useState<{
    sessionId: string
    command: MediaCommand
    source: string
    files: SessionAttachment[]
  } | null>(null)
  // Баннер из чата: последний фон и тексты переиспользуются при смене размера.
  const lastBannerRef = useRef<{
    background: string
    text: string[]
    legal: string[]
    layout?: Record<string, unknown>
  } | null>(null)
  const [bannerConfirm, setBannerConfirm] = useState<{
    sessionId: string
    command: BannerCommand
    source: string
    hasPhoto: boolean
    files: SessionAttachment[]
  } | null>(null)
  const [chatSearch, setChatSearch] = useState('')
  const [sessionBusy, setSessionBusy] = useState<Record<string, boolean>>({})
  const [sessionAnswered, setSessionAnswered] = useState<Record<string, boolean>>({})
  const [sessionThoughts, setSessionThoughts] = useState<Record<string, string>>({})
  const [sessionProject, setSessionProject] = useState<Record<string, string>>({})
  const [theme, setThemeState] = useState<ThemeMode>(
    () => (localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light')
  )
  const [accentColor, setAccentColor] = useState<string>(
    () => localStorage.getItem(ACCENT_KEY) ?? DEFAULT_SETTINGS.accentColor
  )
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [activeProject, setActiveProject] = useState<ProjectInfo | null>(null)
  const [renaming, setRenaming] = useState<
    { kind: 'chat' | 'project'; id: string; value: string } | null
  >(null)
  const [dragItem, setDragItem] = useState<
    { kind: 'project' | 'chat'; id: string } | null
  >(null)
  const [dropHint, setDropHint] = useState<
    { kind: 'project' | 'chat'; id: string; after: boolean } | null
  >(null)
  const [view, setView] = useState<'chat' | 'settings' | 'media' | 'browser'>('chat')
  const [browserUrl, setBrowserUrl] = useState('')
  const [browserTitle, setBrowserTitle] = useState('Браузер')
  const [browserLoading, setBrowserLoading] = useState(false)
  const [browserCanBack, setBrowserCanBack] = useState(false)
  const [browserCanForward, setBrowserCanForward] = useState(false)
  const [addressDraft, setAddressDraft] = useState('')
  const browserHostRef = useRef<HTMLDivElement | null>(null)
  const addressFocusedRef = useRef(false)
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [settingsDraft, setSettingsDraft] = useState<AppSettings>(DEFAULT_SETTINGS)
  /** Гарнитуры, реально установленные на этом компьютере. */
  const [fontOptions, setFontOptions] = useState<Array<{ value: string; label: string }>>(FONT_OPTIONS)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [settingsNotice, setSettingsNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [sessionModels, setSessionModels] = useState<Record<string, string>>({})
  const [dynamicModels, setDynamicModels] = useState<ModelInfo[]>([])
  const [billing, setBilling] = useState<BillingMode>(DEFAULT_SETTINGS.billing)
  const [pendingQueue, setPendingQueue] = useState<PendingItem[]>([])
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'idle' })
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [micState, setMicState] = useState<'idle' | 'recording' | 'transcribing'>('idle')
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const stored = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY))
    return Number.isFinite(stored) && stored >= SIDEBAR_MIN && stored <= SIDEBAR_MAX
      ? stored
      : 296
  })
  const [browserWidth, setBrowserWidth] = useState(() => {
    const stored = Number(localStorage.getItem(BROWSER_WIDTH_KEY))
    return Number.isFinite(stored) && stored >= BROWSER_MIN && stored <= BROWSER_MAX
      ? stored
      : 480
  })
  const [showJumpButton, setShowJumpButton] = useState(false)
  const chatEndRef = useRef<HTMLDivElement | null>(null)
  const chatScrollRef = useRef<HTMLDivElement | null>(null)
  const autoScrollRef = useRef(true)
  const activeIdRef = useRef<string | null>(null)
  activeIdRef.current = activeId
  const activeProjectPathRef = useRef<string | undefined>(undefined)
  activeProjectPathRef.current = activeProject?.path
  const remoteMediaRef = useRef<Set<string>>(new Set())
  // Захватываем проект до запуска эффектов: эффект сохранения ещё не успел
  // перезаписать сохранённое значение при монтировании.
  const initialProjectIdRef = useRef<string | null>(recallActiveProject())
  const draftRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const pendingRef = useRef<PendingItem[]>([])
  const sendingRef = useRef(false)
  /** Ключ последнего отправленного сообщения — чтобы привязать к нему ответ. */
  const replyTargetRef = useRef<Record<string, string>>({})
  /** Номер отправки: помогает не стереть привязку к новому сообщению поздним error-ом. */
  const replyEpochRef = useRef<Record<string, number>>({})
  const interruptedEpochRef = useRef<Record<string, number>>({})
  /** Снять «отвечаю…», если ответ не пришёл (ошибка/прерывание). */
  const clearReplyTarget = (sessionId: string): void => {
    // Error от прерывания может прилететь уже после новой отправки —
    // тогда трогать свежую привязку нельзя.
    const interrupted = interruptedEpochRef.current[sessionId]
    const current = replyEpochRef.current[sessionId] ?? 0
    if (interrupted !== undefined && interrupted < current) {
      delete interruptedEpochRef.current[sessionId]
      return
    }
    delete interruptedEpochRef.current[sessionId]
    const key = replyTargetRef.current[sessionId]
    if (!key) return
    delete replyTargetRef.current[sessionId]
    setChat((prev) => prev.map((e) => (e.key === key ? { ...e, awaitingReply: false } : e)))
  }
  /** Занятость по сессиям: ответ в одном чате не блокирует остальные. */
  const busyBySessionRef = useRef<Record<string, boolean>>({})
  /** Сообщения с медиа из чатов — живут отдельно от истории движка. */
  const mediaBySessionRef = useRef<Record<string, ChatEntry[]>>({})
  const mediaPollRef = useRef<Record<string, ReturnType<typeof setInterval>>>({})
  const drainRef = useRef<(sessionId?: string) => void>(() => {})

  /** Сохраняем только ссылки на файлы — сами данные уже на диске. */
  const persistMedia = (): void => {
    const store: Record<string, Array<{
      key: string; role: 'user' | 'assistant' | 'system'; content: string; ts: number
      attachments: Array<{ name?: string; path: string }>
    }>> = {}
    for (const [sessionId, entries] of Object.entries(mediaBySessionRef.current)) {
      store[sessionId] = entries
        .filter((e) => !e.mediaPending)
        .map((e) => ({
          key: e.key,
          role: e.role,
          content: e.content,
          ts: e.ts,
          attachments: (e.attachments ?? [])
            .filter((a) => a.path)
            .map((a) => ({ name: a.name, path: a.path as string }))
        }))
    }
    saveStoredMedia(store)
  }

  /** Поднимаем сохранённые сообщения с диска при открытии чата. */
  const hydrateStoredMedia = async (sessionId: string, projectPath?: string): Promise<ChatEntry[]> => {
    const stored = loadStoredMedia()[sessionId] ?? []
    const entries: ChatEntry[] = []
    for (const m of stored) {
      const attachments: SessionAttachment[] = []
      for (const a of m.attachments) {
        try {
          const uri = await api.mediaLoad({ path: a.path, projectPath })
          attachments.push({ uri, name: a.name, path: a.path })
        } catch {
          /* файл мог быть удалён — пропускаем */
        }
      }
      entries.push({
        key: m.key,
        role: m.role,
        content: m.content,
        ts: m.ts,
        attachments: attachments.length > 0 ? attachments : undefined
      })
    }
    return entries
  }
  const idleWaitersRef = useRef<Map<string, () => void>>(new Map())
  const micRecorderRef = useRef<MediaRecorder | null>(null)
  const micChunksRef = useRef<Blob[]>([])
  const micStreamRef = useRef<MediaStream | null>(null)

  const c = useMemo(() => ({ ...palettes[theme], accent: accentColor }), [theme, accentColor])

  const applyTheme = useCallback((mode: ThemeMode, syncMain: boolean): void => {
    setThemeState(mode)
    localStorage.setItem(THEME_KEY, mode)
    if (syncMain) void api.setTheme(mode)
  }, [])

  useEffect(() => {
    void api.setTheme(theme)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(
    () => api.onThemeEvent((mode) => applyTheme(mode, false)),
    [applyTheme]
  )

  useEffect(
    () =>
      api.onUpdateEvent((st) => {
        setUpdate(st)
        if (st.state === 'not-available') setUpdateDismissed(true)
      }),
    []
  )

  useEffect(() => {
    // Проверяем обновления при запуске, а не только из пункта меню.
    // Небольшая задержка не блокирует загрузку окна.
    const timer = setTimeout(() => {
      void api.updateCheck().catch(() => {})
    }, 3000)
    return () => clearTimeout(timer)
  }, [])

  // Подгружаем реальный список системных шрифтов — он зависит от компьютера.
  useEffect(() => {
    void api.fontList().then((list) => {
      if (Array.isArray(list) && list.length > 0) {
        const seen = new Set(FONT_OPTIONS.map((f) => f.label.toLowerCase()))
        const systemFonts = list
          .filter((name) => name && !seen.has(name.toLowerCase()))
          .map((name) => ({
            label: name,
            // Имена с пробелами в CSS нужно брать в кавычки.
            value: /\s/.test(name) ? `"${name.replace(/"/g, '')}"` : name
          }))
        setFontOptions([...FONT_OPTIONS, ...systemFonts])
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    localStorage.setItem(ACCENT_KEY, accentColor)
  }, [accentColor])

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth))
  }, [sidebarWidth])

  useEffect(() => {
    localStorage.setItem(BROWSER_WIDTH_KEY, String(browserWidth))
  }, [browserWidth])

  const startSidebarResize = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = sidebarWidth
    const onMove = (ev: PointerEvent): void => {
      const next = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, startWidth + ev.clientX - startX))
      setSidebarWidth(next)
    }
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // Левый край правой панели: тянем влево — панель шире.
  const startBrowserResize = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = browserWidth
    const onMove = (ev: PointerEvent): void => {
      const next = Math.min(BROWSER_MAX, Math.max(BROWSER_MIN, startWidth + startX - ev.clientX))
      setBrowserWidth(next)
    }
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  useEffect(() => {
    const target = view === 'settings' ? settingsDraft.accentColor : settings.accentColor
    if (/^#[0-9a-fA-F]{6}$/.test(target)) {
      setAccentColor(target.toLowerCase())
    }
  }, [view, settingsDraft.accentColor, settings.accentColor])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!activeId) return
    rememberLastChat(activeProject?.id ?? null, activeId)
    rememberLastChat(null, activeId)
  }, [activeId, activeProject])

  useEffect(() => {
    rememberActiveProject(activeProject?.id ?? null)
  }, [activeProject])

  useEffect(() => {
    if (engine && engine.state !== 'running' && engine.state !== 'stopped') {
      const t = setInterval(() => {
        void (async () => {
          const st = await api.engineStatus()
          setEngine((prev) => (prev && prev.state === st.state && prev.port === st.port ? prev : st))
        })()
      }, 1000)
      return () => clearInterval(t)
    }
  }, [engine])

  const refreshSessions = useCallback(async (): Promise<void> => {
    if (engine?.state !== 'running') return
    try {
      const list = await api.sessionList(activeProject?.path)
      setSessions(list)
      if (activeProject) {
        const ids = list.map((s) => s.id)
        setSessionProject((prev) => {
          let changed = false
          const next = { ...prev }
          for (const id of ids) {
            if (next[id] !== activeProject.id) {
              next[id] = activeProject.id
              changed = true
            }
          }
          return changed ? next : prev
        })
      }
    } catch {
      /* движок может перезапускаться */
    }
  }, [engine?.state, activeProject?.id, activeProject?.path])

  const refreshProjects = useCallback(async (): Promise<ProjectInfo[]> => {
    try {
      const list = await api.projectList()
      setProjects(list)
      return list
    } catch {
      return []
    }
  }, [])

  const selectChat = useCallback(
    async (id: string): Promise<void> => {
      setActiveId(id)
      setSessionAnswered((prev) =>
        prev[id] === false ? prev : { ...prev, [id]: false }
      )
      setChat([])
      autoScrollRef.current = true
      setShowJumpButton(false)
      try {
        const history = await api.sessionMessages(id, activeProject?.path)
        if (!mediaBySessionRef.current[id]) {
          mediaBySessionRef.current[id] = await hydrateStoredMedia(id, activeProject?.path)
        }
        setChat([
          ...history.map((m, i) => ({
            key: `hist-${i}-${m.ts}`,
            role: m.role,
            content: m.content,
            ts: m.ts
          })),
          ...(mediaBySessionRef.current[id] ?? [])
        ])
      } catch (err) {
        appendSystemNotice(
          setChat,
          'histerr',
          `Не удалось загрузить историю: ${
            err instanceof Error ? err.message : String(err)
          }`
        )
      }
      try {
        const m = await api.sessionModelGet(id)
        if (m) {
          setSessionModels((prev) => ({ ...prev, [id]: m }))
        }
      } catch {
        /* движок может перезапускаться */
      }
    },
    [activeProject?.path]
  )

  const selectChatRef = useRef<((id: string) => Promise<void>) | null>(null)
  selectChatRef.current = selectChat

  const openProject = useCallback(async (p: ProjectInfo | null): Promise<void> => {
    // Медиа привязано к папке проекта — при смене проекта кэш надо сбросить.
    mediaBySessionRef.current = {}
    setActiveProject(p)
    setActiveId(null)
    setChat([])
    try {
      const list = await api.sessionList(p?.path)
      setSessions(list)
      if (p) {
        const ids = list.map((s) => s.id)
        setSessionProject((prev) => {
          let changed = false
          const next = { ...prev }
          for (const id of ids) {
            if (next[id] !== p.id) {
              next[id] = p.id
              changed = true
            }
          }
          return changed ? next : prev
        })
      }
      if (list.length > 0) {
        // Восстанавливаем последний чат проекта, а не первый попавшийся.
        const saved = recallLastChat(p?.id ?? null)
        const target = list.find((s) => s.id === saved) ?? list[0]
        await selectChatRef.current?.(target.id)
      } else {
        const info = await api.sessionCreate(`Новый чат ${new Date().toLocaleTimeString()}`, p?.path)
        setSessions([info])
        setSessionProject((prev) => (p && prev[info.id] !== p.id ? { ...prev, [info.id]: p.id } : prev))
        setActiveId(info.id)
        setChat([])
      }
    } catch {
      /* движок ещё не готов */
    }
  }, [])

  useEffect(() => {
    void (async () => {
      const st = await api.engineStatus()
      setEngine(st)
      if (st.state !== 'running') {
        const started = await api.engineStart()
        setEngine(started)
        setStatus(
          started.state === 'running'
            ? `Движок запущен (порт ${started.port ?? '?'})`
            : 'Движок запускается…'
        )
      } else {
        setStatus(`Движок запущен (порт ${st.port ?? '?'})`)
      }
      let saved: AppSettings | null = null
      try {
        const rawSettings = await api.settingsGet()
        const s = { ...rawSettings, socialKeys: rawSettings.socialKeys ?? {} }
        setSettings(s)
        setSettingsDraft(s)
        setBilling(s.billing ?? DEFAULT_SETTINGS.billing)
        setSettingsLoaded(true)
        saved = s
      } catch {
        /* оставляем значения по умолчанию */
      }
      const catalog = await refreshCatalog()
      if (saved) {
        const opts = catalog
          .filter((m) => m.providerID === saved?.provider)
          .map((m) => m.id)
        if (opts.length > 0 && !opts.includes(saved.model)) {
          const nextModel = opts.find((id) => id.endsWith(':free')) ?? opts[0]
          try {
            const res = await api.settingsSave({ ...saved, model: nextModel })
            if (res.ok) {
              setSettings(res.settings)
              setSettingsDraft(res.settings)
            }
          } catch {
            /* оставляем прежнюю модель */
          }
        }
      }
      const projectList = await refreshProjects()
      const savedProjectId = initialProjectIdRef.current
      const restoredProject =
        savedProjectId !== null
          ? projectList.find((x) => x.id === savedProjectId) ?? null
          : null
      await openProject(restoredProject)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    void refreshSessions()
  }, [refreshSessions])

  useEffect(() => {
    if (engine?.state === 'running' && dynamicModels.length === 0) {
      void refreshCatalog()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine?.state, dynamicModels.length])

  // Вопросы модели: карточка в ленте чата, свой ответ печатается прямо в ней.
  useEffect(() => {
    return api.onQuestionEvent((event) => {
      if (event.type === 'request') {
        const request: QuestionRequest = event.request
        setQuestionFlow({
          request,
          step: 0,
          answers: request.questions.map(() => [])
        })
      } else {
        setQuestionFlow(null)
      }
    })
  }, [api])

  const questionNext = (values: string[]): void => {
    const flow = questionFlow
    if (!flow) return
    const answers = flow.answers.map((item) => [...item])
    answers[flow.step] = values
    if (flow.step + 1 < flow.request.questions.length) {
      setQuestionFlow({ ...flow, step: flow.step + 1, answers })
      return
    }
    void api.questionReply(flow.request.id, answers).catch(() => {})
    setQuestionFlow(null)
  }

  const questionCustom = (text: string): void => {
    if (!questionFlow || !text.trim()) return
    const flow = questionFlow
    const answers = flow.answers.map((item) => [...item])
    answers[flow.step] = [text.trim()]
    if (flow.step + 1 < flow.request.questions.length) {
      setQuestionFlow({ ...flow, step: flow.step + 1, answers })
      return
    }
    void api.questionReply(flow.request.id, answers).catch(() => {})
    setQuestionFlow(null)
  }

  const questionRejectCurrent = (): void => {
    const flow = questionFlow
    if (!flow) return
    void api.questionReject(flow.request.id).catch(() => {})
    setQuestionFlow(null)
  }

  // Карточка вопроса появляется внизу ленты — подскроллим к ней.
  useEffect(() => {
    if (!questionFlow) return
    requestAnimationFrame(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    })
  }, [questionFlow?.request.id, questionFlow?.step])

  /** Служебный маркер [[файл:имя]] в ответе модели → вложение из папки «Медиа». */
  const resolveInlineFile = (text: string, key: string): void => {
    const match = /\[\[файл:([a-zA-Z0-9_.-]+)\]\]/.exec(text)
    if (!match) return
    const marker = match[0]
    const name = match[1] ?? ''
    void api.mediaLoad({ path: name, projectPath: activeProjectPathRef.current }).then((uri) => {
      setChat((prev) => prev.map((entry) => {
        if (entry.key !== key || !entry.content.includes(marker)) return entry
        // message-end пересоздаёт запись с полным текстом: вложение уже может
        // быть добавлено по дельте — тогда только убираем маркер, без дубля.
        if ((entry.attachments ?? []).some((a) => a.name === name)) {
          return { ...entry, content: entry.content.replace(marker, '').trim() }
        }
        return {
          ...entry,
          content: entry.content.replace(marker, '').trim(),
          attachments: [...(entry.attachments ?? []), { uri, name }]
        }
      }))
    }).catch(() => { /* файл не найден — оставляем текст как есть */ })
  }

  useEffect(() => {
    const off = api.onSessionEvent((event: SessionEvent) => {
      if (event.type === 'message-start') {
        if (event.sessionId !== activeIdRef.current) return
        // Ответ привязывается к последнему отправленному сообщению —
        // именно оно могло ждать в очереди.
        const replyTo =
          event.role === 'assistant' ? replyTargetRef.current[event.sessionId] : undefined
        if (replyTo) delete replyTargetRef.current[event.sessionId]
        setChat((prev) => {
          const base = replyTo
            ? prev.map((e) => (e.key === replyTo ? { ...e, awaitingReply: false } : e))
            : prev
          if (base.some((e) => e.key === event.messageId)) return base
          return [
            ...base,
            {
              key: event.messageId,
              role: event.role,
              content: event.text,
              ts: event.ts,
              ...(replyTo ? { replyToKey: replyTo } : {})
            }
          ]
        })
        return
      }
      if (event.type === 'message-delta') {
        if (event.sessionId !== activeIdRef.current) return
        setChat((prev) => {
          const idx = prev.findIndex((e) => e.key === event.messageId)
          if (idx < 0) return prev
          const next = [...prev]
          next[idx] = { ...next[idx], content: next[idx].content + event.delta }
          return next
        })
        return
      }
      if (event.type === 'message-end') {
        if (event.sessionId !== activeIdRef.current) return
        const replyTo = replyTargetRef.current[event.sessionId]
        if (replyTo) delete replyTargetRef.current[event.sessionId]
        setChat((prev) => {
          const next = replyTo
            ? prev.map((e) => (e.key === replyTo ? { ...e, awaitingReply: false } : e))
            : [...prev]
          const idx = next.findIndex((e) => e.key === event.messageId)
          const entry: ChatEntry = {
            key: event.messageId,
            role: idx >= 0 ? next[idx].role : 'assistant',
            content: event.text,
            ts: event.ts,
            // message-end пересоздаёт запись — переносим и привязку, и уже
            // найденные вложения (иначе маркер [[файл:…]] теряет картинку).
            attachments: idx >= 0 ? next[idx].attachments : undefined,
            replyToKey: idx >= 0 ? next[idx].replyToKey : replyTo
          }
          if (idx < 0) next.push(entry)
          else next[idx] = entry
          return next
        })
        resolveInlineFile(event.text, event.messageId)
        return
      }
      if (event.type === 'message') {
        // Сообщения фоновых сессий не должны попадать в активный чат.
        if (event.sessionId !== activeIdRef.current) return
        const isAssistant = event.message.role === 'assistant'
        const replyTo = isAssistant ? replyTargetRef.current[event.sessionId] : undefined
        if (replyTo) delete replyTargetRef.current[event.sessionId]
        setChat((prev) => {
          const base = replyTo
            ? prev.map((e) => (e.key === replyTo ? { ...e, awaitingReply: false } : e))
            : prev
          const entry: ChatEntry = {
            key: event.messageId,
            role: event.message.role,
            content: event.message.content,
            ts: event.message.ts,
            ...(replyTo ? { replyToKey: replyTo } : {})
          }
          const localIdx = base.findIndex(
            (e) =>
              e.key.startsWith('local-') &&
              e.role === 'user' &&
              e.content === event.message.content
          )
          if (localIdx >= 0) {
            const next = [...base]
            next[localIdx] = {
              ...entry,
              attachments: base[localIdx].attachments,
              ts: base[localIdx].ts,
              // Эхо движка меняет key — сохраняем локальный и метку ожидания,
              // иначе цитата в ответе не найдёт исходное сообщение.
              originKey: base[localIdx].originKey ?? base[localIdx].key,
              awaitingReply: base[localIdx].awaitingReply
            }
            return next
          }
          const idx = base.findIndex((e) => e.key === event.messageId)
          if (idx >= 0) {
            const next = [...base]
            next[idx] = {
              ...entry,
              attachments: base[idx].attachments,
              replyToKey: base[idx].replyToKey ?? entry.replyToKey
            }
            return next
          }
          return [...base, entry]
        })
        resolveInlineFile(event.message.content, event.messageId)
        return
      }
      if (event.type === 'status') {
        const sid = event.sessionId
        if (!sid) return
        setSessions((prev) => {
          const idx = prev.findIndex((s) => s.id === sid)
          if (idx < 0) return prev
          const stamp = new Date().toISOString()
          const next = [...prev]
          next[idx] = { ...next[idx], updatedAt: stamp }
          return next
        })
        setSessionBusy((prev) => {
          if (!event.busy && !(sid in prev)) return prev
          const next = { ...prev }
          if (event.busy) next[sid] = true
          else delete next[sid]
          return next
        })
        if (event.busy) {
          setSessionAnswered((prev) =>
            prev[sid] === false ? prev : { ...prev, [sid]: false }
          )
          setSessionThoughts((prev) => {
            if (!(sid in prev)) return prev
            const next = { ...prev }
            delete next[sid]
            return next
          })
          busyBySessionRef.current[sid] = true
        } else {
          const wasBusy = busyBySessionRef.current[sid] === true
          setSessionAnswered((prev) =>
            prev[sid] === true ? prev : { ...prev, [sid]: true }
          )
          delete busyBySessionRef.current[sid]
          if (wasBusy) {
            playAnswerSound(() => {
              void api.soundPlay().catch(() => {})
            })
          }
          const waiter = idleWaitersRef.current.get(sid)
          idleWaitersRef.current.delete(sid)
          waiter?.()
          drainRef.current(sid)
        }
        return
      }
      if (event.type === 'reasoning') {
        const sid = event.sessionId
        if (!sid || sid !== activeIdRef.current) return
        setSessionThoughts((prev) => {
          if (!event.text) {
            if (!(sid in prev)) return prev
            const next = { ...prev }
            delete next[sid]
            return next
          }
          return prev[sid] === event.text ? prev : { ...prev, [sid]: event.text }
        })
        return
      }
      if (event.type === 'title') {
        setSessions((prev) => {
          const idx = prev.findIndex((s) => s.id === event.sessionId)
          if (idx < 0) return prev
          if (prev[idx].title === event.title) return prev
          const next = [...prev]
          next[idx] = { ...next[idx], title: event.title }
          return next
        })
      } else if (event.type === 'model') {
        setSessionModels((prev) =>
          prev[event.sessionId] === event.model
            ? prev
            : { ...prev, [event.sessionId]: event.model }
        )
      } else if (event.type === 'fallback') {
        setSessionModels((prev) =>
          prev[event.sessionId] === event.to
            ? prev
            : { ...prev, [event.sessionId]: event.to }
        )
        const toPaid = modelProvider(event.to) === 'proxyapi'
        appendSystemNotice(
          setChat,
          'fb',
          `${event.reason ? `Причина: ${event.reason}. ` : ''}${toPaid
            ? 'Бесплатные модели не ответили — переключаюсь на платный слой'
            : 'Модель не ответила — переключаюсь'} на ${modelShortLabel(event.to)} (${event.to}).`
        )
      } else if (event.type === 'fallback-exhausted') {
        const failedSid = event.sessionId
        clearReplyTarget(failedSid)
        delete busyBySessionRef.current[failedSid]
        const failedWaiter = idleWaitersRef.current.get(failedSid)
        idleWaitersRef.current.delete(failedSid)
        failedWaiter?.()
        drainRef.current(failedSid)
        setSessionBusy((prev) => {
          if (!(event.sessionId in prev)) return prev
          const next = { ...prev }
          delete next[event.sessionId]
          return next
        })
        setSessionAnswered((prev) =>
          prev[event.sessionId] === true ? prev : { ...prev, [event.sessionId]: true }
        )
        appendSystemNotice(
          setChat,
          'fbex',
          `${event.error}${event.reason ? ` Причина: ${event.reason}.` : ''}`
        )
      } else if (event.type === 'error') {
        const failedSid = event.sessionId
        clearReplyTarget(failedSid)
        delete busyBySessionRef.current[failedSid]
        const errorWaiter = idleWaitersRef.current.get(failedSid)
        idleWaitersRef.current.delete(failedSid)
        errorWaiter?.()
        drainRef.current(failedSid)
        setSessionBusy((prev) => {
          if (!(event.sessionId in prev)) return prev
          const next = { ...prev }
          delete next[event.sessionId]
          return next
        })
        setSessionAnswered((prev) =>
          prev[event.sessionId] === true ? prev : { ...prev, [event.sessionId]: true }
        )
        appendSystemNotice(
          setChat,
          'err',
          event.error,
          event.error.startsWith('Генерация остановлена')
        )
      }
    })
    return off
  }, [])

  // Разбор уже загруженных/отправленных сообщений с маркером [[файл:…]] —
  // чтобы картинка появлялась даже в ответе, который уже висит в ленте.
  useEffect(() => {
    chat.forEach((entry) => resolveInlineFile(entry.content, entry.key))
  }, [chat])

  // Удалённые http(s)-вложения CSP не покажет: подтягиваем их в main,
  // превращаем в data URL и кладём на диск, чтобы картинка осталась и после
  // перезапуска. Страховка для всех источников (генерация, ссылки, история).
  useEffect(() => {
    type Task = { key: string; index: number; url: string; sessionId: string }
    const tasks: Task[] = []
    const scan = (entries: ChatEntry[], sessionId: string): void => {
      entries.forEach((entry) => {
        ;(entry.attachments ?? []).forEach((a, i) => {
          if (!isRemoteUri(a.uri)) return
          const token = `${sessionId}|${entry.key}|${i}|${a.uri}`
          if (remoteMediaRef.current.has(token)) return
          remoteMediaRef.current.add(token)
          tasks.push({ key: entry.key, index: i, url: a.uri, sessionId })
        })
      })
    }
    scan(chat, activeIdRef.current ?? '')
    Object.entries(mediaBySessionRef.current).forEach(([sid, list]) => scan(list, sid))
    if (tasks.length === 0) return
    void Promise.all(tasks.map(async ({ key, index, url, sessionId }) => {
      try {
        const dataUrl = await normalizeMediaUri(url, api)
        if (dataUrl === url) return
        const saved = await api.mediaSave({
          dataUrl,
          name: `media-${Date.now().toString(36)}.png`,
          projectPath: activeProject?.path
        }).catch(() => null)
        const path = saved?.ok ? saved.path : undefined
        const patch = (e: ChatEntry): ChatEntry => e.key !== key ? e : {
          ...e,
          attachments: (e.attachments ?? []).map((a, i) =>
            i === index && a.uri === url ? { ...a, uri: dataUrl, ...(path ? { path } : {}) } : a
          )
        }
        setChat((prev) => prev.map(patch))
        const list = mediaBySessionRef.current[sessionId]
        if (list) {
          mediaBySessionRef.current[sessionId] = list.map(patch)
          persistMedia()
        }
      } catch {
        /* ссылка останется как есть; повторной загрузки не будет */
      }
    }))
  }, [chat, api, activeProject?.path])

  useEffect(() => {
    const el = chatScrollRef.current
    if (!el || !autoScrollRef.current) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [chat])

  // При возврате из настроек/медиа/браузера лента монтируется заново —
  // прокручиваем к последнему сообщению, а не показываем самые первые.
  useEffect(() => {
    if (view !== 'chat') return
    const el = chatScrollRef.current
    if (!el) return
    autoScrollRef.current = true
    setShowJumpButton(false)
    el.scrollTop = el.scrollHeight
  }, [view])

  const scrollToBottom = (): void => {
    const el = chatScrollRef.current
    if (!el) return
    autoScrollRef.current = true
    setShowJumpButton(false)
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }

  const handleChatScroll = (): void => {
    const el = chatScrollRef.current
    if (!el) return
    // Не дёргаем ленту, если пользователь ушёл от низа читать текст.
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    autoScrollRef.current = atBottom
    if (atBottom === showJumpButton) setShowJumpButton(!atBottom)
  }

  const pushBrowserBounds = useCallback((): void => {
    const el = browserHostRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    void api.browserBounds({ x: r.left, y: r.top, width: r.width, height: r.height })
  }, [])

  const navigateBrowser = useCallback((raw: string): void => {
    const value = raw.trim()
    if (!value) return
    setAddressDraft(value)
    void api.browserNavigate(value)
  }, [])

  const openInBrowser = (url: string): void => {
    setAddressDraft(url)
    setBrowserTitle('Браузер')
    setView('browser')
    void api.browserNavigate(url)
  }

  useEffect(
    () =>
      api.onBrowserEvent((event) => {
        if (event.type !== 'state') return
        const s = event.state
        setBrowserUrl(s.url)
        setBrowserTitle(s.title || 'Браузер')
        setBrowserLoading(s.loading)
        setBrowserCanBack(s.canBack)
        setBrowserCanForward(s.canForward)
        if (!addressFocusedRef.current) {
          setAddressDraft(s.url === 'about:blank' ? '' : s.url)
        }
      }),
    []
  )

  useEffect(() => {
    if (view !== 'browser') {
      void api.browserHide()
      return
    }
    const el = browserHostRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    void api.browserShow({ x: r.left, y: r.top, width: r.width, height: r.height })
    const ro = new ResizeObserver(() => pushBrowserBounds())
    ro.observe(el)
    window.addEventListener('resize', pushBrowserBounds)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', pushBrowserBounds)
    }
  }, [view, pushBrowserBounds])

  useEffect(() => {
    if (view !== 'settings' || settingsLoaded) return
    void (async () => {
      try {
        const rawSettings = await api.settingsGet()
        const s = { ...rawSettings, socialKeys: rawSettings.socialKeys ?? {} }
        setSettings(s)
        setSettingsDraft(s)
      } catch {
        setSettingsNotice({ kind: 'err', text: 'Не удалось загрузить настройки' })
      } finally {
        setSettingsLoaded(true)
      }
    })()
  }, [view, settingsLoaded])

  const saveSettings = async (): Promise<void> => {
    if (settingsBusy) return
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      const prevProvider = settings.provider
      const prevModel = settings.model
      const res: SettingsSaveResult = await api.settingsSave(settingsDraft)
      if (res.ok) {
        setSettings(res.settings)
        setSettingsDraft(res.settings)
        // Смена модели в настройках должна примениться к текущему чату: иначе
        // активная сессия остаётся на старом (платном) провайдере и списывает,
        // хотя в настройках уже выбрана бесплатная модель.
        const modelChanged =
          res.settings.provider !== prevProvider || res.settings.model !== prevModel
        // Если в настройках стоит бесплатная OpenCode-модель, а сессия всё ещё
        // на платном proxyapi — чиним и при обычном сохранении (иначе старая
        // сессия остаётся «застрявшей» и продолжает списывать).
        const sessionModelNow = activeId ? sessionModels[activeId] : undefined
        const stuckOnPaid =
          (sessionModelNow ? modelProvider(sessionModelNow) : undefined) === 'proxyapi' &&
          res.settings.provider === 'opencode' &&
          isFreeModel('opencode', res.settings.model)
        if ((modelChanged || stuckOnPaid) && activeId) {
          try {
            await api.sessionModelSet(activeId, res.settings.model)
            setSessionModels((m) => ({ ...m, [activeId]: res.settings.model }))
          } catch {
            /* движок перезапускается — модель подхватится позже */
          }
        }
        const modelLabel = res.settings.model
        setSettingsNotice({
          kind: 'ok',
          text: res.engineRestarted
            ? `Сохранено. Движок перезапущен с моделью ${modelLabel}.`
            : 'Сохранено. Движок подхватит настройки при следующем запуске.'
        })
        // PRO + бесплатная OpenCode-модель: переводим все старые чаты с proxyapi,
        // чтобы ни одна сессия не продолжала списывать незаметно.
        if (res.settings.vipMode && isSuperAdmin &&
            res.settings.provider === 'opencode' &&
            isFreeModel('opencode', res.settings.model)) {
          try {
            const { migrated } = await api.sessionModelsMigrate(res.settings.model)
            if (migrated > 0) {
              setSessionModels((prev) => {
                const next: Record<string, string> = {}
                for (const [id, m] of Object.entries(prev)) {
                  next[id] = modelProvider(m) === 'proxyapi' ? res.settings.model : m
                }
                return next
              })
              setSettingsNotice({
                kind: 'ok',
                text: `Сохранено. Переведено на ${res.settings.model}: ${migrated} чат(ов) с платного слоя.`
              })
            }
          } catch {
            /* миграция не критична для сохранения */
          }
        }
        const st = await api.engineStatus()
        setEngine(st)
        setStatus(
          st.state === 'running' ? `Движок запущен (порт ${st.port ?? '?'})` : 'Движок остановлен'
        )
        balanceRefreshRef.current()
      } else {
        setSettingsNotice({
          kind: 'err',
          text: `Ошибка сохранения: ${res.error ?? 'неизвестно'}`
        })
      }
    } catch (err) {
      setSettingsNotice({
        kind: 'err',
        text: `Ошибка сохранения: ${err instanceof Error ? err.message : String(err)}`
      })
    } finally {
      setSettingsBusy(false)
    }
  }

  const resetSettingsNotice = (): void => setSettingsNotice(null)

  const pickProvider = (p: ProviderId): void => {
    setSettingsDraft((prev) => ({
      ...prev,
      provider: p,
      apiKey: prev.apiKeys[p] ?? '',
      model: defaultModelForProvider(p)
    }))
    setSettingsNotice(null)
  }

  /** PRO: применить провайдера и модель к текущему чату и сохранить как default. */
  const switchModel = async (provider: ProviderId, model: string): Promise<boolean> => {
    if (!settings.vipMode || !isSuperAdmin) {
      appendSystemNotice(setChat, 'media', 'Ручной выбор модели доступен в PRO-режиме.')
      return false
    }
    const key = (settings.apiKeys[provider] ?? '').trim()
    // Бесплатные модели OpenCode (big-pickle, *-free) работают без ключа.
    // Платные модели OpenCode требуют ключ Console — оплата напрямую OpenCode.
    if (!key && PROVIDER_INFO[provider].envKey !== '' && !isFreeModel(provider, model)) {
      appendSystemNotice(
        setChat,
        'media',
        provider === 'opencode'
          ? 'Для платной модели OpenCode нужен ключ Console — добавь его в Настройках.'
          : `У провайдера «${PROVIDER_INFO[provider].label}» нет ключа — добавь его в Настройках.`
      )
      return false
    }
    try {
      const res = await api.settingsSave({ ...settings, provider, model, apiKey: key })
      if (!res.ok) {
        appendSystemNotice(setChat, 'media', `Не удалось переключить: ${res.error ?? 'ошибка сохранения'}`)
        return false
      }
      setSettings(res.settings)
      setSettingsDraft(res.settings)
      if (activeId) {
        await api.sessionModelSet(activeId, model)
        setSessionModels((m) => ({ ...m, [activeId]: model }))
      }
      appendSystemNotice(
        setChat,
        'media',
        `Модель: ${model} · провайдер: ${PROVIDER_INFO[provider].label}.` +
          (res.error ? ` Движок перезапустится при следующем запуске: ${res.error}` : '')
      )
      balanceRefreshRef.current()
      return true
    } catch (err) {
      appendSystemNotice(
        setChat,
        'media',
        `Ошибка переключения: ${err instanceof Error ? err.message : String(err)}`
      )
      return false
    }
  }

  const refreshCatalog = async (): Promise<ModelInfo[]> => {
    const maxAttempts = 10
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const list = await api.modelList()
        setDynamicModels(list)
        return list
      } catch {
        if (attempt === maxAttempts) return []
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
    }
    return []
  }

  const createSession = async (): Promise<void> => {
    const info = await api.sessionCreate(`Новый чат ${new Date().toLocaleTimeString()}`, activeProject?.path)
    await refreshSessions()
    // Список сессий фильтруется по каталогу — страховка, что новый чат
    // всё равно появится в сайдбаре даже при гонке с обновлением списка.
    setSessions((prev) =>
      prev.some((s) => s.id === info.id) ? prev : [info, ...prev]
    )
    if (activeProject) {
      setSessionProject((prev) =>
        prev[info.id] !== activeProject.id ? { ...prev, [info.id]: activeProject.id } : prev
      )
    }
    setActiveId(info.id)
    setChat([])
    autoScrollRef.current = true
    setShowJumpButton(false)
  }

  const addProject = async (): Promise<void> => {
    const added = await api.projectAdd()
    await refreshProjects()
    if (added) await openProject(added)
  }

  const removeProject = async (id: string): Promise<void> => {
    await api.projectRemove(id)
    if (activeProject?.id === id) {
      await openProject(null)
    }
    await refreshProjects()
  }

  const selectProject = (p: ProjectInfo): void => {
    void openProject(activeProject?.id === p.id ? null : p)
  }

  const renameChat = async (id: string, current: string): Promise<void> => {
    setRenaming({ kind: 'chat', id, value: current })
  }

  const deleteChat = async (id: string): Promise<void> => {
    const title = sessions.find((s) => s.id === id)?.title ?? 'чат'
    const ok = confirm(`Удалить чат «${title}»? Это действие необратимо.`)
    if (!ok) return
    try {
      await api.sessionDelete(id)
      setSessions((prev) => prev.filter((s) => s.id !== id))
      if (activeId === id) {
        setActiveId(null)
        setChat([])
      }
    } catch (err) {
      appendSystemNotice(
        setChat,
        'delerr',
        `Не удалось удалить чат: ${
          err instanceof Error ? err.message : String(err)
        }`
      )
    }
  }

  const commitRename = async (): Promise<void> => {
    const r = renaming
    if (!r) return
    const title = r.value.trim()
    setRenaming(null)
    if (!title) return
    try {
      if (r.kind === 'chat') {
        const current = sessions.find((s) => s.id === r.id)?.title
        if (current === title) return
        await api.sessionRename(r.id, title, activeProject?.path)
        setSessions((prev) => prev.map((s) => (s.id === r.id ? { ...s, title } : s)))
      } else {
        const p = projects.find((x) => x.id === r.id)
        if (!p || p.name === title) return
        const updated = await api.projectRename(r.id, title)
        if (updated) {
          setProjects((prev) => prev.map((x) => (x.id === r.id ? updated : x)))
          if (activeProject?.id === r.id) setActiveProject(updated)
        }
      }
    } catch {
      /* переименование не удалось */
    }
  }

  const renameProject = (p: ProjectInfo): void => {
    setRenaming({ kind: 'project', id: p.id, value: p.name })
  }

  const renderRenameInput = (kind: 'chat' | 'project', id: string): React.ReactElement => {
    const r = renaming
    if (!r || r.kind !== kind || r.id !== id) return <></>
    return (
      <input
        autoFocus
        value={r.value}
        onChange={(e) => setRenaming({ ...r, value: e.target.value })}
        onBlur={() => {
          void commitRename()
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            void commitRename()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            setRenaming(null)
          }
        }}
        onClick={(e) => e.stopPropagation()}
        style={{
          flex: 1,
          minWidth: 0,
          border: `1px solid ${c.accent}`,
          borderRadius: 6,
          background: c.inputBg,
          color: c.text,
          fontSize: 13,
          fontFamily: 'inherit',
          padding: '3px 8px',
          outline: 'none'
        }}
      />
    )
  }

  const handleFiles = async (list: FileList | null): Promise<void> => {
    if (!list || list.length === 0) return
    for (const f of Array.from(list)) {
      if (f.size > 10 * 1024 * 1024) {
        setStatus(`Файл «${f.name}» пропущен: больше 10 МБ`)
        continue
      }
      const uri = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error ?? new Error('read failed'))
        reader.readAsDataURL(f)
      })
      setAttachments((prev) => [...prev, { uri, name: f.name }])
    }
  }

  const makeLocalKey = (): string =>
    `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

  const appendLocalMessage = (
    content: string,
    files: SessionAttachment[],
    key: string,
    queued: boolean
  ): void => {
    setChat((prev) => [
      ...prev,
      {
        key,
        role: 'user',
        content,
        ts: Date.now(),
        attachments: files.length > 0 ? files : undefined,
        queued
      }
    ])
    autoScrollRef.current = true
    setShowJumpButton(false)
  }

  const clearDraft = (): void => {
    setDraft('')
    setAttachments([])
    if (draftRef.current) draftRef.current.style.height = 'auto'
  }

  /** Добавляет/обновляет сообщение с медиа и запоминает его для этого чата. */
  const upsertMediaEntry = (sessionId: string, entry: ChatEntry): void => {
    const list = mediaBySessionRef.current[sessionId] ?? []
    const idx = list.findIndex((e) => e.key === entry.key)
    mediaBySessionRef.current[sessionId] = idx >= 0
      ? list.map((e) => (e.key === entry.key ? entry : e))
      : [...list, entry]
    persistMedia()
    if (activeIdRef.current === sessionId) {
      setChat((prev) => prev.some((e) => e.key === entry.key)
        ? prev.map((e) => (e.key === entry.key ? entry : e))
        : [...prev, entry])
      autoScrollRef.current = true
      setShowJumpButton(false)
    }
  }

  const stopVideoPoll = (taskId: string): void => {
    const timer = mediaPollRef.current[taskId]
    if (timer) clearInterval(timer)
    delete mediaPollRef.current[taskId]
  }

  const runMediaCommand = async (
    sessionId: string,
    command: MediaCommand,
    source: string,
    files: SessionAttachment[]
  ): Promise<void> => {
    const userKey = makeLocalKey()
    appendLocalMessage(source, files, userKey, false)
    upsertMediaEntry(sessionId, {
      key: userKey,
      role: 'user',
      content: source,
      ts: Date.now(),
      attachments: files.length > 0 ? files : undefined
    })

    const resultKey = makeLocalKey()
    const pending: ChatEntry = {
      key: resultKey,
      role: 'assistant',
      content: command.kind === 'image' ? 'Рисуем…' : 'Ставим задачу на видео…',
      ts: Date.now(),
      mediaPending: true
    }
    upsertMediaEntry(sessionId, pending)

    /** Кладым файл на диск и возвращаем вложение со ссылкой на него. */
    const saveAttachments = async (uris: string[], names: string[]): Promise<SessionAttachment[]> => {
      const out: SessionAttachment[] = []
      for (let i = 0; i < uris.length; i += 1) {
        const original = uris[i] ?? ''
        const name = names[i] ?? 'media'
        try {
          // Провайдер может вернуть http(s)-ссылку — CSP рендерера её не покажет.
          const uri = await normalizeMediaUri(original, api)
          const saved = await api.mediaSave({
            dataUrl: uri,
            name,
            projectPath: activeProject?.path
          })
          out.push(saved.ok && saved.path ? { uri, name, path: saved.path } : { uri, name })
        } catch {
          out.push({ uri: original, name })
        }
      }
      return out
    }

    const fail = (text: string): void => {
      upsertMediaEntry(sessionId, { ...pending, mediaPending: false, content: text })
      if (activeIdRef.current === sessionId) appendSystemNotice(setChat, 'media', text)
    }

    if (command.kind === 'image') {
      try {
        const result = await api.mediaImageGenerate({
          model: command.model,
          prompt: command.prompt,
          size: command.size,
          n: command.count
        })
        if (!result.ok || !result.images?.length) {
          fail(`Не удалось создать картинку: ${result.error ?? 'провайдер не вернул результат'}`)
        } else {
          const attachments = await saveAttachments(
            result.images,
            result.images.map((_, i) => `картинка ${i + 1}`)
          )
          upsertMediaEntry(sessionId, {
            ...pending,
            mediaPending: false,
            content: `Готово — ${result.images.length} ${result.images.length === 1 ? 'картинка' : 'картинки'}. Стоимость списана с баланса Milutti.`,
            attachments
          })
        }
      } catch (err) {
        fail(`Ошибка генерации: ${err instanceof Error ? err.message : String(err)}`)
      } finally {
        balanceRefreshRef.current()
      }
      return
    }

    try {
      const supportsFrames = !!VIDEO_MODELS.find((m) => m.id === command.model)?.supportsFrames
      const imageUris = files
        .filter((f) => isImageMime(attachmentMime(f.uri, f.name)))
        .slice(0, supportsFrames ? 2 : 1)
        .map((f) => f.uri)
      // Модели без поддержки frame_images получают только одну картинку
      // через поле image — вторую просто игнорируем.
      const frames = supportsFrames && imageUris.length === 2
        ? imageUris.map((uri, i) => ({
            dataUrl: uri,
            type: i === 0 ? ('first_frame' as const) : ('last_frame' as const)
          }))
        : undefined
      const created = await api.mediaVideoCreate({
        model: command.model,
        prompt: command.prompt,
        image: frames ? undefined : imageUris[0],
        frames,
        size: frames ? undefined : command.size,
        duration: command.duration,
        aspectRatio: frames ? 'adaptive' : command.aspectRatio,
        generateAudio: command.generateAudio
      })
      if (!created.ok || !created.id) {
        fail(`Не удалось создать видео: ${created.error ?? 'задача не поставлена'}`)
        balanceRefreshRef.current()
        return
      }
      const taskId = created.id
      upsertMediaEntry(sessionId, { ...pending, content: 'Видео в работе… это может занять несколько минут.' })

      const poll = async (): Promise<void> => {
        try {
          const next = await api.mediaVideoStatus(taskId)
          if (next.status === 'completed' && next.url) {
            stopVideoPoll(taskId)
            const attachments = await saveAttachments([next.url], ['milutti-video.mp4'])
            upsertMediaEntry(sessionId, {
              ...pending,
              mediaPending: false,
              content: 'Видео готово. Стоимость списана с баланса Milutti.',
              attachments
            })
            balanceRefreshRef.current()
          } else if (next.status === 'failed') {
            stopVideoPoll(taskId)
            fail(`Генерация видео не удалась: ${next.error ?? 'провайдер не вернул результат'}`)
            balanceRefreshRef.current()
          }
        } catch (err) {
          stopVideoPoll(taskId)
          fail(`Ошибка проверки видео: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
      mediaPollRef.current[taskId] = setInterval(() => void poll(), 5000)
      void poll()
    } catch (err) {
      fail(`Ошибка генерации: ${err instanceof Error ? err.message : String(err)}`)
      balanceRefreshRef.current()
    }
  }

  /** Баннер по команде из чата: фон (AI или прошлый) + текст, верстанный кодом. */
  const executeBannerCommand = async (
    sessionId: string,
    command: BannerCommand,
    source: string,
    files: SessionAttachment[]
  ): Promise<void> => {
    const userKey = makeLocalKey()
    appendLocalMessage(source, files, userKey, false)
    upsertMediaEntry(sessionId, {
      key: userKey,
      role: 'user',
      content: source,
      ts: Date.now(),
      attachments: files.length > 0 ? files : undefined
    })

    const resultKey = makeLocalKey()
    const pending: ChatEntry = {
      key: resultKey,
      role: 'assistant',
      content: command.reuse ? 'Собираю баннер…' : 'Рисую фон и собираю баннер…',
      ts: Date.now(),
      mediaPending: true
    }
    upsertMediaEntry(sessionId, pending)

    const fail = (text: string): void => {
      upsertMediaEntry(sessionId, { ...pending, mediaPending: false, content: text })
      if (activeIdRef.current === sessionId) appendSystemNotice(setChat, 'media', text)
    }

    try {
      const attached = files.find((f) => isImageMime(attachmentMime(f.uri, f.name)))?.uri ?? ''
      const integrate = !!attached && command.productMode === 'integrate'
      const quality = command.integrateQuality ?? 'hd'
      let baseBackground = command.reuse && !attached
        ? (lastBannerRef.current?.background ?? '')
        : ''

      if (integrate) {
        // Зафиксированный рецепт: локально вырезаем товар, модель сама рисует
        // его в сцене. Отдельный фон не генерируется, пиксели не вклеиваются.
        if (typeof api.bannerCutProduct !== 'function') {
          fail('Перезапусти приложение: вырезка товара ещё не подключена.')
          return
        }
        upsertMediaEntry(sessionId, { ...pending, content: 'Вырезаю товар…' })
        const cut = await api.bannerCutProduct({ product: attached })
        if (!cut.ok || !cut.dataUrl) {
          fail(`Не удалось вырезать товар: ${cut.error ?? 'ошибка вырезки'}`)
          return
        }
        upsertMediaEntry(sessionId, {
          ...pending,
          content: `Вписываю товар в сцену (${BANNER_INTEGRATE_QUALITIES[quality].label})…`
        })
        const generated = await api.mediaImageGenerate({
          model: BANNER_INTEGRATE_MODEL,
          prompt: bannerIntegratePrompt(command),
          image: cut.dataUrl,
          size: BANNER_INTEGRATE_QUALITIES[quality].size,
          n: 1
        })
        if (!generated.ok || !generated.images?.length) {
          fail(`Не удалось вписать товар: ${generated.error ?? 'провайдер не вернул результат'}`)
          return
        }
        baseBackground = generated.images[0] ?? ''
      } else if (!baseBackground) {
        const generated = await api.mediaImageGenerate({
          model: command.model,
          prompt: attached
            ? bannerPhotoPrompt(command)
            : bannerBackgroundPrompt(
                command.backgroundPrompt,
                command.size,
                command.text ?? lastBannerRef.current?.text
              ),
          size: bannerImageSize(command.size),
          n: 1
        })
        if (!generated.ok || !generated.images?.length) {
          fail(`Не удалось нарисовать фон: ${generated.error ?? 'провайдер не вернул результат'}`)
          return
        }
        baseBackground = generated.images[0] ?? ''
      }

      const previous = lastBannerRef.current
      const text = command.text ?? previous?.text ?? BANNER_DEFAULT_TEXT.text
      const legal = command.legal ?? previous?.legal ?? BANNER_DEFAULT_TEXT.legal
      const layout = command.layout ?? previous?.layout
      /** Размер задаёт пользователь — собирается ровно один баннер нужного размера. */
      const sizes: BannerSize[] = [command.size]

      const attachments: SessionAttachment[] = []
      let savedBackground = baseBackground
      let inpaintBackground = baseBackground

      // Два других режима с фото: маска + вклейка пикселей или локальное
      // наложение. Один проход на размере, кратном 16 для модели редактирования.
      if (attached && !integrate) {
        const dims = parseBannerSize(command.size) ?? { width: 1920, height: 630 }
        const centerX = Math.round(dims.width / 2)
        const centerY = Math.round(dims.height / 2)
        if (command.productMode === 'local') {
          if (typeof api.bannerPlaceProduct !== 'function') {
            fail('Перезапусти приложение: наложение товара ещё не подключено.')
            return
          }
          upsertMediaEntry(sessionId, { ...pending, content: 'Накладываю товар…' })
          const placed = await api.bannerPlaceProduct({
            background: baseBackground,
            product: attached,
            size: command.size,
            centerX,
            centerY
          })
          if (!placed.ok || !placed.dataUrl) {
            fail(`Не удалось наложить товар: ${placed.error ?? 'ошибка наложения'}`)
            return
          }
          inpaintBackground = placed.dataUrl
          savedBackground = placed.dataUrl
        } else {
          if (typeof api.bannerInpaint !== 'function') {
            fail('Перезапусти приложение: inpainting ещё не подключён.')
            return
          }
          upsertMediaEntry(sessionId, { ...pending, content: 'Подстраиваю ткань под товар…' })
          const inpainted = await api.bannerInpaint({
            background: baseBackground,
            product: attached,
            size: command.size,
            prompt: bannerInpaintPrompt(command),
            centerX,
            centerY
          })
          if (!inpainted.ok || !inpainted.dataUrl) {
            fail(`Не удалось подстроить фон: ${inpainted.error ?? 'ошибка inpainting'}`)
            return
          }
          inpaintBackground = inpainted.dataUrl
          savedBackground = inpainted.dataUrl
        }
      }

      for (let i = 0; i < sizes.length; i += 1) {
        const size = sizes[i] as BannerSize
        const config = {
          background: inpaintBackground,
          size,
          text,
          renderText: integrate,
          legal,
          layout
        }
        const result = await api.bannerCompose(config)
        if (!result.ok || !result.dataUrl) {
          fail(`Не удалось собрать баннер ${size}: ${result.error ?? 'ошибка конвейера'}`)
          return
        }
        const saved = await api.mediaSave({
          dataUrl: result.dataUrl,
          name: `баннер-${size}.png`,
          projectPath: activeProject?.path
        }).catch(() => null)
        attachments.push({
          uri: result.dataUrl,
          name: `баннер-${size}.png`,
          ...(saved?.ok && saved.path ? { path: saved.path } : {})
        })
      }
      lastBannerRef.current = { background: savedBackground, text, legal, layout }
      upsertMediaEntry(sessionId, {
        ...pending,
        mediaPending: false,
        content: sizes.length === 2
          ? 'Готово — большой баннер 1920×630 и квадратный 1000×1000. Тексты верстаны кодом, пересборка бесплатна.'
          : `Готово — баннер ${command.size}. Тексты верстаны кодом, пересборка бесплатна.`,
        attachments
      })
    } catch (err) {
      fail(`Ошибка баннера: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      balanceRefreshRef.current()
    }
  }

  useEffect(() => () => {
    for (const taskId of Object.keys(mediaPollRef.current)) stopVideoPoll(taskId)
  }, [])

  const sendMessage = async (
    sessionId: string,
    content: string,
    files: SessionAttachment[],
    localKey: string
  ): Promise<void> => {
    // «В очереди» снимаем, но оставляем «отвечаю…» до прихода ответа.
    setChat((prev) =>
      prev.map((e) =>
        e.key === localKey ? { ...e, queued: false, awaitingReply: true } : e
      )
    )
    replyTargetRef.current[sessionId] = localKey
    replyEpochRef.current[sessionId] = (replyEpochRef.current[sessionId] ?? 0) + 1
    busyBySessionRef.current[sessionId] = true
    setSessionBusy((prev) => ({ ...prev, [sessionId]: true }))
    try {
      await applyAutoModel(sessionId, content, files.length)
      await api.sessionSend(sessionId, content, files)
    } catch (err) {
      clearReplyTarget(sessionId)
      appendSystemNotice(
        setChat,
        'err',
        `Ошибка отправки: ${err instanceof Error ? err.message : String(err)}`
      )
      delete busyBySessionRef.current[sessionId]
      setSessionBusy((prev) => {
        const next = { ...prev }
        delete next[sessionId]
        return next
      })
      setSessionAnswered((prev) =>
        prev[sessionId] === true ? prev : { ...prev, [sessionId]: true }
      )
      const waiter = idleWaitersRef.current.get(sessionId)
      idleWaitersRef.current.delete(sessionId)
      waiter?.()
      drainRef.current(sessionId)
    }
  }

  const send = async (): Promise<void> => {
    if (!activeId) return
    const content = draft
    const files = attachments
    if (!content.trim() && files.length === 0) return

    // Показать уже готовый файл из папки «Медиа» — без генерации и без списания.
    const showFile = /^\/(файл|показать|file)\s+(\S+)$/i.exec(content.trim())
    if (showFile) {
      const name = showFile[2] ?? ''
      clearDraft()
      try {
        const uri = await api.mediaLoad({ path: name, projectPath: activeProject?.path })
        upsertMediaEntry(activeId, {
          key: makeLocalKey(),
          role: 'assistant',
          content: `Готовый файл «${name}» из папки «Медиа».`,
          ts: Date.now(),
          attachments: [{ uri, name }]
        })
      } catch (err) {
        appendSystemNotice(
          setChat,
          'err',
          `Не удалось открыть файл: ${err instanceof Error ? err.message : String(err)}`
        )
      }
      return
    }

    // PRO: команды остаются для тех, кто любит клавиатуру; кнопки — в шапке чата.
    const modelCommand = parseModelCommand(content, settings.provider)
    if (modelCommand) {
      clearDraft()
      if (modelCommand.kind === 'help') {
        appendSystemNotice(
          setChat,
          'media',
          modelCommandHelp(sessionModels[activeId] ?? settings.model)
        )
        return
      }
      const model = modelCommand.kind === 'provider'
        ? defaultModelForProvider(modelCommand.provider)
        : modelCommand.model
      await switchModel(modelCommand.provider, model)
      return
    }

    // Баннер собирается прямо в чате: /баннер 1920x630 … / /баннер 1000x1000
    const bannerCommand = parseBannerCommand(content)
    if (bannerCommand) {
      const hasPhoto = files.some((f) => isImageMime(attachmentMime(f.uri, f.name)))
      const cost = !hasPhoto
        ? bannerCommand.cost
        : bannerCommand.productMode === 'integrate'
          ? bannerIntegrateCost(bannerCommand.integrateQuality ?? 'hd')
          : bannerCommand.productMode === 'local'
            ? bannerCommand.cost
            : bannerWithPhotoCost()
      if (cost > 0) {
        const account = await api.accountStatus().catch(() => ({ state: 'signed-out' as const }))
        if ((!settings.vipMode || !isSuperAdmin) && account.state !== 'signed-in') {
          appendSystemNotice(
            setChat,
            'media',
            'Для генерации фона войди в аккаунт Milutti — кнопка «Войти» внизу сайдбара.'
          )
          return
        }
        setBannerConfirm({
          sessionId: activeId,
          command: bannerCommand,
          source: content.trim(),
          hasPhoto,
          files
        })
        clearDraft()
        return
      }
      if (!lastBannerRef.current) {
        appendSystemNotice(setChat, 'media', BANNER_COMMAND_HELP)
        clearDraft()
        return
      }
      clearDraft()
      void executeBannerCommand(activeId, bannerCommand, content.trim(), files)
      return
    }

    // Команды генерации медиа не уходят в движок — результат появляется в чате.
    const command = parseMediaCommand(content)
    if (command) {
      if (!command.prompt) {
        appendSystemNotice(setChat, 'media', MEDIA_COMMAND_HELP)
        clearDraft()
        return
      }
      const account = await api.accountStatus().catch(() => ({ state: 'signed-out' as const }))
      if ((!settings.vipMode || !isSuperAdmin) && account.state !== 'signed-in') {
        appendSystemNotice(
          setChat,
          'media',
          'Для генерации войди в аккаунт Milutti — кнопка «Войти» внизу сайдбара.'
        )
        return
      }
      setMediaConfirm({ sessionId: activeId, command, source: content.trim(), files })
      return
    }

    // Вариант А: без аккаунта Milutti обычный режим не отправляет сообщения —
    // иначе встроенный CLI ответил бы бесплатной моделью мимо биллинга.
    const proOwner = settings.vipMode && isSuperAdmin
    const hasOwnKey = Boolean((settings.apiKeys.proxyapi ?? '').trim())
    if (!proOwner && !hasOwnKey) {
      const account = await api.accountStatus().catch(() => ({ state: 'signed-out' as const }))
      if (account.state !== 'signed-in') {
        appendSystemNotice(
          setChat,
          'media',
          'Войди в аккаунт Milutti, чтобы начать чат — кнопка «Войти» внизу сайдбара.'
        )
        return
      }
    }

    const key = makeLocalKey()
    if (busyBySessionRef.current[activeId]) {
      // #6: сообщение остаётся видимым в ленте с пометкой «в очереди».
      pendingRef.current = [
        ...pendingRef.current,
        { sessionId: activeId, content, files, localKey: key }
      ]
      setPendingQueue(pendingRef.current)
      appendLocalMessage(content, files, key, true)
      clearDraft()
      return
    }
    clearDraft()
    appendLocalMessage(content, files, key, false)
    await sendMessage(activeId, content, files, key)
  }

  const applyAutoModel = async (
    sessionId: string,
    content: string,
    fileCount: number
  ): Promise<void> => {
    // В PRO модель выбирает владелец вручную — авто не перезаписывает её.
    if (settings.vipMode && isSuperAdmin) return
    const { score } = assessComplexity(content, fileCount)
    const target = chooseAutoModel(settings, billing, score)
    if (!target) return
    const current = sessionModels[sessionId] ?? settings.model
    if (current === target) return
    try {
      await api.sessionModelSet(sessionId, target)
      setSessionModels((m) => ({ ...m, [sessionId]: target }))
    } catch {
      /* оставляем текущую модель, если переключение не удалось */
    }
  }

  const drainQueue = async (sessionId?: string): Promise<void> => {
    if (sendingRef.current) return
    const idx = sessionId
      ? pendingRef.current.findIndex((p) => p.sessionId === sessionId)
      : pendingRef.current.findIndex((p) => !busyBySessionRef.current[p.sessionId])
    if (idx < 0) return
    const next = pendingRef.current[idx]
    sendingRef.current = true
    pendingRef.current = pendingRef.current.filter((_, i) => i !== idx)
    setPendingQueue(pendingRef.current)
    try {
      await sendMessage(next.sessionId, next.content, next.files, next.localKey)
    } finally {
      sendingRef.current = false
      // Очередь другой сессии, которая уже свободна, может идти параллельно.
      const nextIdle = pendingRef.current.find((p) => !busyBySessionRef.current[p.sessionId])
      if (nextIdle) queueMicrotask(() => drainRef.current(nextIdle.sessionId))
    }
  }
  drainRef.current = drainQueue

  const waitForIdle = (sessionId: string, timeoutMs = 8000): Promise<void> => {
    if (!busyBySessionRef.current[sessionId]) return Promise.resolve()
    return new Promise((resolve) => {
      let done = false
      const finish = (): void => {
        if (done) return
        done = true
        clearTimeout(timer)
        idleWaitersRef.current.delete(sessionId)
        resolve()
      }
      const timer = setTimeout(finish, timeoutMs)
      idleWaitersRef.current.set(sessionId, finish)
    })
  }

  // Дополнение к текущему вопросу: прерываем генерацию и сразу отправляем
  // новый текст — модель видит и первый вопрос, и уточнение в истории.
  const interruptAndSend = async (): Promise<void> => {
    if (!activeId) return
    const content = draft
    const files = attachments
    if (!content.trim() && files.length === 0) return
    const sid = activeId
    const key = makeLocalKey()
    clearDraft()
    appendLocalMessage(content, files, key, false)
    interruptedEpochRef.current[sid] = replyEpochRef.current[sid] ?? 0
    try {
      await api.sessionInterrupt(sid)
    } catch {
      /* сессия уже завершилась */
    }
    await waitForIdle(sid)
    await sendMessage(sid, content, files, key)
  }

  const interrupt = async (): Promise<void> => {
    if (!activeId) return
    interruptedEpochRef.current[activeId] = replyEpochRef.current[activeId] ?? 0
    try {
      await api.sessionInterrupt(activeId)
    } catch {
      /* сессия могла уже завершиться */
    }
  }

  const stopMic = (): void => {
    micRecorderRef.current = null
    micChunksRef.current = []
    micStreamRef.current?.getTracks().forEach((t) => t.stop())
    micStreamRef.current = null
  }

  const transcribeAndInsert = async (blob: Blob): Promise<void> => {
    setMicState('transcribing')
    try {
      const buf = await blob.arrayBuffer()
      const res = await api.speechTranscribe({ data: buf, mime: blob.type || 'audio/webm' })
      const text = res.text
      if (!text) {
        appendSystemNotice(setChat, 'mic', 'Речь не распознана — попробуйте ещё раз.')
        return
      }
      setDraft((prev) => (prev ? `${prev} ${text}` : text))
      draftRef.current?.focus()
    } catch (err) {
      appendSystemNotice(
        setChat,
        'mic',
        `Голосовой ввод: ${err instanceof Error ? err.message : String(err)}`
      )
    } finally {
      setMicState('idle')
    }
  }

  const toggleMic = async (): Promise<void> => {
    if (micState === 'recording') {
      const rec = micRecorderRef.current
      if (rec && rec.state !== 'inactive') rec.stop()
      return
    }
    if (micState !== 'idle') return
    if (!window.navigator.mediaDevices?.getUserMedia) {
      appendSystemNotice(setChat, 'mic', 'Микрофон недоступен в этом окружении.')
      return
    }
    try {
      const stream = await window.navigator.mediaDevices.getUserMedia({ audio: true })
      micStreamRef.current = stream
      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
      const mime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      micChunksRef.current = []
      rec.ondataavailable = (e): void => {
        if (e.data.size > 0) micChunksRef.current.push(e.data)
      }
      rec.onstop = (): void => {
        const blob = new Blob(micChunksRef.current, { type: rec.mimeType || 'audio/webm' })
        stopMic()
        void transcribeAndInsert(blob)
      }
      rec.onerror = (): void => {
        stopMic()
        setMicState('idle')
        appendSystemNotice(setChat, 'mic', 'Ошибка записи с микрофона.')
      }
      micRecorderRef.current = rec
      rec.start()
      setMicState('recording')
    } catch (err) {
      stopMic()
      setMicState('idle')
      appendSystemNotice(
        setChat,
        'mic',
        `Не удалось получить доступ к микрофону: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  const running = engine?.state === 'running'
  // Занятость активной сессии — остальные чаты продолжают работать.
  const activeBusy = activeId ? sessionBusy[activeId] === true : false

  const chatSearchNorm = chatSearch.trim().toLowerCase()
  // Порядок из localStorage накладывается на список от движка: новые чаты,
  // которых ещё нет в сохранённом порядке, поднимаются наверх.
  const orderedProjects = applySavedOrder(projects, recallOrder(PROJECT_ORDER_KEY))
  const orderedSessions = applySavedOrder(
    sessions,
    recallOrder(chatOrderKey(activeProject?.id ?? null))
  )
  const filteredSessions = chatSearchNorm
    ? orderedSessions.filter((s) => String(s.title ?? '').toLowerCase().includes(chatSearchNorm))
    : orderedSessions

  const finishDrag = (): void => {
    setDragItem(null)
    setDropHint(null)
  }

  const startDrag = (
    e: DragEvent<HTMLDivElement>,
    kind: 'project' | 'chat',
    id: string
  ): void => {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', `${kind}:${id}`)
    setDragItem({ kind, id })
  }

  const dragOverRow = (
    e: DragEvent<HTMLDivElement>,
    kind: 'project' | 'chat',
    id: string
  ): void => {
    if (!dragItem || dragItem.kind !== kind || dragItem.id === id) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    const rect = e.currentTarget.getBoundingClientRect()
    const after = e.clientY > rect.top + rect.height / 2
    if (dropHint?.kind === kind && dropHint.id === id && dropHint.after === after) return
    setDropHint({ kind, id, after })
  }

  const dragOverList = (e: DragEvent<HTMLDivElement>, kind: 'project' | 'chat'): void => {
    if (!dragItem || dragItem.kind !== kind) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dropHint) setDropHint(null)
  }

  const saveOrder = (kind: 'project' | 'chat', ids: string[]): void => {
    rememberOrder(
      kind === 'project' ? PROJECT_ORDER_KEY : chatOrderKey(activeProject?.id ?? null),
      ids
    )
  }

  const dropOnRow = (
    e: DragEvent<HTMLDivElement>,
    kind: 'project' | 'chat',
    targetId: string
  ): void => {
    e.preventDefault()
    e.stopPropagation()
    const source = dragItem
    finishDrag()
    if (!source || source.kind !== kind || source.id === targetId) return
    if (kind === 'chat' && chatSearchNorm) return
    const rect = e.currentTarget.getBoundingClientRect()
    const after = e.clientY > rect.top + rect.height / 2
    if (kind === 'project') {
      const next = moveItem(orderedProjects, source.id, targetId, after)
      if (next === orderedProjects) return
      setProjects(next)
      saveOrder('project', next.map((item) => item.id))
    } else {
      const next = moveItem(orderedSessions, source.id, targetId, after)
      if (next === orderedSessions) return
      setSessions(next)
      saveOrder('chat', next.map((item) => item.id))
    }
  }

  const dropOnList = (e: DragEvent<HTMLDivElement>, kind: 'project' | 'chat'): void => {
    if (!dragItem || dragItem.kind !== kind) return
    e.preventDefault()
    const source = dragItem
    finishDrag()
    if (kind === 'chat' && chatSearchNorm) return
    if (kind === 'project') {
      const next = appendItem(orderedProjects, source.id)
      if (next === orderedProjects) return
      setProjects(next)
      saveOrder('project', next.map((item) => item.id))
    } else {
      const next = appendItem(orderedSessions, source.id)
      if (next === orderedSessions) return
      setSessions(next)
      saveOrder('chat', next.map((item) => item.id))
    }
  }

  /** Выгружает текущую переписку в файл Markdown. */
  const exportChat = (): void => {
    const title = activeSession?.title ?? 'Чат MILUTTI'
    const lines: string[] = [`# ${title}`, '']
    for (const entry of chat) {
      if (entry.role === 'system') continue
      const who = entry.role === 'user' ? 'Вы' : 'MILUTTI'
      const time = new Date(entry.ts).toLocaleString('ru-RU')
      lines.push(`### ${who} · ${time}`, '', entry.content, '')
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title.replace(/[^\w\u0400-\u04FF-]+/g, '_') || 'chat'}.md`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const browserNavBtn: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 30,
    height: 30,
    borderRadius: 8,
    border: `1px solid ${c.border}`,
    background: c.inputBg,
    color: c.text,
    fontSize: 16,
    cursor: 'pointer',
    flexShrink: 0
  }
  const stateLabels: Record<string, string> = {
    stopped: 'Движок остановлен',
    starting: 'Движок запускается…',
    running: 'Движок запущен',
    stopping: 'Движок останавливается…',
    error: 'Ошибка движка'
  }
  const activeSession = sessions.find((s) => s.id === activeId) ?? null
  // Шапка должна показывать реальную модель сессии: провайдер выводим из неё,
  // а не из настроек, иначе получается «OpenCode + tencent/hy4-flash» и списания.
  const headerModel = sessionModels[activeId ?? ''] ?? settings.model
  const headerProvider = modelProvider(headerModel) ?? settings.provider
  const engineStatusText = running
    ? `Движок запущен · порт ${engine?.port ?? '?'}`
    : engine
      ? stateLabels[engine.state] ?? `Состояние: ${engine.state}`
      : 'Движок не запущен'
  // В шапке чата нужны кнопки перехода в «Медиа» и браузер; без приведения
  // TypeScript сужает view здесь до 'chat' | 'browser'.
  const headerView: string = view

  return (
    <div style={{ display: 'flex', height: '100vh', background: c.bg, color: c.text, fontFamily: view === 'settings' ? settingsDraft.fontFamily : settings.fontFamily, fontSize: view === 'settings' ? settingsDraft.fontSize : settings.fontSize, overflow: 'hidden' }}>
      <aside
        style={{
          width: sidebarWidth,
          flexShrink: 0,
          position: 'relative',
          background: c.sidebarBg,
          borderRight: `1px solid ${c.border}`,
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        <div style={{ padding: '16px 16px 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src={logoUrl} alt="MILUTTI" height={18} style={{ display: 'block', flexShrink: 0, width: 'auto' }} />
          <span style={{ fontSize: 18, fontWeight: 700, lineHeight: 1 }}>
            MILUTTI<span style={{ fontSize: 10, verticalAlign: 'super' }}>®</span>
          </span>
        </div>

        <button
          onClick={() => {
            void createSession()
          }}
          disabled={!running}
          style={{ ...navItemBase, color: c.text, opacity: running ? 1 : 0.5 }}
        >
          <span style={{ color: c.textSecondary, display: 'flex' }}>
            <IconPencil />
          </span>
          Новый чат
        </button>

        <div style={{ flex: '1 1 50%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px 6px',
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: c.textSecondary
          }}
        >
          ПРОЕКТЫ
          <button
            onClick={() => {
              void addProject()
            }}
            title="Добавить папку проекта"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              borderRadius: 6,
              border: 'none',
              background: 'transparent',
              color: c.textSecondary,
              cursor: 'pointer'
            }}
          >
            <IconPlus />
          </button>
        </div>

        <div
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: 6 }}
          onDragOver={(e) => dragOverList(e, 'project')}
          onDrop={(e) => dropOnList(e, 'project')}
        >
          {projects.length === 0 && (
            <div style={{ padding: '2px 16px 6px', fontSize: 12.5, color: c.textSecondary }}>
              Папок ещё нет — добавьте через «+»
            </div>
          )}
          {projects.map((p) => {
            const selected = activeProject?.id === p.id
            const pBusy = Object.keys(sessionBusy).some(
              (sid) => sessionBusy[sid] && sessionProject[sid] === p.id
            )
            const pAnswered =
              !pBusy &&
              Object.keys(sessionProject).some(
                (sid) => sessionProject[sid] === p.id && sessionAnswered[sid] === true
              )
            return (
              <div
                key={p.id}
                draggable
                title="Перетащите, чтобы изменить порядок"
                onDragStart={(e) => startDrag(e, 'project', p.id)}
                onDragOver={(e) => dragOverRow(e, 'project', p.id)}
                onDrop={(e) => dropOnRow(e, 'project', p.id)}
                onDragEnd={finishDrag}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  width: 'calc(100% - 16px)',
                  margin: '0 8px',
                  borderRadius: 8,
                  background: selected ? c.selected : 'transparent',
                  opacity: dragItem?.kind === 'project' && dragItem.id === p.id ? 0.45 : 1,
                  boxShadow: dropHint?.kind === 'project' && dropHint.id === p.id
                    ? `inset 0 ${dropHint.after ? '-2px' : '2px'} 0 ${c.accent}`
                    : undefined,
                  cursor: 'grab'
                }}
                onMouseEnter={(e) => {
                  if (!selected) e.currentTarget.style.background = c.hover
                }}
                onMouseLeave={(e) => {
                  if (!selected) e.currentTarget.style.background = 'transparent'
                }}
              >
                <button
                  onClick={() => selectProject(p)}
                  title={p.path}
                  style={{ ...navItemBase, flex: 1, color: c.text, fontWeight: selected ? 600 : 400, minWidth: 0 }}
                >
                  <span style={{ color: c.textSecondary, display: 'flex', flexShrink: 0, width: 15, justifyContent: 'center' }}>
                    {pBusy ? (
                      <BusyIcon c={c} />
                    ) : pAnswered ? (
                      <AnsweredIcon c={c} />
                    ) : (
                      <IconFolder />
                    )}
                  </span>
                  {renaming?.kind === 'project' && renaming.id === p.id ? (
                    renderRenameInput('project', p.id)
                  ) : (
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                  )}
                </button>
                <button
                  onClick={() => {
                    void renameProject(p)
                  }}
                  title="Переименовать проект"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: c.textSecondary,
                    cursor: 'pointer',
                    padding: '4px 6px',
                    display: 'flex',
                    flexShrink: 0
                  }}
                >
                  <IconPencilSmall />
                </button>
                <button
                  onClick={() => {
                    void removeProject(p.id)
                  }}
                  title="Убрать проект из списка"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: c.textSecondary,
                    fontSize: 14,
                    cursor: 'pointer',
                    padding: '4px 8px 4px 2px',
                    flexShrink: 0
                  }}
                >
                  ×
                </button>
              </div>
            )
          })}
        </div>
        </div>

        <div style={{ flex: '1 1 50%', minHeight: 0, display: 'flex', flexDirection: 'column', borderTop: `1px solid ${c.border}` }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px 6px',
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: c.textSecondary
          }}
        >
          ЧАТЫ{activeProject ? ` · ${activeProject.name}` : ''}
          <button
            onClick={() => {
              void createSession()
            }}
            disabled={!running}
            title="Новый чат"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              borderRadius: 6,
              border: 'none',
              background: 'transparent',
              color: c.textSecondary,
              cursor: running ? 'pointer' : 'default'
            }}
          >
            <IconPlus />
          </button>
        </div>

        <div style={{ padding: '0 8px 8px' }}>
          <input
            value={chatSearch}
            onChange={(e) => setChatSearch(e.target.value)}
            placeholder="Поиск по чатам…"
            spellCheck={false}
            style={{
              width: 'calc(100% - 4px)',
              margin: '0 2px',
              boxSizing: 'border-box',
              border: `1px solid ${c.border}`,
              borderRadius: 8,
              background: c.inputBg,
              color: c.text,
              fontSize: 12.5,
              fontFamily: 'inherit',
              padding: '6px 10px',
              outline: 'none'
            }}
          />
        </div>

        <div
          style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}
          onDragOver={(e) => dragOverList(e, 'chat')}
          onDrop={(e) => dropOnList(e, 'chat')}
        >
          {filteredSessions.length === 0 && (
            <div style={{ padding: '6px 16px', fontSize: 12.5, color: c.textSecondary }}>
              {chatSearchNorm ? 'Ничего не найдено' : running ? 'Чатов пока нет' : 'Движок запускается…'}
            </div>
          )}
          {filteredSessions.map((s) => {
            const selected = s.id === activeId
            const sBusy = sessionBusy[s.id] === true
            const sAnswered = !sBusy && sessionAnswered[s.id] === true
            return (
              <div
                key={s.id}
                draggable={!chatSearchNorm}
                title={chatSearchNorm ? undefined : 'Перетащите, чтобы изменить порядок'}
                onDragStart={(e) => startDrag(e, 'chat', s.id)}
                onDragOver={(e) => dragOverRow(e, 'chat', s.id)}
                onDrop={(e) => dropOnRow(e, 'chat', s.id)}
                onDragEnd={finishDrag}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  width: 'calc(100% - 16px)',
                  margin: '0 8px',
                  borderRadius: 8,
                  background: selected ? c.selected : 'transparent',
                  opacity: dragItem?.kind === 'chat' && dragItem.id === s.id ? 0.45 : 1,
                  boxShadow: dropHint?.kind === 'chat' && dropHint.id === s.id
                    ? `inset 0 ${dropHint.after ? '-2px' : '2px'} 0 ${c.accent}`
                    : undefined,
                  cursor: 'grab'
                }}
                onMouseEnter={(e) => {
                  if (!selected) e.currentTarget.style.background = c.hover
                }}
                onMouseLeave={(e) => {
                  if (!selected) e.currentTarget.style.background = 'transparent'
                }}
              >
                <button
                  onClick={() => {
                    void selectChat(s.id)
                  }}
                  style={{ ...navItemBase, flex: 1, color: c.text, fontWeight: selected ? 600 : 400, minWidth: 0 }}
                >
                  <span style={{ color: c.textSecondary, display: 'flex', flexShrink: 0, width: 15, justifyContent: 'center' }}>
                    {sBusy ? (
                      <BusyIcon c={c} />
                    ) : sAnswered ? (
                      <AnsweredIcon c={c} />
                    ) : (
                      <IconChat />
                    )}
                  </span>
                  {renaming?.kind === 'chat' && renaming.id === s.id ? (
                    renderRenameInput('chat', s.id)
                  ) : (
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
                  )}
                </button>
                {formatRelativeTime(s.updatedAt, now) && (
                  <span
                    style={{
                      flexShrink: 0,
                      fontSize: 11,
                      color: c.textSecondary,
                      whiteSpace: 'nowrap',
                      padding: '0 2px'
                    }}
                  >
                    {formatRelativeTime(s.updatedAt, now)}
                  </span>
                )}
                <button
                  onClick={() => {
                    void renameChat(s.id, s.title)
                  }}
                  title="Переименовать чат"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: c.textSecondary,
                    cursor: 'pointer',
                    padding: '4px 6px',
                    display: 'flex',
                    flexShrink: 0
                  }}
                >
                  <IconPencilSmall />
                </button>
                <button
                  onClick={() => {
                    void deleteChat(s.id)
                  }}
                  title="Удалить чат"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: c.textSecondary,
                    fontSize: 14,
                    cursor: 'pointer',
                    padding: '4px 8px 4px 2px',
                    flexShrink: 0
                  }}
                >
                  ×
                </button>
              </div>
            )
          })}
        </div>
        </div>

        <div style={{ borderTop: `1px solid ${c.border}`, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <AccountPanel
              api={api}
              palette={c}
              balance={balance}
              onBalanceRefresh={() => balanceRefreshRef.current()}
              fallbackText={status || engineStatusText}
            />
            <button
              onClick={() => setView(view === 'settings' ? 'chat' : 'settings')}
              title="Настройки"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 8,
                border: `1px solid ${view === 'settings' ? c.accent : c.border}`,
                background: 'transparent',
                color: view === 'settings' ? c.accent : c.textSecondary,
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <IconSettings />
            </button>
          </div>
        </div>
        <div
          role="separator"
          aria-orientation="vertical"
          title="Потяните, чтобы изменить ширину панели"
          onPointerDown={startSidebarResize}
          style={{
            position: 'absolute',
            top: 0,
            right: -3,
            width: 7,
            height: '100%',
            cursor: 'col-resize',
            zIndex: 5
          }}
        />
      </aside>

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {update.state !== 'idle' &&
          update.state !== 'checking' &&
          update.state !== 'not-available' && (
            <UpdateBanner
              status={update}
              dismissed={updateDismissed}
              palette={c}
              onDismiss={() => setUpdateDismissed(true)}
              onDownload={() => {
                void api.updateDownload()
              }}
              onInstall={() => {
                void api.updateInstall()
              }}
            />
          )}
        {view === 'settings' ? (
          <SettingsView
            c={c}
            api={api}
            fontOptions={fontOptions}
            draft={settingsDraft}
            saved={settings}
            busy={settingsBusy}
            notice={settingsNotice}
            engineState={engine?.state ?? 'stopped'}
            isSuperAdmin={isSuperAdmin}
            onTestSound={() => {
              playAnswerSound(() => {
                void api.soundPlay().catch(() => {})
              })
            }}
            onDraftChange={setSettingsDraft}
            onPickProvider={pickProvider}
            onModelsFetch={async (provider, key) => {
              const res = await api.modelsFetch(provider, key)
              if (!res.ok) throw new Error(res.error ?? 'Не удалось загрузить модели')
              return res.models
            }}
            onSave={() => {
              void saveSettings()
            }}
            onNoticeClear={resetSettingsNotice}
            onBack={() => setView('chat')}
          />
        ) : view === 'media' ? (
          <MediaView
            api={api}
            palette={c}
            projectPath={activeProject?.path}
            onLogin={() => {
              void api.accountLoginStart().catch(() => {})
            }}
            onBack={() => setView('chat')}
            onResult={(attachments, caption) => {
              const id = activeIdRef.current
              if (!id) return
              upsertMediaEntry(id, {
                key: makeLocalKey(),
                role: 'assistant',
                content: caption,
                ts: Date.now(),
                attachments
              })
            }}
          />
        ) : (
          <>
        <header
          style={{
            height: 52,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 20px',
            borderBottom: `1px solid ${c.border}`
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {activeSession?.title ?? 'Новый чат'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {settings.vipMode && isSuperAdmin && (
              <span title="Прямая работа с провайдерами, без списаний Milutti" style={{
                fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 8,
                border: `1px solid ${c.accent}`, color: c.accent
              }}>PRO</span>
            )}
            {settings.vipMode && isSuperAdmin && (
              <ChatModelControls
                c={c}
                provider={headerProvider}
                model={headerModel}
                apiKeys={settings.apiKeys}
                onProviderChange={(next) => {
                  void switchModel(next, defaultModelForProvider(next))
                }}
                onModelChange={(next) => {
                  void switchModel(modelProvider(next) ?? settings.provider, next)
                }}
                onFetchModels={async (provider, key) => {
                  const res = await api.modelsFetch(provider, key)
                  if (!res.ok) throw new Error(res.error ?? 'Не удалось загрузить модели')
                  return res.models
                }}
              />
            )}
            <button
              onClick={() => setView(headerView === 'media' ? 'chat' : 'media')}
              title="Генерация картинок и видео"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 8,
                border: `1px solid ${headerView === 'media' ? c.accent : c.border}`,
                background: 'transparent',
                color: headerView === 'media' ? c.accent : c.textSecondary,
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <IconImage />
            </button>
            <button
              onClick={() => setView(headerView === 'browser' ? 'chat' : 'browser')}
              title="Встроенный браузер"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 8,
                border: `1px solid ${headerView === 'browser' ? c.accent : c.border}`,
                background: 'transparent',
                color: headerView === 'browser' ? c.accent : c.textSecondary,
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <IconGlobe />
            </button>
            <button
              onClick={exportChat}
              disabled={!activeId || chat.length === 0}
              title="Экспорт чата в Markdown"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 8,
                border: `1px solid ${c.border}`,
                background: 'transparent',
                color: activeId && chat.length > 0 ? c.textSecondary : c.disabledIcon,
                cursor: activeId && chat.length > 0 ? 'pointer' : 'default'
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </button>
            <button
              onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark', true)}
              title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 8,
                border: `1px solid ${c.border}`,
                background: 'transparent',
                color: c.textSecondary,
                cursor: 'pointer'
              }}
            >
              {theme === 'dark' ? <IconSun /> : <IconMoon />}
            </button>
          </div>
        </header>

        <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
          <div
            ref={chatScrollRef}
            onScroll={handleChatScroll}
            onCopy={(e) => {
              // Пишем буфер через IPC: на macOS системный ⌘C в ленте чата
              // иногда не доходит до clipboard, хотя выделение есть.
              const text = window.getSelection()?.toString() ?? ''
              if (!text) return
              e.preventDefault()
              void api.clipboardWrite(text).catch(() => {
                // Если IPC недоступен — оставляем системное копирование.
                e.clipboardData?.setData('text/plain', text)
              })
            }}
            style={{ height: '100%', overflowY: 'auto' }}
          >
          <div style={{ maxWidth: 860, margin: '0 auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {chat.length === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: 120, gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>{activeSession ? 'Начните беседу' : 'Выберите сессию слева'}</span>
                <span style={{ fontSize: 13, color: c.textSecondary }}>
                  {activeSession ? 'Напишите сообщение ассистенту ниже' : 'Или создайте новую через «Новый чат»'}
                </span>
              </div>
            )}
            {chat.map((entry) => {
              const timeLine = (
                <div
                  style={{
                    fontSize: 11,
                    color: c.textSecondary,
                    marginTop: 4,
                    userSelect: 'none'
                  }}
                >
                  {formatMessageTime(entry.ts)}
                </div>
              )
              if (entry.role === 'user') {
                return (
                  <div
                    key={entry.key}
                    id={`msg-${entry.key}`}
                    style={{ display: 'flex', justifyContent: 'flex-end' }}
                  >
                    <div
                      style={{
                        maxWidth: '72%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-end'
                      }}
                    >
                      <div
                        style={{
                          background: c.userBubble,
                          borderRadius: 14,
                          padding: '10px 14px',
                          fontSize: 14,
                          lineHeight: 1.55,
                          whiteSpace: 'pre-wrap',
                          maxWidth: '100%'
                        }}
                      >
                        {entry.attachments && entry.attachments.length > 0 && (
                          <AttachmentStrip attachments={entry.attachments} c={c} />
                        )}
                        <RichText text={entry.content || '…'} onOpenUrl={openInBrowser} linkColor={c.accent} api={api} palette={c} />
                      </div>
                      {entry.queued && (
                        <span
                          style={{
                            fontSize: 11,
                            color: c.accent,
                            border: `1px solid ${c.accent}`,
                            borderRadius: 6,
                            padding: '1px 6px',
                            marginTop: 4
                          }}
                        >
                          в очереди
                        </span>
                      )}
                      {entry.awaitingReply && (
                        <span
                          style={{
                            fontSize: 11,
                            color: c.textSecondary,
                            border: `1px solid ${c.textSecondary}`,
                            borderRadius: 6,
                            padding: '1px 6px',
                            marginTop: 4
                          }}
                        >
                          отвечаю…
                        </span>
                      )}
                      {timeLine}
                    </div>
                  </div>
                )
              }
              if (entry.role === 'system') {
                return (
                  <div
                    key={entry.key}
                    style={{
                      background: entry.neutral ? c.userBubble : c.errorBg,
                      color: entry.neutral ? c.textSecondary : c.errorText,
                      borderRadius: 10,
                      padding: '10px 14px',
                      fontSize: 13,
                      lineHeight: 1.5,
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    <RichText text={entry.content} onOpenUrl={openInBrowser} linkColor={c.accent} api={api} palette={c} />
                    {timeLine}
                  </div>
                )
              }
              return (
                <div key={entry.key} style={{ lineHeight: 1.6 }}>
                  {entry.replyToKey &&
                    (() => {
                      // Показываем, на какое сообщение (в том числе из очереди) отвечает ассистент.
                      // Эхо движка могло заменить локальный key — ищем и по originKey.
                      const source = chat.find(
                        (e) =>
                          e.key === entry.replyToKey || e.originKey === entry.replyToKey
                      )
                      if (!source) return null
                      const raw =
                        source.content.trim() ||
                        (source.attachments?.length ? 'вложение' : 'сообщение')
                      const preview = raw.length > 90 ? `${raw.slice(0, 90)}…` : raw
                      return (
                        <button
                          type="button"
                          title="Перейти к сообщению, на которое отвечает ассистент"
                          onClick={() =>
                            document
                              .getElementById(`msg-${source.key}`)
                              ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                          }
                          style={{
                            display: 'block',
                            maxWidth: '100%',
                            margin: '0 0 4px',
                            padding: '0 0 0 8px',
                            border: 'none',
                            borderLeft: `2px solid ${c.accent}`,
                            background: 'transparent',
                            color: c.textSecondary,
                            fontSize: 11,
                            textAlign: 'left',
                            cursor: 'pointer',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          ↳ Ответ на: {preview}
                        </button>
                      )
                    })()}
                  {(() => {
                    const tc = parseRawToolJson(entry.content)
                    if (tc) return <ToolCallChip tool={tc.tool} raw={entry.content} c={c} />
                    return (
                      <RichText
                        text={entry.content || '…'}
                        onOpenUrl={openInBrowser}
                        linkColor={c.accent}
                        api={api}
                        palette={c}
                        style={{ whiteSpace: 'pre-wrap' }}
                      />
                    )
                  })()}
                  {entry.attachments && entry.attachments.length > 0 && (
                    <AttachmentStrip attachments={entry.attachments} c={c} />
                  )}
                  {timeLine}
                </div>
              )
            })}
            {questionFlow && questionFlow.request.sessionId === activeId && (
              <QuestionCard
                palette={c}
                flow={questionFlow}
                onAnswer={questionNext}
                onCustom={questionCustom}
                onReject={questionRejectCurrent}
              />
            )}
            {activeBusy && (
              <TypingIndicator
                c={c}
                thought={activeId ? sessionThoughts[activeId] : undefined}
              />
            )}
            <style>{typingKeyframes}</style>
            <div ref={chatEndRef} />
          </div>
          </div>
          {showJumpButton && (
            <button
              onClick={scrollToBottom}
              title="Перейти к последнему сообщению"
              style={{
                position: 'absolute',
                right: 24,
                bottom: 16,
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: `1px solid ${c.border}`,
                background: c.inputBg,
                color: c.accent,
                fontSize: 18,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,0.18)'
              }}
            >
              ↓
            </button>
          )}
        </div>

        <div style={{ flexShrink: 0, padding: '12px 24px 20px' }}>
          <div
            style={{
              maxWidth: 860,
              margin: '0 auto',
              border: `1px solid ${c.border}`,
              borderRadius: 18,
              background: c.inputBg,
              padding: '10px 12px 10px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}
          >
            <textarea
              ref={draftRef}
              value={draft}
              rows={1}
              onChange={(e) => {
                setDraft(e.target.value)
                const el = e.target
                el.style.height = 'auto'
                el.style.height = `${Math.min(el.scrollHeight, 180)}px`
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  if (e.ctrlKey || e.metaKey) void interruptAndSend()
                  else void send()
                }
              }}
              onPaste={(e) => {
                const items = e.clipboardData?.files
                if (items && items.length > 0) {
                  e.preventDefault()
                  void handleFiles(items)
                }
              }}
              onDrop={(e) => {
                const files = e.dataTransfer?.files
                if (files && files.length > 0) {
                  e.preventDefault()
                  void handleFiles(files)
                }
                if (e.dataTransfer && e.dataTransfer.items.length > 0) {
                  e.preventDefault()
                }
              }}
              placeholder={activeId
                ? 'Сообщение… /картинка — нарисовать, /видео — снять'
                : 'Сначала выберите или создайте сессию'}
              disabled={!activeId}
              style={{
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: c.text,
                fontSize: 14,
                fontFamily: 'inherit',
                padding: '4px 0',
                resize: 'none',
                overflowY: 'auto',
                maxHeight: 180,
                lineHeight: '20px'
              }}
            />
            {attachments.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {attachments.map((a, i) => {
                  const mime = attachmentMime(a.uri, a.name)
                  return (
                    <div
                      key={`${a.name ?? ''}-${i}`}
                      style={{ position: 'relative' }}
                    >
                      {isImageMime(mime) ? (
                        <img
                          src={a.uri}
                          alt={a.name ?? 'image'}
                          style={{
                            width: 64,
                            height: 64,
                            objectFit: 'cover',
                            borderRadius: 10,
                            border: `1px solid ${c.border}`,
                            display: 'block'
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            height: 64,
                            padding: '0 12px',
                            borderRadius: 10,
                            border: `1px solid ${c.border}`,
                            background: c.hover,
                            maxWidth: 220
                          }}
                        >
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: c.accent,
                              border: `1px solid ${c.accent}`,
                              borderRadius: 5,
                              padding: '2px 5px',
                              flexShrink: 0,
                              letterSpacing: 0.5
                            }}
                          >
                            {mimeLabel(a.uri, a.name)}
                          </span>
                          <span
                            style={{
                              fontSize: 12,
                              color: c.text,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {a.name ?? 'файл'}
                          </span>
                        </div>
                      )}
                      <button
                        onClick={() =>
                          setAttachments((prev) => prev.filter((_, idx) => idx !== i))
                        }
                        title="Убрать"
                        style={{
                          position: 'absolute',
                          top: -6,
                          right: -6,
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          border: 'none',
                          background: c.text,
                          color: c.inputBg,
                          fontSize: 11,
                          lineHeight: 1,
                          cursor: 'pointer',
                          padding: 0
                        }}
                      >
                        ×
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!activeId || activeBusy}
                  title="Прикрепить файл"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    border: `1px solid ${c.border}`,
                    background: c.inputBg,
                    color: activeId && !activeBusy ? c.text : c.disabledIcon,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 15,
                    lineHeight: 1,
                    padding: 0,
                    cursor: activeId && !activeBusy ? 'pointer' : 'default'
                  }}
                >
                  ＋
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    void handleFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
                <span
                  style={{
                    fontSize: 12,
                    color: activeBusy ? c.accent : c.textSecondary,
                    animation: activeBusy ? 'svoyPulse 1.5s ease-in-out infinite' : undefined
                  }}
                >
                  {activeBusy
                    ? 'Ассистент отвечает · Enter — в очередь, Ctrl+Enter — прервать и отправить'
                    : micState === 'recording'
                      ? 'Говорите… нажмите микрофон ещё раз, чтобы завершить'
                      : micState === 'transcribing'
                        ? 'Распознаю речь…'
                        : 'Enter — отправить, Shift+Enter — новая строка'}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {activeBusy && activeId && (
                  <>
                    {(draft.trim() || attachments.length > 0) && (
                      <button
                        onClick={() => void interruptAndSend()}
                        title="Прервать текущий ответ и отправить этот текст"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          border: `1px solid ${c.accent}`,
                          background: c.inputBg,
                          color: c.accent,
                          borderRadius: 8,
                          padding: '5px 10px',
                          fontSize: 12,
                          fontFamily: 'inherit',
                          cursor: 'pointer'
                        }}
                      >
                        Прервать и отправить
                      </button>
                    )}
                    <button
                      onClick={() => void interrupt()}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        border: `1px solid ${c.border}`,
                        background: c.inputBg,
                        color: c.text,
                        borderRadius: 8,
                        padding: '5px 10px',
                        fontSize: 12,
                        fontFamily: 'inherit',
                        cursor: 'pointer'
                      }}
                    >
                      <IconStop />
                      Стоп
                    </button>
                  </>
                )}
                <button
                  onClick={() => void toggleMic()}
                  disabled={!activeId || activeBusy}
                  title={
                    micState === 'recording'
                      ? 'Остановить запись'
                      : micState === 'transcribing'
                        ? 'Распознаю речь…'
                        : 'Голосовой ввод'
                  }
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: `1px solid ${micState === 'recording' ? c.accent : c.border}`,
                    background: micState === 'recording' ? c.accent : c.inputBg,
                    color: micState === 'recording' ? '#fff' : c.textSecondary,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: activeId && !activeBusy ? 'pointer' : 'default',
                    animation:
                      micState === 'recording' ? 'svoyPulse 1.5s ease-in-out infinite' : undefined
                  }}
                >
                  <IconMic />
                </button>
                <button
                  onClick={() => void send()}
                  disabled={!activeId || (!draft.trim() && attachments.length === 0)}
                  title={activeBusy ? 'Добавить в очередь' : 'Отправить'}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: 'none',
                    background:
                      activeId && (draft.trim() || attachments.length > 0)
                        ? c.accent
                        : c.disabledBtn,
                    color:
                      activeId && (draft.trim() || attachments.length > 0)
                        ? '#fff'
                        : c.disabledIcon,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor:
                      activeId && (draft.trim() || attachments.length > 0)
                        ? 'pointer'
                        : 'default'
                  }}
                >
                  <IconArrowUp />
                </button>
              </div>
            </div>
          </div>
        </div>
      </>
        )}
      </main>

      {view === 'browser' && (
        <section
          style={{
            width: browserWidth,
            flexShrink: 0,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            background: c.bg,
            borderLeft: `1px solid ${c.border}`
          }}
        >
          <div
            role="separator"
            aria-orientation="vertical"
            title="Потяните, чтобы изменить ширину браузера"
            onPointerDown={startBrowserResize}
            style={{
              position: 'absolute',
              top: 0,
              left: -3,
              width: 7,
              height: '100%',
              cursor: 'col-resize',
              zIndex: 5
            }}
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 10px',
              borderBottom: `1px solid ${c.border}`,
              background: c.sidebarBg,
              flexShrink: 0
            }}
          >
            <button
              onClick={() => setView('chat')}
              title="Закрыть браузер"
              style={{ ...browserNavBtn, width: 26, height: 26, fontSize: 18 }}
            >
              ×
            </button>
            <button
              onClick={() => void api.browserBack()}
              disabled={!browserCanBack}
              title="Назад"
              style={{ ...browserNavBtn, width: 26, height: 26, opacity: browserCanBack ? 1 : 0.4, cursor: browserCanBack ? 'pointer' : 'default' }}
            >
              ‹
            </button>
            <button
              onClick={() => void api.browserForward()}
              disabled={!browserCanForward}
              title="Вперёд"
              style={{ ...browserNavBtn, width: 26, height: 26, opacity: browserCanForward ? 1 : 0.4, cursor: browserCanForward ? 'pointer' : 'default' }}
            >
              ›
            </button>
            <button
              onClick={() => void api.browserReload()}
              title="Обновить"
              style={{ ...browserNavBtn, width: 26, height: 26 }}
            >
              ↻
            </button>
            <input
              value={addressDraft}
              onChange={(e) => setAddressDraft(e.target.value)}
              onFocus={() => {
                addressFocusedRef.current = true
              }}
              onBlur={() => {
                addressFocusedRef.current = false
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  navigateBrowser(addressDraft)
                }
              }}
              placeholder="Адрес сайта"
              style={{
                flex: 1,
                minWidth: 0,
                height: 28,
                borderRadius: 7,
                border: `1px solid ${c.border}`,
                background: c.inputBg,
                color: c.text,
                padding: '0 8px',
                fontSize: 12,
                fontFamily: 'inherit'
              }}
            />
            <button
              onClick={() => navigateBrowser(addressDraft)}
              title="Перейти"
              style={{ ...browserNavBtn, width: 26, height: 26 }}
            >
              →
            </button>
          </div>
          <div ref={browserHostRef} style={{ flex: 1, minHeight: 0, background: c.bg }} />
          {(browserTitle || browserLoading) && (
            <div
              style={{
                padding: '4px 10px',
                borderTop: `1px solid ${c.border}`,
                background: c.sidebarBg,
                fontSize: 11,
                color: c.textSecondary,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              {browserLoading ? 'Загрузка…' : browserTitle}
            </div>
          )}
        </section>
      )}
      {mediaConfirm && (
        <MediaConfirmDialog
          palette={c}
          command={mediaConfirm.command}
          onCancel={() => setMediaConfirm(null)}
          onConfirm={() => {
            const job = mediaConfirm
            setMediaConfirm(null)
            clearDraft()
            void runMediaCommand(job.sessionId, job.command, job.source, job.files)
          }}
        />
      )}
      {bannerConfirm && (
        <BannerConfirmDialog
          palette={c}
          command={bannerConfirm.command}
          hasPhoto={bannerConfirm.hasPhoto}
          onCancel={() => setBannerConfirm(null)}
          onConfirm={(chosen) => {
            const job = bannerConfirm
            setBannerConfirm(null)
            clearDraft()
            void executeBannerCommand(job.sessionId, chosen, job.source, job.files)
          }}
        />
      )}
    </div>
  )
}

export default App
