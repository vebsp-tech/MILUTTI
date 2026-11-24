import { useCallback, useEffect, useRef, useState } from 'react'
import {
  IPC_API_KEY,
  type EngineStatus,
  type IpcApi,
  type SessionEvent,
  type SessionInfo,
  type SessionMessage
} from '@svoy/shared'

declare global {
  interface Window {
    [IPC_API_KEY]: IpcApi
  }
}

const api = window[IPC_API_KEY]

if (!api) {
  throw new Error('Preload API is not available')
}

interface ChatEntry {
  key: string
  role: SessionMessage['role']
  content: string
}

function App(): React.ReactElement {
  const [status, setStatus] = useState('')
  const [engine, setEngine] = useState<EngineStatus | null>(null)
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [chat, setChat] = useState<ChatEntry[]>([])
  const [busy, setBusy] = useState(false)
  const chatEndRef = useRef<HTMLDivElement | null>(null)

  const refreshSessions = useCallback(async (): Promise<void> => {
    if (engine?.state !== 'running') return
    try {
      const list = await api.sessionList()
      setSessions(list)
    } catch {
      /* engine may be restarting */
    }
  }, [engine?.state])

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
            : `Состояние: ${started.state}`
        )
      } else {
        setStatus(`Движок запущен (порт ${st.port ?? '?'})`)
      }
      void refreshSessions()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const off = api.onSessionEvent((event: SessionEvent) => {
      if (event.type === 'message') {
        setChat((prev) => {
          const idx = prev.findIndex((e) => e.key === event.messageId)
          const entry: ChatEntry = {
            key: event.messageId,
            role: event.message.role,
            content: event.message.content
          }
          if (idx >= 0) {
            const next = [...prev]
            next[idx] = entry
            return next
          }
          return [...prev, entry]
        })
      } else if (event.type === 'status') {
        setBusy(event.busy)
      } else if (event.type === 'error') {
        setBusy(false)
        setChat((prev) => [
          ...prev,
          {
            key: `err-${Date.now()}`,
            role: 'system',
            content: `Ошибка: ${event.error}`
          }
        ])
      }
    })
    return off
  }, [])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chat])

  const checkPing = async (): Promise<void> => {
    const res = await api.ping({ nonce: Date.now() })
    setStatus(`IPC OK: ${res.pong} (${res.ts})`)
  }

  const startEngine = async (): Promise<void> => {
    setStatus('Запуск движка…')
    const st = await api.engineStart()
    setEngine(st)
    setStatus(st.state === 'running' ? `Движок запущен (порт ${st.port ?? '?'})` : `Состояние: ${st.state}`)
    if (st.state === 'running') void refreshSessions()
  }

  const stopEngine = async (): Promise<void> => {
    const st = await api.engineStop()
    setEngine(st)
    setActiveId(null)
    setSessions([])
    setChat([])
    setStatus('Движок остановлен')
  }

  const createSession = async (): Promise<void> => {
    const info = await api.sessionCreate(`Сессия ${new Date().toLocaleTimeString()}`)
    await refreshSessions()
    setActiveId(info.id)
    setChat([])
  }

  const send = async (): Promise<void> => {
    if (!activeId || !draft.trim() || busy) return
    const content = draft
    setDraft('')
    setBusy(true)
    setChat((prev) => [
      ...prev,
      {
        key: `local-${Date.now()}`,
        role: 'user',
        content
      }
    ])
    try {
      await api.sessionSend(activeId, content)
    } catch (err) {
      setChat((prev) => [
        ...prev,
        {
          key: `err-${Date.now()}`,
          role: 'system',
          content: `Ошибка отправки: ${err instanceof Error ? err.message : String(err)}`
        }
      ])
    } finally {
      setBusy(false)
    }
  }

  const running = engine?.state === 'running'

  return (
    <div
      style={{
        fontFamily: 'system-ui',
        padding: 24,
        color: '#ddd',
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        boxSizing: 'border-box',
        gap: 12
      }}
    >
      <h1 style={{ margin: 0 }}>Свой Codex</h1>
      <p style={{ margin: 0, color: '#888' }}>
        Этап 3: реальный движок OpenCode (sidecar `opencode serve` + SDK v2)
      </p>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button onClick={checkPing}>Ping</button>
        <button onClick={startEngine} disabled={running}>
          Запустить движок
        </button>
        <button onClick={stopEngine} disabled={!running}>
          Остановить
        </button>
        <button onClick={createSession} disabled={!running}>
          Новая сессия
        </button>
        <span style={{ color: '#888' }}>
          {status || (engine ? `состояние: ${engine.state}` : 'движок не запущен')}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <select
          value={activeId ?? ''}
          onChange={(e) => setActiveId(e.target.value || null)}
          disabled={sessions.length === 0}
          style={{ minWidth: 260 }}
        >
          <option value="">— сессии —</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </div>

      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          border: '1px solid #333',
          borderRadius: 8,
          padding: 12,
          background: '#252526'
        }}
      >
        {chat.length === 0 && <span style={{ color: '#666' }}>Пока пусто. Выберите сессию и напишите сообщение.</span>}
        {chat.map((entry) => (
          <div key={entry.key} style={{ marginBottom: 12 }}>
            <div style={{ color: '#7ecbff', fontSize: 12 }}>
              {entry.role === 'user' ? 'Вы' : entry.role === 'assistant' ? 'Ассистент' : 'Система'}
            </div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{entry.content || '…'}</div>
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) void send()
          }}
          placeholder={activeId ? 'Сообщение для ассистента…' : 'Сначала создайте сессию'}
          disabled={!activeId}
          style={{ flex: 1, padding: '8px 10px', background: '#1e1e1e', color: '#ddd', border: '1px solid #333', borderRadius: 6 }}
        />
        <button onClick={send} disabled={!activeId || busy}>
          Отправить
        </button>
      </div>
    </div>
  )
}

export default App
