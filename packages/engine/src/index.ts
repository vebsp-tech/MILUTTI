import net from 'node:net'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { createOpencodeClient, type OpencodeClient } from '@opencode-ai/sdk/v2/client'
import type { V2Event } from '@opencode-ai/sdk/v2/types'
import type { SessionEvent, SessionInfo } from '@svoy/shared'

export interface EngineOptions {
  cwd: string
  port?: number
  binaryPath?: string
  timeout?: number
  logLevel?: 'all' | 'trace' | 'debug' | 'info' | 'warn' | 'warning' | 'error' | 'fatal' | 'none'
  provider?: {
    name: string
    apiKey: string
  }
  defaultModel?: string
}

export interface EngineHandle {
  url?: string
  pid?: number
  port?: number
}

export type EngineLifecycleState = 'stopped' | 'starting' | 'running' | 'stopping' | 'error'

export interface EngineLike {
  start(options: EngineOptions): Promise<EngineHandle>
  stop(): Promise<void>
  state(): EngineLifecycleState
}

export interface EngineStatusInfo {
  state: EngineLifecycleState
  url?: string
  port?: number
}

interface TrackedMessage {
  role: 'user' | 'assistant'
  order: string[]
  parts: Map<string, string>
}

interface RunningServer {
  url: string
  close(): void
}

function waitForServer(
  proc: ReturnType<typeof spawn>,
  opts: { timeout: number; fallbackPort: number }
): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = ''
    let settled = false

    const settle = (fn: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn()
    }

    const tryParse = (): void => {
      const match = output.match(/server listening on (https?:\/\/[^\s\r\n]+)/)
      if (match) {
        settle(() => resolve(match[1]))
      }
    }

    const timer = setTimeout(() => {
      settle(() => reject(new Error(`Timeout waiting for opencode server after ${opts.timeout}ms`)))
    }, opts.timeout)

    const poll = setInterval(() => {
      if (settled) {
        clearInterval(poll)
        return
      }
      const sock = net.connect({ host: '127.0.0.1', port: opts.fallbackPort })
      sock.once('connect', () => {
        sock.destroy()
        settle(() => resolve(`http://127.0.0.1:${opts.fallbackPort}`))
      })
      sock.once('error', () => sock.destroy())
    }, 500)

    proc.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString()
      tryParse()
    })
    proc.stderr?.on('data', (chunk: Buffer) => {
      output += chunk.toString()
      tryParse()
    })
    proc.on('error', (err) => {
      clearInterval(poll)
      settle(() => reject(err))
    })
    proc.on('exit', (code) => {
      clearInterval(poll)
      settle(() => reject(new Error(`opencode server exited with code ${code}\n${output}`)))
    })
  })
}

function killProcessTree(proc: ReturnType<typeof spawn>): void {
  if (proc.exitCode !== null || proc.signalCode !== null) return
  if (process.platform === 'win32' && proc.pid) {
    try {
      spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      })
      return
    } catch {
      /* fall through to kill() */
    }
  }
  proc.kill()
}

function spawnServer(options: {
  binary: string
  port: number
  password: string
  logLevel?: string
  timeout: number
  providerApiKey?: string
  defaultModel?: string
}): Promise<RunningServer> {
  const args = ['serve', `--hostname=127.0.0.1`, `--port=${options.port}`]
  if (options.logLevel) args.push(`--log-level=${options.logLevel}`)
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    OPENCODE_PASSWORD: options.password,
  }
  let configContent: Record<string, unknown> | undefined
  if (options.providerApiKey) {
    env.OPENAI_API_KEY = options.providerApiKey
    configContent = {
      provider: {
        openai: { options: { apiKey: options.providerApiKey } },
      },
    }
  }
  if (options.defaultModel) {
    configContent = { ...configContent, model: options.defaultModel }
  }
  if (configContent) {
    env.OPENCODE_CONFIG_CONTENT = JSON.stringify(configContent)
  }
  const proc = spawn(options.binary, args, {
    cwd: process.cwd(),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
  })
  return waitForServer(proc, { timeout: options.timeout, fallbackPort: options.port }).then(
    async (url) => {
      const auth = basicAuthHeader(options.password)
      const deadline = Date.now() + options.timeout
      let lastStatus = 0
      while (Date.now() < deadline) {
        try {
          const res = await fetch(`${url}/api/session`, {
            headers: { Authorization: auth },
            signal: AbortSignal.timeout(2000),
          })
          lastStatus = res.status
          if (res.status !== 503) {
            await res.body?.cancel()
            return { url, close: () => killProcessTree(proc) }
          }
          await res.body?.cancel()
        } catch {
          /* not ready yet */
        }
        await new Promise((r) => setTimeout(r, 300))
      }
      killProcessTree(proc)
      throw new Error(`opencode server did not become ready (last status ${lastStatus})`)
    }
  )
}

