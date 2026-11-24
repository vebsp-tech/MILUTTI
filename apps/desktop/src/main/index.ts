import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { IPC } from '@svoy/shared'
import { OpencodeEngine } from '@svoy/engine'

try {
  process.loadEnvFile(join(process.cwd(), '.env'))
} catch {
  try {
    process.loadEnvFile(join(process.cwd(), '..', '..', '.env'))
  } catch {
    /* .env is optional */
  }
}

const engine = new OpencodeEngine()

function engineStatusPayload(): { state: string; port?: number } {
  const status = engine.status()
  return { state: status.state, port: status.port }
}

function engineOptions(): Parameters<OpencodeEngine['start']>[0] {
  const opts: Parameters<OpencodeEngine['start']>[0] = { cwd: process.cwd() }
  if (process.env.OPENAI_API_KEY) {
    opts.provider = { name: 'openai', apiKey: process.env.OPENAI_API_KEY }
    opts.defaultModel = process.env.OPENCODE_MODEL ?? 'openai/gpt-5.4-mini'
  }
  return opts
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: true,
      contextIsolation: true
    }
  })

  win.once('ready-to-show', () => win.show())

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  ipcMain.handle(IPC.Ping, (_e, req: { nonce: number }) => ({
    nonce: req.nonce,
    pong: 'pong',
    ts: Date.now()
  }))

  ipcMain.handle(IPC.EngineStatus, () => engineStatusPayload())
  ipcMain.handle(IPC.EngineStart, async () => {
    if (engine.state() === 'running') return engineStatusPayload()
    try {
      await engine.start(engineOptions())
    } catch (err) {
      console.error('[engine] start failed:', err)
    }
    return engineStatusPayload()
  })
  ipcMain.handle(IPC.EngineStop, async () => {
    try {
      await engine.stop()
    } catch (err) {
      console.error('[engine] stop failed:', err)
    }
    return engineStatusPayload()
  })

  ipcMain.handle(IPC.SessionCreate, (_e, title: string) =>
    engine.createSession(title)
  )
  ipcMain.handle(IPC.SessionList, () => engine.listSessions())
  ipcMain.handle(IPC.SessionSend, (_e, sessionId: string, content: string) =>
    engine.sendMessage(sessionId, content)
  )
  ipcMain.handle(IPC.SessionInterrupt, (_e, sessionId: string) =>
    engine.interruptSession(sessionId)
  )

  engine.onEvent((event) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.SessionEvents, event)
    }
  })

  void engine.start(engineOptions()).then(
    (handle) => {
      console.log(`[engine] auto-started on port ${handle.port}`)
    },
    (err) => {
      console.error('[engine] auto-start failed:', err)
    }
  )

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', async (e) => {
  if (engine.state() === 'running' || engine.state() === 'starting') {
    e.preventDefault()
    try {
      await engine.stop()
    } finally {
      app.quit()
    }
  }
})
