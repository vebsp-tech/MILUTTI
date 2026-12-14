import { app, BrowserWindow } from 'electron'
import { autoUpdater, type UpdateInfo } from 'electron-updater'
import { IPC, type UpdateStatus } from '@milutti/shared'

let lastStatus: UpdateStatus = { state: 'idle' }

function broadcast(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(IPC.UpdateEvents, lastStatus)
  }
}

function setStatus(next: UpdateStatus): UpdateStatus {
  lastStatus = next
  broadcast()
  return lastStatus
}

function errorStatus(err: unknown): UpdateStatus {
  return setStatus({ state: 'error', error: err instanceof Error ? err.message : String(err) })
}

function notesOf(info: UpdateInfo): string | undefined {
  const raw = typeof info.releaseNotes === 'string' ? info.releaseNotes : ''
  const clean = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  return clean || undefined
}

export function updaterStatus(): UpdateStatus {
  return lastStatus
}

export function initUpdater(): void {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('checking-for-update', () => {
    setStatus({ state: 'checking' })
  })
  autoUpdater.on('update-available', (info) => {
    setStatus({ state: 'available', version: info.version, releaseNotes: notesOf(info) })
  })
  autoUpdater.on('update-not-available', () => {
    setStatus({ state: 'not-available' })
  })
  autoUpdater.on('download-progress', (p) => {
    setStatus({ state: 'downloading', version: lastStatus.version, progress: p.percent })
  })
  autoUpdater.on('update-downloaded', (info) => {
    setStatus({ state: 'downloaded', version: info.version, releaseNotes: notesOf(info) })
  })
  autoUpdater.on('error', (err) => {
    setStatus({ state: 'error', error: err.message })
  })
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (!app.isPackaged) {
    return setStatus({ state: 'not-available' })
  }
  try {
    await autoUpdater.checkForUpdates()
    return lastStatus
  } catch (err) {
    return errorStatus(err)
  }
}

export async function downloadUpdate(): Promise<UpdateStatus> {
  if (!app.isPackaged) {
    return setStatus({ state: 'not-available' })
  }
  try {
    await autoUpdater.downloadUpdate()
    return lastStatus
  } catch (err) {
    return errorStatus(err)
  }
}

export function installUpdate(): void {
  autoUpdater.quitAndInstall(true, true)
}
