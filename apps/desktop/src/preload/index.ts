import { contextBridge, ipcRenderer } from 'electron'
import { IPC, IPC_API_KEY, type IpcApi, type SessionEvent } from '@svoy/shared'

const api: IpcApi = {
  ping: (req) => ipcRenderer.invoke(IPC.Ping, req),
  engineStart: () => ipcRenderer.invoke(IPC.EngineStart),
  engineStop: () => ipcRenderer.invoke(IPC.EngineStop),
  engineStatus: () => ipcRenderer.invoke(IPC.EngineStatus),
  sessionCreate: (title) => ipcRenderer.invoke(IPC.SessionCreate, title),
  sessionList: () => ipcRenderer.invoke(IPC.SessionList),
  sessionSend: (sessionId, content) =>
    ipcRenderer.invoke(IPC.SessionSend, sessionId, content),
  sessionInterrupt: (sessionId) =>
    ipcRenderer.invoke(IPC.SessionInterrupt, sessionId),
  onSessionEvent: (listener: (event: SessionEvent) => void) => {
    const handler = (_e: unknown, event: SessionEvent): void => listener(event)
    ipcRenderer.on(IPC.SessionEvents, handler)
    return () => ipcRenderer.removeListener(IPC.SessionEvents, handler)
  }
}

contextBridge.exposeInMainWorld(IPC_API_KEY, api)
