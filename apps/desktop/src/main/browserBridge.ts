import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { randomBytes } from 'crypto'
import { existsSync } from 'fs'
import { mkdir, readFile, readdir, writeFile } from 'fs/promises'
import { basename, join } from 'path'
import type { WebContentsView } from 'electron'

/**
 * Локальный мост к встроенному браузеру. Нужен, чтобы агент мог сам читать
 * страницы и выгружать отчёты без ручных скриншотов. По умолчанию включён,
 * слушает только 127.0.0.1 и требует токен из browser-bridge.json.
 * Отключается маркером `browser-bridge-off` в каталоге данных или
 * переменной MILUTTI_BROWSER_BRIDGE=0.
 */
export interface BrowserBridgeOptions {
  userDataDir: string
  downloadsDir: string
  getView: () => WebContentsView | null
  showBrowser: () => void
  port?: number
}

export interface BrowserBridgeControl {
  port: number
  close: () => void
}

interface BridgeAuth {
  port: number
  token: string
}

interface CollectedLogRow {
  key: string
  time: string
  model: string
  usage: string
  cost: number
  costText: string
}

const LOGS_COLLECT_INTERVAL_MS = 20000
const LOGS_URL_PART = 'console.proxyapi.ru/logs'

const READ_SCRIPT = `(() => {
  const text = (document.body && document.body.innerText) || ''
  const tables = Array.from(document.querySelectorAll('table')).map((t) =>
    Array.from(t.querySelectorAll('tr')).map((r) =>
      Array.from(r.querySelectorAll('th,td')).map((c) => (c.innerText || '').trim())
    )
  )
  const fields = Array.from(document.querySelectorAll('input,button')).map((el) => ({
    tag: el.tagName,
    type: el.type || '',
    name: el.name || '',
    id: el.id || '',
    placeholder: el.placeholder || '',
    text: (el.innerText || el.value || '').trim().slice(0, 80),
    title: el.getAttribute('title') || '',
    aria: el.getAttribute('aria-label') || '',
    cls: String(el.className || '').slice(0, 80)
  }))
  return JSON.stringify({ url: location.href, title: document.title, text, tables, fields })
})()`

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  })
  res.end(payload)
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > 65536) {
        reject(new Error('Слишком большой запрос'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) return resolve({})
      try {
        const parsed: unknown = JSON.parse(raw)
        resolve(parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {})
      } catch {
        reject(new Error('Некорректный JSON'))
      }
    })
    req.on('error', reject)
  })
}

function clickScript(selector?: string, text?: string, index?: number): string {
  const sel = selector ? JSON.stringify(selector) : 'null'
  const needle = text ? JSON.stringify(text) : 'null'
  const idx = typeof index === 'number' ? JSON.stringify(index) : 'null'
  return `(() => {
  const sel = ${sel}
  const needle = ${needle}
  const idx = ${idx}
  let el = null
  if (sel) {
    try { el = document.querySelector(sel) } catch { return 'invalid-selector' }
  }
  if (!el && needle) {
    const nodes = Array.from(document.querySelectorAll('button, a, [role="button"], input[type="button"]'))
    el = nodes.find((n) => ((n.innerText || n.value || '').trim()).includes(needle)) || null
  }
  if (!el && idx !== null) {
    el = document.querySelectorAll('button')[idx] || null
  }
  if (!el) return 'not-found'
  el.scrollIntoView({ block: 'center' })
  el.click()
  return 'clicked'
})()`
}

function typeScript(selector: string, text: string): string {
  const sel = JSON.stringify(selector)
  const value = JSON.stringify(text)
  return `(() => {
  const el = document.querySelector(${sel})
  if (!el) return 'not-found'
  el.scrollIntoView({ block: 'center' })
  el.focus()
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set
  if (setter) setter.call(el, ${value})
  else el.value = ${value}
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return 'typed'
})()`
}

function parseCost(raw: string): number | null {
  const cleaned = raw.replace(/\u00a0|\s/g, '').replace('₽', '').replace(',', '.')
  const value = Number.parseFloat(cleaned)
  return Number.isFinite(value) ? value : null
}

