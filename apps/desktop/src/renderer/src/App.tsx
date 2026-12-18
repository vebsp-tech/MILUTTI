import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  IPC_API_KEY,
  DEFAULT_SETTINGS,
  FALLBACK_CHAIN,
  BILLING_INFO,
  PROVIDER_INFO,
  assessComplexity,
  buildFallbackChain,
  type AppSettings,
  type BalanceResult,
  type BillingMode,
  type EngineStatus,
  type IpcApi,
  type ModelInfo,
  type ProjectInfo,
  type ProviderId,
  type SessionEvent,
  type SessionInfo,
  type SessionAttachment,
  type SettingsSaveResult,
  type UpdateStatus
} from '@milutti/shared'
import { chooseAutoModel } from './lib/modelSelection'
import {
  AnsweredIcon,
  BusyIcon,
  IconArrowUp,
  IconChat,
  IconFolder,
  IconGlobe,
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
  attachmentMime,
  formatBalance,
  formatMessageTime,
  formatRelativeTime,
  isImageMime,
  mimeLabel,
  modelShortLabel,
  parseRawToolJson
} from './lib/uiFormat'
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
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<SessionAttachment[]>([])
  const [chat, setChat] = useState<ChatEntry[]>([])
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
  const [view, setView] = useState<'chat' | 'settings' | 'browser'>('chat')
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
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [settingsNotice, setSettingsNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [sessionModels, setSessionModels] = useState<Record<string, string>>({})
  const [dynamicModels, setDynamicModels] = useState<ModelInfo[]>([])
  const [billing, setBilling] = useState<BillingMode>(DEFAULT_SETTINGS.billing)
  const [pendingQueue, setPendingQueue] = useState<PendingItem[]>([])
  const [toggleSwitching, setToggleSwitching] = useState(false)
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
  // Захватываем проект до запуска эффектов: эффект сохранения ещё не успел
  // перезаписать сохранённое значение при монтировании.
  const initialProjectIdRef = useRef<string | null>(recallActiveProject())
  const draftRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const pendingRef = useRef<PendingItem[]>([])
  const sendingRef = useRef(false)
  /** Занятость по сессиям: ответ в одном чате не блокирует остальные. */
  const busyBySessionRef = useRef<Record<string, boolean>>({})
  const drainRef = useRef<(sessionId?: string) => void>(() => {})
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
        setChat(
          history.map((m, i) => ({
            key: `hist-${i}-${m.ts}`,
            role: m.role,
            content: m.content,
            ts: m.ts
          }))
        )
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
        const s = await api.settingsGet()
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

  useEffect(() => {
    const off = api.onSessionEvent((event: SessionEvent) => {
      if (event.type === 'message-start') {
        if (event.sessionId !== activeIdRef.current) return
        setChat((prev) =>
          prev.some((e) => e.key === event.messageId)
            ? prev
            : [
                ...prev,
                {
                  key: event.messageId,
                  role: event.role,
                  content: event.text,
                  ts: event.ts
                }
              ]
        )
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
        setChat((prev) => {
          const idx = prev.findIndex((e) => e.key === event.messageId)
          const next = [...prev]
          const entry: ChatEntry = {
            key: event.messageId,
            role: idx >= 0 ? next[idx].role : 'assistant',
            content: event.text,
            ts: event.ts
          }
          if (idx < 0) next.push(entry)
          else next[idx] = entry
          return next
        })
        return
      }
      if (event.type === 'message') {
        // Сообщения фоновых сессий не должны попадать в активный чат.
        if (event.sessionId !== activeIdRef.current) return
        setChat((prev) => {
          const entry: ChatEntry = {
            key: event.messageId,
            role: event.message.role,
            content: event.message.content,
            ts: event.message.ts
          }
          const localIdx = prev.findIndex(
            (e) =>
              e.key.startsWith('local-') &&
              e.role === 'user' &&
              e.content === event.message.content
          )
          if (localIdx >= 0) {
            const next = [...prev]
            next[localIdx] = {
              ...entry,
              attachments: prev[localIdx].attachments,
              ts: prev[localIdx].ts
            }
            return next
          }
          const idx = prev.findIndex((e) => e.key === event.messageId)
          if (idx >= 0) {
            const next = [...prev]
            next[idx] = entry
            return next
          }
          return [...prev, entry]
        })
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
        appendSystemNotice(
          setChat,
          'fb',
          `Провайдер недоступен — переключаюсь на ${modelShortLabel(event.to)} (${event.to}).`
        )
      } else if (event.type === 'fallback-exhausted') {
        const failedSid = event.sessionId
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
        appendSystemNotice(setChat, 'fbex', event.error)
      } else if (event.type === 'error') {
        const failedSid = event.sessionId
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
        appendSystemNotice(setChat, 'err', event.error)
      }
    })
    return off
  }, [])

  useEffect(() => {
    const el = chatScrollRef.current
    if (!el || !autoScrollRef.current) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [chat])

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
        const s = await api.settingsGet()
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
      const res: SettingsSaveResult = await api.settingsSave(settingsDraft)
      if (res.ok) {
        setSettings(res.settings)
        setSettingsDraft(res.settings)
        const modelLabel = res.settings.model
        setSettingsNotice({
          kind: 'ok',
          text: res.engineRestarted
            ? `Сохранено. Движок перезапущен с моделью ${modelLabel}.`
            : 'Сохранено. Движок подхватит настройки при следующем запуске.'
        })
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
      model: PROVIDER_INFO[p].models[0] ?? prev.model
    }))
    setSettingsNotice(null)
  }

  const applyBilling = async (nextBilling: BillingMode): Promise<boolean> => {
    if (toggleSwitching) return false
    const prevBilling = billing
    const prevSettings = settings
    const prevDraft = settingsDraft
    setToggleSwitching(true)
    const withKey = FALLBACK_CHAIN.find((id) => (settings.apiKeys[id] ?? '').trim())
    const freeProvider: ProviderId = withKey ?? 'groq'
    const freeModel =
      PROVIDER_INFO[freeProvider].chainModel ?? PROVIDER_INFO[freeProvider].models[0]
    let targetProvider: ProviderId
    let targetModel: string
    if (nextBilling === 'paid') {
      targetProvider = 'proxyapi'
      targetModel = PROVIDER_INFO.proxyapi.chainModel ?? PROVIDER_INFO.proxyapi.models[0]
    } else {
      const currentProvider = settings.model.slice(
        0,
        settings.model.indexOf('/')
      ) as ProviderId
      if (
        FALLBACK_CHAIN.includes(currentProvider) &&
        (settings.apiKeys[currentProvider] ?? '').trim() &&
        PROVIDER_INFO[currentProvider].models.includes(settings.model)
      ) {
        targetProvider = currentProvider
        targetModel = settings.model
      } else {
        targetProvider = freeProvider
        targetModel = freeModel
      }
    }
    try {
      const res = await api.settingsSave({
        ...settings,
        billing: nextBilling,
        automation: 'auto',
        provider: targetProvider,
        apiKey: (settings.apiKeys[targetProvider] ?? ''),
        model: targetModel
      })
      if (res.ok) {
        setSettings(res.settings)
        setSettingsDraft(res.settings)
        setBilling(nextBilling)
        const chain = nextBilling === 'paid' ? [] : buildFallbackChain(res.settings.apiKeys)
        try {
          await api.sessionFallbackSet(chain)
        } catch {
          /* main уже применил настройку */
        }
        await refreshCatalog()
        balanceRefreshRef.current()
        if (activeId) {
          try {
            await api.sessionModelSet(activeId, res.settings.model)
          } catch {
            setSessionModels((m) => ({ ...m, [activeId]: res.settings.model }))
          }
        }
        return true
      }
      setBilling(prevBilling)
      setSettings(prevSettings)
      setSettingsDraft(prevDraft)
      appendSystemNotice(
        setChat,
        'toggleerr',
        `Не удалось переключить: ${res.error ?? 'неизвестно'}`
      )
      return false
    } catch (err) {
      setBilling(prevBilling)
      setSettings(prevSettings)
      setSettingsDraft(prevDraft)
      appendSystemNotice(
        setChat,
        'toggleerr',
        `Не удалось переключить: ${err instanceof Error ? err.message : String(err)}`
      )
      return false
    } finally {
      setToggleSwitching(false)
    }
  }

  const switchBilling = async (next: BillingMode): Promise<void> => {
    if (next === billing || toggleSwitching) return
    if (next === 'paid' && !(settings.apiKeys.proxyapi ?? '').trim()) {
      appendSystemNotice(
        setChat,
        'togglekey',
        '«Платно» работает через ProxyAPI (proxyapi.ru). Добавьте ключ PROXYAPI_API_KEY в Настройках (шестерёнка внизу слева), чтобы включить.'
      )
      return
    }
    await applyBilling(next)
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

  const sendMessage = async (
    sessionId: string,
    content: string,
    files: SessionAttachment[],
    localKey: string
  ): Promise<void> => {
    // Помеченное как «в очереди» сообщение уже показано — просто снимаем метку.
    setChat((prev) => prev.map((e) => (e.key === localKey ? { ...e, queued: false } : e)))
    busyBySessionRef.current[sessionId] = true
    setSessionBusy((prev) => ({ ...prev, [sessionId]: true }))
    try {
      await applyAutoModel(sessionId, content, files.length)
      await api.sessionSend(sessionId, content, files)
    } catch (err) {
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
  const filteredSessions = chatSearchNorm
    ? sessions.filter((s) => s.title.toLowerCase().includes(chatSearchNorm))
    : sessions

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
  const engineStatusText = running
    ? `Движок запущен · порт ${engine?.port ?? '?'}`
    : engine
      ? stateLabels[engine.state] ?? `Состояние: ${engine.state}`
      : 'Движок не запущен'

  return (
    <div style={{ display: 'flex', height: '100vh', background: c.bg, color: c.text, fontFamily: 'system-ui, sans-serif', overflow: 'hidden' }}>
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

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 16px 6px',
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

        <div>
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
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  width: 'calc(100% - 16px)',
                  margin: '0 8px',
                  borderRadius: 8,
                  background: selected ? c.selected : 'transparent'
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

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 16px 6px',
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

        <div style={{ flex: 1, overflowY: 'auto' }}>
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
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  width: 'calc(100% - 16px)',
                  margin: '0 8px',
                  borderRadius: 8,
                  background: selected ? c.selected : 'transparent'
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

        <div style={{ borderTop: `1px solid ${c.border}`, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: c.accent,
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 13,
                fontWeight: 700,
                flexShrink: 0
              }}
            >
              С
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>Локальный движок</span>
              <span style={{ fontSize: 11, color: c.textSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <span
                  onClick={() => openInBrowser('https://console.proxyapi.ru/billing')}
                  title={
                    balance && !balance.ok
                      ? `Баланс недоступен: ${balance.error}. Нажмите, чтобы открыть консоль`
                      : 'Нажмите, чтобы открыть консоль ProxyAPI'
                  }
                  style={{ cursor: 'pointer' }}
                >
                  {balance?.ok
                    ? `Баланс: ${formatBalance(balance.balance)}${balance.budget ? ` · бюджет ${formatBalance(balance.budget.limit)}` : ''}`
                    : balance
                      ? 'Баланс: недоступно'
                      : status || engineStatusText}
                </span>
              </span>
            </div>
            <button
              onClick={() => setView(view === 'browser' ? 'chat' : 'browser')}
              title="Встроенный браузер"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 8,
                border: `1px solid ${view === 'browser' ? c.accent : c.border}`,
                background: 'transparent',
                color: view === 'browser' ? c.accent : c.textSecondary,
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <IconGlobe />
            </button>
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
            onSave={() => {
              void saveSettings()
            }}
            onNoticeClear={resetSettingsNotice}
            onBack={() => setView('chat')}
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
            <div
              style={{
                display: 'flex',
                border: `1px solid ${c.border}`,
                borderRadius: 8,
                overflow: 'hidden'
              }}
              title={BILLING_INFO[billing].hint}
            >
              <button
                onClick={() => {
                  void switchBilling('paid')
                }}
                disabled={toggleSwitching}
                title={BILLING_INFO.paid.hint}
                style={{
                  border: 'none',
                  padding: '5px 12px',
                  fontSize: 12,
                  fontFamily: 'inherit',
                  cursor: toggleSwitching ? 'default' : 'pointer',
                  background: billing === 'paid' ? c.accent : c.inputBg,
                  color: billing === 'paid' ? '#fff' : c.textSecondary,
                  fontWeight: billing === 'paid' ? 600 : 400
                }}
              >
                {BILLING_INFO.paid.label}
              </button>
              <button
                onClick={() => {
                  void switchBilling('free')
                }}
                disabled={toggleSwitching}
                title={BILLING_INFO.free.hint}
                style={{
                  border: 'none',
                  padding: '5px 12px',
                  fontSize: 12,
                  fontFamily: 'inherit',
                  cursor: toggleSwitching ? 'default' : 'pointer',
                  background: billing === 'free' ? c.accent : c.inputBg,
                  color: billing === 'free' ? '#fff' : c.textSecondary,
                  fontWeight: billing === 'free' ? 600 : 400
                }}
              >
                {BILLING_INFO.free.label}
              </button>
            </div>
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
                  <div key={entry.key} style={{ display: 'flex', justifyContent: 'flex-end' }}>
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
                        <RichText text={entry.content || '…'} onOpenUrl={openInBrowser} linkColor={c.accent} />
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
                      background: c.errorBg,
                      color: c.errorText,
                      borderRadius: 10,
                      padding: '10px 14px',
                      fontSize: 13,
                      lineHeight: 1.5,
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    <RichText text={entry.content} onOpenUrl={openInBrowser} linkColor={c.accent} />
                    {timeLine}
                  </div>
                )
              }
              return (
                <div key={entry.key} style={{ fontSize: 14, lineHeight: 1.6 }}>
                  {entry.attachments && entry.attachments.length > 0 && (
                    <AttachmentStrip attachments={entry.attachments} c={c} />
                  )}
                  {(() => {
                    const tc = parseRawToolJson(entry.content)
                    if (tc) return <ToolCallChip tool={tc.tool} raw={entry.content} c={c} />
                    return (
                      <RichText
                        text={entry.content || '…'}
                        onOpenUrl={openInBrowser}
                        linkColor={c.accent}
                        style={{ whiteSpace: 'pre-wrap' }}
                      />
                    )
                  })()}
                  {timeLine}
                </div>
              )
            })}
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
              placeholder={activeId ? 'Сообщение для ассистента…' : 'Сначала выберите или создайте сессию'}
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
                  const mime = attachmentMime(a.uri)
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
    </div>
  )
}

export default App