function parseModelRef(model: string): { providerID: string; id: string } | undefined {
  const idx = model.indexOf('/')
  if (idx <= 0 || idx === model.length - 1) return undefined
  return { providerID: model.slice(0, idx), id: model.slice(idx + 1) }
}

const BINARY_MARKERS = process.platform === 'win32'
  ? ['opencode.exe', 'opencode.cmd', 'opencode']
  : ['opencode']

function findBinaryPath(explicit?: string): string | undefined {
  if (explicit && existsSync(explicit)) return explicit
  const anchors: string[] = []
  try {
    const req = createRequire(import.meta.url)
    const pkg = req.resolve('@opencode/cli/package.json')
    anchors.push(dirname(dirname(pkg)))
  } catch {
    /* not resolvable from here */
  }
  try {
    anchors.push(dirname(fileURLToPath(import.meta.url)))
  } catch {
    /* ignore */
  }
  anchors.push(process.cwd())
  for (const anchor of anchors) {
    let dir = anchor
    for (let depth = 0; depth < 10; depth++) {
      const pkgBinary = join(dir, 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe')
      if (existsSync(pkgBinary)) return pkgBinary
      const pkgBinaryNoExt = join(dir, 'node_modules', '@opencode', 'cli', 'bin', 'opencode')
      if (existsSync(pkgBinaryNoExt)) return pkgBinaryNoExt
      const binDir = join(dir, 'node_modules', '.bin')
      for (const marker of BINARY_MARKERS) {
        const candidate = join(binDir, marker)
        if (existsSync(candidate)) return candidate
      }
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return undefined
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = addr && typeof addr === 'object' ? addr.port : 0
      srv.close(() => {
        if (port > 0) resolve(port)
        else reject(new Error('Failed to acquire free port'))
      })
    })
  })
}

function toSessionInfo(id: string, title: string, createdMs: number): SessionInfo {
  return { id, title, createdAt: new Date(createdMs).toISOString() }
}

