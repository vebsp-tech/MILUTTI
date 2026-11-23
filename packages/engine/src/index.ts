export interface EngineOptions {
  cwd: string
  port?: number
}

export interface EngineHandle {
  pid?: number
  port?: number
}

export type EngineLifecycleState = 'stopped' | 'starting' | 'running' | 'stopping' | 'error'

export interface EngineLike {
  start(options: EngineOptions): Promise<EngineHandle>
  stop(): Promise<void>
  state(): EngineLifecycleState
}

export const ENGINE_PLACEHOLDER = true

export class PlaceholderEngine implements EngineLike {
  private currentState: EngineLifecycleState = 'stopped'

  async start(_options: EngineOptions): Promise<EngineHandle> {
    this.currentState = 'running'
    return {}
  }

  async stop(): Promise<void> {
    this.currentState = 'stopped'
  }

  state(): EngineLifecycleState {
    return this.currentState
  }
}
