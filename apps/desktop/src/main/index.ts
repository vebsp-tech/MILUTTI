import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { IPC } from '@svoy/shared'

let engineState = 'stopped'

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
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

  ipcMain.handle(IPC.EngineStatus, () => ({ state: engineState }))
  ipcMain.handle(IPC.EngineStart, () => {
    engineState = 'running'
    return { state: engineState }
  })
  ipcMain.handle(IPC.EngineStop, () => {
    engineState = 'stopped'
    return { state: engineState }
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