function generatePassword(): string {
  const bytes = new Uint8Array(32)
  globalThis.crypto.getRandomValues(bytes)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function basicAuthHeader(password: string): string {
  return `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`
}

function summarizeError(err: unknown): string {
  if (!err) return 'unknown error'
  if (err instanceof Error) return err.message
  if (typeof err === 'object') {
    const data = (err as { data?: { message?: string } }).data
    if (data?.message) return data.message
    try {
      return JSON.stringify(err)
    } catch {
      return String(err)
    }
  }
  return String(err)
}

export class OpencodeEngine implements EngineLike {
  private currentState: EngineLifecycleState = 'stopped'
  private cwd = process.cwd()
  private server: { url: string; close(): void } | undefined
  private client: OpencodeClient | undefined
  private port: number | undefined
  private password: string | undefined
  private listeners = new Set<(event: SessionEvent) => void>()
  private messages = new Map<string, TrackedMessage>()
  private streamAbort: (() => void) | undefined
  private defaultModelRef: { providerID: string; id: string } | undefined

  state(): EngineLifecycleState {
    return this.currentState
  }

  status(): EngineStatusInfo {
    return { state: this.currentState, url: this.server?.url, port: this.port }
  }

  get baseUrl(): string | undefined {
    return this.server?.url
  }

  onEvent(listener: (event: SessionEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async start(options: EngineOptions): Promise<EngineHandle> {
    if (this.currentState === 'running' || this.currentState === 'starting') {
      return { url: this.server?.url, port: this.port }
    }
    this.currentState = 'starting'
    this.cwd = options.cwd
    try {
      const binary = findBinaryPath(options.binaryPath)
      if (!binary) {
        throw new Error('opencode binary not found (install @opencode/cli)')
      }
      this.prependPath(dirname(binary))
      const port = options.port ?? (await getFreePort())
      const password = generatePassword()
      this.port = port
      this.password = password
      this.server = await spawnServer({
        binary,
        port,
        password,
        logLevel: options.logLevel,
        timeout: options.timeout ?? 30000,
        providerApiKey: options.provider?.apiKey,
        defaultModel: options.defaultModel,
      })
      this.client = createOpencodeClient({
        baseUrl: this.server.url,
        directory: options.cwd,
        headers: { Authorization: basicAuthHeader(password) },
      })
      if (options.provider && options.defaultModel) {
        await this.applyDefaultModel(options.defaultModel, options.timeout ?? 30000)
      }
      this.currentState = 'running'
      void this.pumpEvents()
      return { url: this.server.url, port }
    } catch (err) {
      this.currentState = 'error'
      throw err
    }
  }

  async stop(): Promise<void> {
    if (!this.server) {
      this.currentState = 'stopped'
      return
    }
    this.currentState = 'stopping'
    const abortStream = this.streamAbort
    this.streamAbort = undefined
    this.messages.clear()
    if (abortStream) {
      try {
        abortStream()
      } catch {
        /* ignore */
      }
    }
    this.server.close()
    this.server = undefined
    this.client = undefined
    this.port = undefined
    this.password = undefined
    this.currentState = 'stopped'
  }

  async createSession(title?: string): Promise<SessionInfo> {
    const client = this.client
    if (!client) throw new Error('engine not running')
    const res = await client.v2.session.create({
      location: { directory: this.cwd },
    })
    if (res.error || !res.data) {
      throw new Error(
        `session create failed [${res.response?.status}]: ${JSON.stringify(res.error)}`
      )
    }
    const info = res.data.data
    if (this.defaultModelRef) {
      await this.switchSessionModel(info.id, this.defaultModelRef)
    }
    return toSessionInfo(info.id, info.title, info.time.created)
  }

  async switchSessionModel(
    sessionId: string,
    model: { providerID: string; id: string }
  ): Promise<void> {
    if (!this.password) throw new Error('engine not running')
    const res = await fetch(`${this.server?.url ?? ''}/api/session/${sessionId}/model`, {
      method: 'POST',
      headers: {
        Authorization: basicAuthHeader(this.password),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: { providerID: model.providerID, id: model.id } }),
    })
    if (!res.ok) {
      let detail = ''
      try {
        detail = await res.text()
      } catch {
        /* ignore */
      }
      throw new Error(`switch model failed [${res.status}]: ${detail}`)
    }
    await res.body?.cancel()
  }

  async listSessions(): Promise<SessionInfo[]> {
    const client = this.client
    if (!client) throw new Error('engine not running')
    const res = await client.v2.session.list({ directory: this.cwd })
    if (res.error || !res.data) {
      throw new Error(
        `session list failed [${res.response?.status}]: ${JSON.stringify(res.error)}`
      )
    }
    const list = res.data.data ?? []
    return list.map((s) => toSessionInfo(s.id, s.title, s.time.created))
  }

  async sendMessage(sessionId: string, content: string): Promise<void> {
    const client = this.client
    if (!client) throw new Error('engine not running')
    if (!this.password) throw new Error('engine not running')
    const res = await fetch(`${this.server?.url ?? ''}/api/session/${sessionId}/prompt`, {
      method: 'POST',
      headers: {
        Authorization: basicAuthHeader(this.password),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: content }),
    })
    if (!res.ok) {
      let detail = ''
      try {
        detail = await res.text()
      } catch {
        /* ignore */
      }
      throw new Error(`prompt failed [${res.status}]: ${detail}`)
    }
    await res.body?.cancel()
  }

  async waitIdle(sessionId: string): Promise<void> {
    const client = this.client
    if (!client) throw new Error('engine not running')
    if (!this.password || !this.server) throw new Error('engine not running')
    const deadline = Date.now() + 300000
    while (Date.now() < deadline) {
      const res = await fetch(`${this.server.url}/api/experimental/session/${sessionId}/wait`, {
        method: 'POST',
        headers: { Authorization: basicAuthHeader(this.password) },
        signal: AbortSignal.timeout(310000),
      })
      if (res.status === 204) {
        await res.body?.cancel()
        return
      }
      await res.body?.cancel()
      if (res.status === 409) {
        await new Promise((r) => setTimeout(r, 500))
        continue
      }
      const detail = await res.text().catch(() => '')
      throw new Error(`wait failed [${res.status}]: ${detail}`)
    }
    throw new Error('wait timed out after 300s')
  }

  async interruptSession(sessionId: string): Promise<void> {
    const client = this.client
    if (!client) throw new Error('engine not running')
    const res = await client.v2.session.interrupt({ sessionID: sessionId })
    if (res.error) {
      throw new Error(
        `interrupt failed [${res.response?.status}]: ${JSON.stringify(res.error)}`
      )
    }
  }

  private async applyDefaultModel(model: string, timeoutMs: number): Promise<void> {
    const ref = parseModelRef(model)
    if (!ref) {
      throw new Error(`invalid defaultModel "${model}" (expected "provider/model-id")`)
    }
    this.defaultModelRef = ref
    const auth = basicAuthHeader(this.password ?? '')
    const deadline = Date.now() + timeoutMs
    let available = false
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${this.server?.url ?? ''}/api/model`, {
          headers: { Authorization: auth },
          signal: AbortSignal.timeout(2000),
        })
        const json = (await res.json()) as { data?: Array<{ providerID?: string }> }
        const list = Array.isArray(json) ? json : (json.data ?? [])
        if (list.some((m) => m.providerID === ref.providerID)) {
          available = true
          break
        }
      } catch {
        /* catalog not loaded yet */
      }
      await new Promise((r) => setTimeout(r, 400))
    }
    if (!available) {
      throw new Error(`provider "${ref.providerID}" did not become available within ${timeoutMs}ms`)
    }
  }

  private prependPath(dir: string): void {
    const sep = process.platform === 'win32' ? ';' : ':'
    const parts = process.env.PATH ? process.env.PATH.split(sep) : []
    if (!parts.includes(dir)) parts.unshift(dir)
    process.env.PATH = parts.join(sep)
  }

  private ensureTracked(messageId: string, role?: 'user' | 'assistant'): TrackedMessage {
    let tracked = this.messages.get(messageId)
    if (!tracked) {
      tracked = { role: role ?? 'assistant', order: [], parts: new Map() }
      this.messages.set(messageId, tracked)
    } else if (role) {
      tracked.role = role
    }
    return tracked
  }

  private render(tracked: TrackedMessage): string {
    const chunks: string[] = []
    for (const partId of tracked.order) {
      const text = tracked.parts.get(partId)
      if (text) chunks.push(text)
    }
    return chunks.join('\n')
  }

  private emitText(
    sessionId: string,
    messageId: string,
    tracked: TrackedMessage,
    ts: number
  ): void {
    this.emit({
      type: 'message',
      sessionId,
      messageId,
      message: { role: tracked.role, content: this.render(tracked), ts },
    })
  }

  private handleEvent(ev: V2Event): void {
    const type = ev.type as string
    const data = (ev as { data?: Record<string, unknown> }).data ?? {}
    switch (type) {
      case 'session.inbox.enqueued': {
        const sessionId = (data.sessionID as string) ?? ''
        const messageID = (data.inboxID as string) ?? ''
        const item = data.item as { payload?: { text?: string } } | undefined
        if (!messageID) return
        const tracked = this.ensureTracked(messageID, 'user')
        const text = item?.payload?.text ?? ''
        tracked.parts.set(messageID, text)
        if (!tracked.order.includes(messageID)) tracked.order.push(messageID)
        this.emitText(sessionId, messageID, tracked, Date.now())
        return
      }
      case 'session.next.prompted': {
        const sessionId = (data.sessionID as string) ?? ''
        const messageID = (data.messageID as string) ?? ''
        const prompt = data.prompt as { text?: string } | undefined
        if (!messageID) return
        const tracked = this.ensureTracked(messageID, 'user')
        const text = prompt?.text ?? (data.text as string) ?? ''
        tracked.parts.set(messageID, text)
        if (!tracked.order.includes(messageID)) tracked.order.push(messageID)
        this.emitText(sessionId, messageID, tracked, Date.now())
        return
      }
      case 'session.text.started':
      case 'session.text.delta':
      case 'session.text.ended':
      case 'session.next.text.started':
      case 'session.next.text.delta':
      case 'session.next.text.ended': {
        const sessionId = (data.sessionID as string) ?? ''
        const messageId = (data.assistantMessageID as string) ?? ''
        const textId = (data.ordinal !== undefined ? String(data.ordinal) : (data.textID as string) ?? messageId)
        if (!messageId) return
        const tracked = this.ensureTracked(messageId)
        if (!tracked.order.includes(textId)) tracked.order.push(textId)
        if (typeof data.text === 'string') {
          tracked.parts.set(textId, data.text)
        } else if (typeof data.delta === 'string') {
          tracked.parts.set(textId, (tracked.parts.get(textId) ?? '') + data.delta)
        }
        this.emitText(sessionId, messageId, tracked, (data.timestamp as number) ?? Date.now())
        return
      }
      case 'session.execution.succeeded': {
        this.emit({
          type: 'status',
          sessionId: (data.sessionID as string) ?? '',
          busy: false,
        })
        return
      }
      case 'session.execution.started': {
        this.emit({
          type: 'status',
          sessionId: (data.sessionID as string) ?? '',
          busy: true,
        })
        return
      }
      case 'session.step.failed':
      case 'session.execution.failed':
      case 'session.next.step.failed':
      case 'session.error': {
        this.emit({
          type: 'error',
          sessionId: (data.sessionID as string) ?? '',
          error: summarizeError(data.error),
        })
        return
      }
      default:
        return
    }
  }

  private emit(event: SessionEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event)
      } catch {
        /* listener errors must not break the pump */
      }
    }
  }

  private async pumpEvents(): Promise<void> {
    const client = this.client
    if (!client) return
    const controller = new AbortController()
    this.streamAbort = () => controller.abort()
    try {
      const sub = await client.v2.event.subscribe({
        signal: controller.signal,
      })
      const stream = sub.stream
      for await (const ev of stream) {
        this.handleEvent(ev)
      }
    } catch (err) {
      if (!(err instanceof Error) || err.name !== 'AbortError') {
        console.error('[engine] event stream error:', err)
      }
    } finally {
      this.streamAbort = undefined
    }
  }
}
