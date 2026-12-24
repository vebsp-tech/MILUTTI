import { contextBridge, ipcRenderer } from 'electron'
import { IPC, IPC_API_KEY, type IpcApi, type SessionEvent, type AppSettings, type UpdateStatus, type BrowserBounds, type BrowserEvent, type AccountStatus, type AccountEvent, type PlanSnapshot, type QuestionEvent, type ProviderId } from '@milutti/shared'

const api: IpcApi = {
  ping: (req) => ipcRenderer.invoke(IPC.Ping, req),
  engineStart: () => ipcRenderer.invoke(IPC.EngineStart),
  engineStop: () => ipcRenderer.invoke(IPC.EngineStop),
  engineStatus: () => ipcRenderer.invoke(IPC.EngineStatus),
  sessionCreate: (title, directory) =>
    ipcRenderer.invoke(IPC.SessionCreate, title, directory),
  sessionList: (directory) => ipcRenderer.invoke(IPC.SessionList, directory),
  sessionSend: (sessionId, content, files) =>
    ipcRenderer.invoke(IPC.SessionSend, sessionId, content, files ?? undefined),
  sessionInterrupt: (sessionId) =>
    ipcRenderer.invoke(IPC.SessionInterrupt, sessionId),
  sessionRename: (sessionId, title, directory) =>
    ipcRenderer.invoke(IPC.SessionRename, sessionId, title, directory),
  sessionMessages: (sessionId, directory) =>
    ipcRenderer.invoke(IPC.SessionMessages, sessionId, directory),
  sessionDelete: (sessionId) => ipcRenderer.invoke(IPC.SessionDelete, sessionId),
  sessionModelGet: (sessionId) => ipcRenderer.invoke(IPC.SessionModel, sessionId),
  sessionModelSet: (sessionId, model) =>
    ipcRenderer.invoke(IPC.SessionModel, sessionId, model),
  sessionModelsMigrate: (targetModel: string) =>
    ipcRenderer.invoke(IPC.SessionModelsMigrate, targetModel),
  sessionFallbackSet: (chain) => ipcRenderer.invoke(IPC.SessionFallbackSet, chain),
  modelList: () => ipcRenderer.invoke(IPC.ModelList),
  modelsFetch: (provider: ProviderId, apiKey: string) =>
    ipcRenderer.invoke(IPC.ModelsFetch, provider, apiKey),
  clipboardWrite: (text: string) => ipcRenderer.invoke(IPC.ClipboardWrite, text),
  balanceGet: () => ipcRenderer.invoke(IPC.BalanceGet),
  billingHistory: () => ipcRenderer.invoke(IPC.BillingHistory),
  onSessionEvent: (listener: (event: SessionEvent) => void) => {
    const handler = (_e: unknown, event: SessionEvent): void => listener(event)
    ipcRenderer.on(IPC.SessionEvents, handler)
    return () => ipcRenderer.removeListener(IPC.SessionEvents, handler)
  },
  projectList: () => ipcRenderer.invoke(IPC.ProjectList),
  projectAdd: () => ipcRenderer.invoke(IPC.ProjectAdd),
  projectRemove: (id) => ipcRenderer.invoke(IPC.ProjectRemove, id),
  projectRename: (id, name) => ipcRenderer.invoke(IPC.ProjectRename, id, name),
  setTheme: (mode) => ipcRenderer.invoke(IPC.ThemeSet, mode),
  settingsGet: () => ipcRenderer.invoke(IPC.SettingsGet),
  settingsSave: (settings: AppSettings) => ipcRenderer.invoke(IPC.SettingsSave, settings),
  onThemeEvent: (listener: (mode: 'light' | 'dark') => void) => {
    const handler = (_e: unknown, mode: 'light' | 'dark'): void => listener(mode)
    ipcRenderer.on(IPC.ThemeEvents, handler)
    return () => ipcRenderer.removeListener(IPC.ThemeEvents, handler)
  },
  updateCheck: () => ipcRenderer.invoke(IPC.UpdateCheck),
  updateDownload: () => ipcRenderer.invoke(IPC.UpdateDownload),
  updateInstall: () => ipcRenderer.invoke(IPC.UpdateInstall),
  onUpdateEvent: (listener: (status: UpdateStatus) => void) => {
    const handler = (_e: unknown, status: UpdateStatus): void => listener(status)
    ipcRenderer.on(IPC.UpdateEvents, handler)
    return () => ipcRenderer.removeListener(IPC.UpdateEvents, handler)
  },
  speechTranscribe: (audio: { data: ArrayBuffer; mime: string }) =>
    ipcRenderer.invoke(IPC.SpeechTranscribe, audio),
  browserShow: (bounds: BrowserBounds) => ipcRenderer.invoke(IPC.BrowserShow, bounds),
  browserHide: () => ipcRenderer.invoke(IPC.BrowserHide),
  browserNavigate: (url: string) => ipcRenderer.invoke(IPC.BrowserNavigate, url),
  browserBack: () => ipcRenderer.invoke(IPC.BrowserBack),
  browserForward: () => ipcRenderer.invoke(IPC.BrowserForward),
  browserReload: () => ipcRenderer.invoke(IPC.BrowserReload),
  browserBounds: (bounds: BrowserBounds) => ipcRenderer.invoke(IPC.BrowserBounds, bounds),
  onBrowserEvent: (listener: (event: BrowserEvent) => void) => {
    const handler = (_e: unknown, event: BrowserEvent): void => listener(event)
    ipcRenderer.on(IPC.BrowserEvents, handler)
    return () => ipcRenderer.removeListener(IPC.BrowserEvents, handler)
  },
  adminStatus: () => ipcRenderer.invoke(IPC.AdminStatus),
  soundPlay: () => ipcRenderer.invoke(IPC.SoundPlay),
  accountStatus: () => ipcRenderer.invoke(IPC.AccountStatus),
  accountLoginStart: () => ipcRenderer.invoke(IPC.AccountLoginStart),
  accountLoginCancel: () => ipcRenderer.invoke(IPC.AccountLoginCancel),
  accountLogout: () => ipcRenderer.invoke(IPC.AccountLogout),
  accountOpenUrl: (url: string) => ipcRenderer.invoke(IPC.AccountOpenUrl, url),
  onAccountEvent: (listener: (event: AccountEvent) => void) => {
    const handler = (_e: unknown, event: AccountEvent): void => listener(event)
    ipcRenderer.on(IPC.AccountEvents, handler)
    return () => ipcRenderer.removeListener(IPC.AccountEvents, handler)
  },
  planGet: () => ipcRenderer.invoke(IPC.PlanGet),
  questionReply: (id: string, answers: string[][]) =>
    ipcRenderer.invoke(IPC.QuestionReply, id, answers),
  questionReject: (id: string) => ipcRenderer.invoke(IPC.QuestionReject, id),
  onQuestionEvent: (listener: (event: QuestionEvent) => void) => {
    const handler = (_e: unknown, event: QuestionEvent): void => listener(event)
    ipcRenderer.on(IPC.QuestionEvents, handler)
    return () => ipcRenderer.removeListener(IPC.QuestionEvents, handler)
  },
  mediaImageGenerate: (req) => ipcRenderer.invoke(IPC.MediaImageGenerate, req),
  mediaVideoCreate: (req) => ipcRenderer.invoke(IPC.MediaVideoCreate, req),
  mediaVideoStatus: (id) => ipcRenderer.invoke(IPC.MediaVideoStatus, id),
  mediaSave: (req) => ipcRenderer.invoke(IPC.MediaSave, req),
  mediaLoad: (req) => ipcRenderer.invoke(IPC.MediaLoad, req),
  mediaFetch: (req) => ipcRenderer.invoke(IPC.MediaFetch, req),
  fileLoad: (req) => ipcRenderer.invoke(IPC.FileLoad, req),
  fontList: () => ipcRenderer.invoke(IPC.FontList),
  bannerCompose: (req) => ipcRenderer.invoke(IPC.BannerCompose, req),
  bannerPlaceProduct: (req) => ipcRenderer.invoke(IPC.BannerPlaceProduct, req),
  bannerInpaint: (req) => ipcRenderer.invoke(IPC.BannerInpaint, req),
  bannerCutProduct: (req) => ipcRenderer.invoke(IPC.BannerCutProduct, req)
}

contextBridge.exposeInMainWorld(IPC_API_KEY, api)