function extractLogRows(tables: string[][][]): CollectedLogRow[] {
  const first = tables[0]
  if (!first || first.length < 2) return []
  const out: CollectedLogRow[] = []
  for (const row of first.slice(1)) {
    if (row.length < 6) continue
    const time = (row[0] || '').trim()
    const costText = (row[5] || '').trim()
    const cost = parseCost(costText)
    if (!/UTC/.test(time) || cost === null) continue
    out.push({
      key: `${time}|${cost.toFixed(4)}`,
      time,
      model: (row[1] || '').trim(),
      usage: (row[4] || '').replace(/\n/g, ' ').trim(),
      cost,
      costText
    })
  }
  return out
}

function isAuthorized(req: IncomingMessage, token: string): boolean {
  const header = req.headers['x-milutti-bridge-token']
  const value = Array.isArray(header) ? header[0] : header
  return typeof value === 'string' && value.length === token.length && value === token
}

export async function startBrowserBridge(options: BrowserBridgeOptions): Promise<BrowserBridgeControl | null> {
  const enabled =
    process.env.MILUTTI_BROWSER_BRIDGE !== '0' &&
    !existsSync(join(options.userDataDir, 'browser-bridge-off'))
  if (!enabled) return null

  const port = options.port ?? 4015
  const authPath = join(options.userDataDir, 'browser-bridge.json')
  await mkdir(options.downloadsDir, { recursive: true })
  await mkdir(options.userDataDir, { recursive: true })

  const token = randomBytes(24).toString('hex')
  const auth: BridgeAuth = { port, token }
  await writeFile(authPath, JSON.stringify(auth, null, 2), { encoding: 'utf8', mode: 0o600 })

  // Накопление строк логов кабинета: кабинет показывает только последние
  // 100 запросов, поэтому снимаем таблицу периодически и храним уникальные строки.
  const logsPath = join(options.downloadsDir, 'proxyapi-logs.json')
  const collected = new Map<string, CollectedLogRow>()
  try {
    const stored = JSON.parse(await readFile(logsPath, 'utf8')) as CollectedLogRow[]
    for (const row of stored) {
      const key = `${row.time}|${row.cost.toFixed(4)}`
      collected.set(key, { ...row, key })
    }
  } catch {
    /* файл ещё не создан */
  }
  let logsWriting = false
  const persistLogs = (): void => {
    if (logsWriting) return
    logsWriting = true
    const rows = Array.from(collected.values()).sort((a, b) => a.time.localeCompare(b.time))
    void writeFile(logsPath, JSON.stringify(rows, null, 1), 'utf8')
      .catch(() => {})
      .finally(() => {
        logsWriting = false
      })
  }
  let collecting = false
  const collectLogs = async (): Promise<void> => {
    if (collecting) return
    const wc = options.getView()?.webContents
    if (!wc || !wc.getURL().includes(LOGS_URL_PART)) return
    collecting = true
    try {
      const raw = await wc.executeJavaScript(READ_SCRIPT)
      const parsed = JSON.parse(String(raw)) as { tables: string[][][] }
      let added = false
      for (const row of extractLogRows(parsed.tables)) {
        if (!collected.has(row.key)) {
          collected.set(row.key, row)
          added = true
        }
      }
      if (added) persistLogs()
    } catch {
      /* страница в процессе перезагрузки */
    } finally {
      collecting = false
    }
  }
  const collectorTimer = setInterval(() => {
    void collectLogs()
  }, LOGS_COLLECT_INTERVAL_MS)
  void collectLogs()

  const server: Server = createServer((req, res) => {
    void (async () => {
      if (!isAuthorized(req, token)) {
        sendJson(res, 401, { ok: false, error: 'Нет доступа' })
        return
      }
      const url = new URL(req.url || '/', `http://127.0.0.1:${port}`)
      const path = url.pathname
      const view = options.getView()
      const wc = view?.webContents

      if (path === '/health' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, ready: Boolean(wc) })
        return
      }
      if (path === '/state' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          ready: Boolean(wc),
          url: wc?.getURL() ?? '',
          title: wc?.getTitle() ?? ''
        })
        return
      }
      if (path === '/navigate' && req.method === 'POST') {
        const body = await readBody(req)
        const target = typeof body.url === 'string' ? body.url : ''
        if (!/^https?:\/\//i.test(target) || !wc) {
          sendJson(res, 400, { ok: false, error: 'Некорректный адрес или браузер не открыт' })
          return
        }
        await wc.loadURL(target)
        sendJson(res, 200, { ok: true, url: wc.getURL() })
        return
      }
      if (path === '/read' && req.method === 'GET') {
        if (!wc) {
          sendJson(res, 400, { ok: false, error: 'Браузер не открыт' })
          return
        }
        const raw = await wc.executeJavaScript(READ_SCRIPT)
        const parsed = JSON.parse(String(raw)) as {
          url: string
          title: string
          text: string
          tables: string[][][]
          fields: Array<{
            tag: string
            type: string
            name: string
            id: string
            placeholder: string
            text: string
            title: string
            aria: string
            cls: string
          }>
        }
        const maxChars = Number(url.searchParams.get('maxChars') ?? 80000)
        sendJson(res, 200, { ...parsed, text: parsed.text.slice(0, maxChars) })
        return
      }
      if (path === '/click' && req.method === 'POST') {
        const body = await readBody(req)
        const selector = typeof body.selector === 'string' ? body.selector : undefined
        const text = typeof body.text === 'string' ? body.text : undefined
        const index = typeof body.index === 'number' ? body.index : undefined
        if ((!selector && !text && index === undefined) || !wc) {
          sendJson(res, 400, { ok: false, error: 'Нужен selector, text или index' })
          return
        }
        const result = await wc.executeJavaScript(clickScript(selector, text, index))
        sendJson(res, 200, { ok: result === 'clicked', result: String(result) })
        return
      }
      if (path === '/open' && req.method === 'POST') {
        // Подключаем скрытый WebContentsView: он не мешает интерфейсу, но
        // уже умеет загружать страницы, читать их и нажимать кнопки.
        options.showBrowser()
        sendJson(res, 200, { ok: true, ready: Boolean(options.getView()) })
        return
      }
      if (path === '/type' && req.method === 'POST') {
        const body = await readBody(req)
        const selector = typeof body.selector === 'string' ? body.selector : ''
        const text = typeof body.text === 'string' ? body.text : ''
        if (!selector || !wc) {
          sendJson(res, 400, { ok: false, error: 'Нужен selector и открытый браузер' })
          return
        }
        const result = await wc.executeJavaScript(typeScript(selector, text))
        sendJson(res, 200, { ok: result === 'typed', result: String(result) })
        return
      }
      if (path === '/downloads' && req.method === 'GET') {
        const entries = await readdir(options.downloadsDir, { withFileTypes: true })
        const files = entries
          .filter((e) => e.isFile())
          .map((e) => e.name)
          .sort()
        sendJson(res, 200, { ok: true, files })
        return
      }
      if (path.startsWith('/download/') && req.method === 'GET') {
        const name = decodeURIComponent(path.slice('/download/'.length))
        if (name !== basename(name) || name.includes('..')) {
          sendJson(res, 400, { ok: false, error: 'Некорректное имя файла' })
          return
        }
        const file = join(options.downloadsDir, name)
        if (!existsSync(file)) {
          sendJson(res, 404, { ok: false, error: 'Файл не найден' })
          return
        }
        const content = await readFile(file, 'utf8')
        sendJson(res, 200, { ok: true, name, content })
        return
      }
      if (path === '/logs' && req.method === 'GET') {
        await collectLogs()
        const rows = Array.from(collected.values()).sort((a, b) => a.time.localeCompare(b.time))
        const total = rows.reduce((sum, r) => sum + r.cost, 0)
        const since = url.searchParams.get('since') ?? ''
        const filtered = since ? rows.filter((r) => r.time >= since) : rows
        sendJson(res, 200, {
          ok: true,
          count: filtered.length,
          total: Number(filtered.reduce((sum, r) => sum + r.cost, 0).toFixed(4)),
          allTotal: Number(total.toFixed(4)),
          rows: filtered
        })
        return
      }
      if (path === '/screenshot' && req.method === 'GET') {
        if (!wc) {
          sendJson(res, 400, { ok: false, error: 'Браузер не открыт' })
          return
        }
        const image = await wc.capturePage()
        sendJson(res, 200, { ok: true, png: image.toPNG().toString('base64') })
        return
      }
      sendJson(res, 404, { ok: false, error: 'Маршрут не найден' })
    })().catch((err) => {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) })
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject)
      resolve()
    })
  })

  return {
    port,
    close: () => {
      clearInterval(collectorTimer)
      persistLogs()
      server.close()
    }
  }
}
