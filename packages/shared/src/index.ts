export const IPC = {
  Ping: 'ping',
  EngineStart: 'engine:start',
  EngineStop: 'engine:stop',
  EngineStatus: 'engine:status',
  SessionCreate: 'session:create',
  SessionList: 'session:list',
  SessionSend: 'session:send',
  SessionInterrupt: 'session:interrupt',
  SessionEvents: 'session:events',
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
}

export interface SessionMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  ts: number
}

export type SessionEvent =
  | { type: 'message'; sessionId: string; messageId: string; message: SessionMessage }
  | { type: 'status'; sessionId: string; busy: boolean }
  | { type: 'error'; sessionId: string; error: string }

export interface IpcApi {
  ping(req: PingRequest): Promise<PingResponse>
  engineStart(): Promise<EngineStatus>
  engineStop(): Promise<EngineStatus>
  engineStatus(): Promise<EngineStatus>
  sessionCreate(title: string): Promise<SessionInfo>
  sessionList(): Promise<SessionInfo[]>
  sessionSend(sessionId: string, content: string): Promise<void>
  sessionInterrupt(sessionId: string): Promise<void>
  onSessionEvent(listener: (event: SessionEvent) => void): () => void
}

export const IPC_API_KEY = '__svoyIpcApi__'
