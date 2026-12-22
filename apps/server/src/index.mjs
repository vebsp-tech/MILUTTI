import http from 'node:http'
import crypto from 'node:crypto'
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT ?? 4014)
const PUBLIC_ROOT = (process.env.MILUTTI_PUBLIC_URL ?? `http://127.0.0.1:${PORT}`).replace(/\/+$/, '')
const PROXY_BASE = (process.env.MILUTTI_PROXY_BASE_URL ?? 'https://api.proxyapi.ru').replace(/\/+$/, '')
const PROXY_KEY = process.env.PROXYAPI_API_KEY ?? ''
const DATA_DIR = resolve(process.env.MILUTTI_SERVER_DATA ?? join(HERE, '..', 'data'))
const STORE_FILE = join(DATA_DIR, 'store.json')
const SECRET_FILE = join(DATA_DIR, 'secret.key')
const SPEECH_MODEL = process.env.MILUTTI_SPEECH_MODEL ?? 'openai/gpt-4o-mini-transcribe'
const ADMIN_TOKEN = process.env.MILUTTI_ADMIN_TOKEN ?? ''

const jsonHeaders = { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' }

function b64url(value) {
  return Buffer.from(value).toString('base64url')
}

function sign(payload, secret) {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify(payload))
  const mac = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')
  return `${head}.${body}.${mac}`
}

function verify(token, secret) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [head, body, mac] = parts
  const expected = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')
  const a = Buffer.from(mac)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (typeof payload.exp === 'number' && payload.exp < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

async function loadJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return fallback
  }
}

async function saveJson(file, data) {
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}`
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
  await rename(tmp, file)
}

async function getSecret() {
  try {
    return (await readFile(SECRET_FILE, 'utf8')).trim()
  } catch {
    const secret = crypto.randomBytes(32).toString('hex')
    await mkdir(DATA_DIR, { recursive: true })
    await writeFile(SECRET_FILE, secret, 'utf8')
    return secret
  }
}

let store = await loadJson(STORE_FILE, { users: {}, devices: {}, emailCodes: {}, transactions: [] })
store.transactions ??= []
let writeQueue = Promise.resolve()
function mutate(fn) {
  const next = writeQueue.then(async () => {
    const result = fn(store)
    await saveJson(STORE_FILE, store)
    return result
  })
  writeQueue = next.catch(() => {})
  return next
}

const secret = await getSecret()
const now = () => Date.now()
const randomCode = () => crypto.randomBytes(4).toString('hex').toUpperCase()

// Наценка Milutti поверх стоимости провайдера. Цена для пользователя
// округляется вверх до целого рубля.
const MARKUP = 1.5
const userPrice = (cost) => Math.ceil(cost * MARKUP)

// Ориентировочная стоимость провайдера за изображение, ₽. Часть цен взята из
// фактических списаний, часть — оценка по каталогу (модели отмечены как новые
// бюджетные); уточняем по биллингу. Отсортировано по возрастанию.
const IMAGE_COST = {
  'tencent/hy-image-v3.5-preview': 2,
  'tencent/hy-world-2.1-panorama': 2.5,
  'recraft/recraft-v4.1-flash': 2.5,
  'black-forest-labs/flux-3-image-klein': 3,
  'krea/krea-2-medium-turbo': 4.5,
  'qwen/qwen-image-2.1-turbo': 5,
  'bytedance-seed/seedream-5-0-flash': 5,
  'qwen/qwen-image-3-pro': 5.72,
  'sourceful/riverflow-v2-fast': 6,
  'bytedance-seed/seedream-4.5': 10,
  'openai/gpt-image-2.6-flare': 12.34,
  'black-forest-labs/flux.2-klein-4b': 15,
  'microsoft/mai-image-2.7-flash': 15,
  'bytedance-seed/seedream-5-0-lite': 18.97,
  'openai/gpt-image-2.6-sunburst': 22.39
}

// Стоимость провайдера за 1 секунду видео по качествам, ₽. Отсортировано по
// минимальной цене: сначала бюджетные модели.
const VIDEO_COST = {
  'x-ai/grok-imagine-video-1.5-lite': { '480p': 2.74, '720p': 4.11, '1080p': 18.95 },
  'bytedance/seedance-2.0-mini': { '480p': 4, '720p': 8 },
  'google/veo-3.1-lite': { '720p': 4.11, '1080p': 6.74 },
  'x-ai/grok-imagine-video': { '480p': 6.74, '720p': 9.47 },
  'minimax/hailuo-3': { '480p': 6.74, '1080p': 11.58 },
  'alibaba/wan-3.0': { '480p': 6.74, '720p': 13.68, '1080p': 27.37 },
  'bytedance/seedance-2.0-fast': { '480p': 7, '720p': 16 },
  'alibaba/wan-3.0-prime': { '480p': 9.16, '720p': 18.95, '1080p': 37.89 },
  'google/veo-3.1-fast': { '720p': 11.58, '1080p': 13.68, '4K': 33.68 },
  'x-ai/grok-imagine-video-1.5': { '480p': 11.58, '720p': 18.95, '1080p': 33.68 },
  'bytedance/seedance-2.6': { '480p': 14, '720p': 54, '1080p': 132, '4K': 215 },
  'kwaivgi/kling-v4.0-flash': { '720p': 20 },
  'kwaivgi/kling-v4.0': { '720p': 33, '1080p': 50, '4K': 115 }
}

/** Приводим произвольный размер WxH к ближайшему качеству для оценки цены. */
function videoQualityFromSize(size, model) {
  const prices = VIDEO_COST[String(model)] ?? {}
  const key = String(size ?? '')
  if (key in prices) return key
  const height = Number(/^\s*\d+[x×]\s*(\d+)\s*$/i.exec(key)?.[1] ?? 0)
  if (!height) return '720p' in prices ? '720p' : (Object.keys(prices)[0] ?? '720p')
  if (height >= 2160 && '4K' in prices) return '4K'
  if (height >= 1080 && '1080p' in prices) return '1080p'
  if (height >= 720 && '720p' in prices) return '720p'
  return '480p' in prices ? '480p' : (Object.keys(prices)[0] ?? '720p')
}

function videoCost(model, size, duration) {
  const prices = VIDEO_COST[String(model)] ?? {}
  const perSecond = prices[videoQualityFromSize(size, model)] ?? Object.values(prices)[0] ?? 15
  return perSecond * Math.min(Math.max(Number(duration) || 4, 1), 20)
}

function imageCost(model, count) {
  return (IMAGE_COST[String(model)] ?? 15) * Math.min(Math.max(Number(count) || 1, 1), 4)
}

// Резервируем сумму до запроса к провайдеру, затем либо подтверждаем списание,
// либо возвращаем резерв при ошибке. mutate() сериализует запись в store.json.
async function billingReserve(userId, amount, meta) {
  return mutate((s) => {
    const user = s.users[userId]
    if (!user || (user.balance ?? 0) < amount) return null
    const entry = {
      id: crypto.randomUUID(), userId, amount, status: 'hold',
      type: meta.type, model: meta.model,
      ...(meta.jobId ? { jobId: meta.jobId } : {}),
      createdAt: now()
    }
    user.balance -= amount
    s.transactions.unshift(entry)
    return entry.id
  })
}

async function billingFinalize(userId, entryId, status) {
  await mutate((s) => {
    const entry = s.transactions.find((t) => t.id === entryId)
    if (!entry || entry.userId !== userId || entry.status !== 'hold') return
    if (status === 'charged') {
      entry.status = 'charged'
      entry.chargedAt = now()
    } else {
      entry.status = 'refunded'
      entry.refundedAt = now()
      const user = s.users[userId]
      if (user) user.balance += entry.amount
    }
  })
}

/** Привязываем уже созданную задачу к списанию — по ней вернём деньги при провале. */
async function billingAttachJob(userId, entryId, jobId, requestId) {
  if (!jobId && !requestId) return
  await mutate((s) => {
    const entry = s.transactions.find((t) => t.id === entryId)
    if (!entry || entry.userId !== userId) return
    if (jobId) entry.jobId = String(jobId)
    if (requestId) entry.requestId = String(requestId)
  })
}

async function billingGetRequestId(userId, jobId) {
  return mutate((s) => {
    const entry = s.transactions.find((t) => t.userId === userId && t.jobId === String(jobId))
    return entry?.requestId
  })
}

/** Подтверждаем резерв по фактической стоимости провайдера с учётом наценки. */
async function billingSettle(userId, entryId, actualAmount) {
  await mutate((s) => {
    const entry = s.transactions.find((t) => t.id === entryId)
    if (!entry || entry.userId !== userId || entry.status !== 'hold') return
    const amount = Math.max(0, Math.ceil(Number(actualAmount) || 0))
    const delta = amount - entry.amount
    const user = s.users[userId]
    if (user) {
      if (delta > 0) user.balance = Math.max(0, user.balance - delta)
      else if (delta < 0) user.balance += -delta
    }
    entry.amount = amount
    entry.status = 'charged'
    entry.chargedAt = now()
  })
}

/** Уточняем уже списанную сумму, когда провайдер сообщил точную цену запроса. */
async function billingSettleRequest(userId, requestId, actualAmount) {
  if (!requestId) return
  await mutate((s) => {
    const entry = s.transactions.find(
      (t) => t.userId === userId && t.requestId === String(requestId) && t.status === 'charged' && !t.settled
    )
    if (!entry) return
    const amount = Math.max(0, Math.ceil(Number(actualAmount) || 0))
    const delta = amount - entry.amount
    const user = s.users[userId]
    if (user) {
      if (delta > 0) user.balance = Math.max(0, user.balance - delta)
      else if (delta < 0) user.balance += -delta
    }
    entry.amount = amount
    entry.settled = true
    entry.settledAt = now()
  })
}

/** Возвращаем списание за задачу, которую провайдер не смог выполнить. Идемпотентно. */
async function billingRefundJob(userId, jobId) {
  if (!jobId) return false
  return mutate((s) => {
    const entry = s.transactions.find(
      (t) => t.userId === userId && t.jobId === String(jobId) && t.status === 'charged'
    )
    if (!entry) return false
    entry.status = 'refunded'
    entry.refundedAt = now()
    const user = s.users[userId]
    if (user) user.balance += entry.amount
    return true
  })
}

function accountOf(userId) {
  const user = store.users[userId]
  if (!user) return null
  return { id: user.id, email: user.email, plan: user.plan }
}

async function findOrCreateUser(email) {
  const normalized = email.trim().toLowerCase()
  const existing = Object.values(store.users).find((u) => u.email === normalized)
  if (existing) return existing
  const id = crypto.randomUUID()
  const user = { id, email: normalized, plan: process.env.MILUTTI_DEFAULT_PLAN ?? 'pro', createdAt: now() }
  store.users[id] = user
  return user
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body)
  res.writeHead(status, { ...jsonHeaders, ...headers })
  res.end(payload)
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function readJson(req) {
  const raw = await readBody(req)
  if (!raw.length) return {}
  try {
    return JSON.parse(raw.toString('utf8'))
  } catch {
    return {}
  }
}

function bearer(req) {
  const header = req.headers.authorization ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header)
  return match ? verify(match[1], secret) : null
}

async function proxyToProvider(req, res, targetPath) {
  if (!PROXY_KEY) return send(res, 503, { error: 'На сервере не настроен ключ платного провайдера' })
  const raw = await readBody(req)
  const headers = { authorization: `Bearer ${PROXY_KEY}` }
  if (req.headers['content-type']) headers['content-type'] = req.headers['content-type']
  if (req.headers['content-length']) headers['content-length'] = req.headers['content-length']
  let upstream
  try {
    upstream = await fetch(`${PROXY_BASE}/v1/${targetPath}`, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : raw,
      signal: AbortSignal.timeout(120000)
    })
  } catch (error) {
    return send(res, 502, { error: `Провайдер недоступен: ${error.message}` })
  }
  const buffer = Buffer.from(await upstream.arrayBuffer())
  res.writeHead(upstream.status, {
    'content-type': upstream.headers.get('content-type') ?? 'application/json',
    'access-control-allow-origin': '*'
  })
  res.end(buffer)
}

const devicePage = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Milutti — вход в приложение</title>
<style>body{font:16px system-ui,sans-serif;max-width:460px;margin:12vh auto;padding:24px;color:#eee;background:#17131f;border-radius:16px}
h1{font-size:22px}input,button{width:100%;box-sizing:border-box;padding:12px;margin:8px 0;border-radius:8px;border:1px solid #554a63;background:#241d30;color:#fff}
button{background:#7b4da8;border:0;cursor:pointer}#msg{min-height:24px;color:#d9b36a}</style></head>
<body><h1>Вход в Milutti</h1>
<p>Введи e-mail, получи код, затем подтверди код из приложения.</p>
<input id="email" type="email" placeholder="tvoi@pochta.ru" autocomplete="email">
<button id="send">Получить код</button>
<input id="code" inputmode="numeric" placeholder="Код из письма" maxlength="6">
<input id="userCode" placeholder="Код из приложения" maxlength="12" style="text-transform:uppercase">
<button id="confirm">Подтвердить</button><div id="msg"></div>
<script>
const $=id=>document.getElementById(id);const msg=t=>$('msg').textContent=t;
$('send').onclick=async()=>{const r=await fetch('/api/v1/auth/email/request',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('email').value})});msg((await r.json()).message||'Ошибка')};
$('confirm').onclick=async()=>{
  const r=await fetch('/api/v1/auth/email/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('email').value,code:$('code').value})});
  const j=await r.json();if(!r.ok){msg(j.error||'Ошибка');return}
  const c=await fetch('/api/v1/device/confirm',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userCode:$('userCode').value.trim().toUpperCase(),token:j.token})});
  const d=await c.json();msg(d.message||d.error||'Готово');
};
</script></body></html>`

async function handle(req, res) {
  const url = new URL(req.url ?? '/', PUBLIC_ROOT)
  const path = url.pathname

  if (req.method === 'OPTIONS') return send(res, 204, '')
  if (path === '/' || path === '/device') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    return res.end(devicePage)
  }

  if (path === '/api/v1/auth/cli/device/code' && req.method === 'POST') {
    const deviceCode = crypto.randomBytes(24).toString('base64url')
    const userCode = randomCode()
    await mutate((s) => {
      s.devices[deviceCode] = { deviceCode, userCode, status: 'pending', createdAt: now(), expiresAt: now() + 600000 }
    })
    return send(res, 200, {
      device_code: deviceCode,
      user_code: userCode,
      verification_uri: `${PUBLIC_ROOT}/device`,
      expires_in: 600,
      interval: 5
    })
  }

  if (path === '/api/v1/auth/cli/device/token' && req.method === 'POST') {
    const body = await readJson(req)
    const device = store.devices[body.device_code]
    if (!device || device.expiresAt < now()) return send(res, 400, { error: 'expired_token' })
    if (device.status === 'pending') return send(res, 400, { error: 'authorization_pending' })
    if (device.status === 'denied') return send(res, 400, { error: 'access_denied' })
    const user = store.users[device.userId]
    if (!user) return send(res, 400, { error: 'authorization_pending' })
    const token = sign({ sub: user.id, email: user.email, plan: user.plan, iat: now(), exp: now() + 30 * 86400000 }, secret)
    await mutate((s) => {
      delete s.devices[device.deviceCode]
    })
    return send(res, 200, {
      access_token: token,
      token_type: 'Bearer',
      expires_in: 30 * 86400,
      account: accountOf(user.id)
    })
  }

  if (path === '/api/v1/auth/email/request' && req.method === 'POST') {
    const { email } = await readJson(req)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email ?? ''))) return send(res, 400, { error: 'Некорректный e-mail' })
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
    await mutate((s) => {
      s.emailCodes[String(email).toLowerCase()] = { code, expiresAt: now() + 600000 }
    })
    console.log(`[milutti] код для ${email}: ${code}`)
    return send(res, 200, { message: 'Код отправлен на e-mail (в режиме разработки — в логе сервера)' })
  }

  if (path === '/api/v1/auth/email/verify' && req.method === 'POST') {
    const { email, code } = await readJson(req)
    const key = String(email ?? '').toLowerCase()
    const saved = store.emailCodes[key]
    if (!saved || saved.expiresAt < now() || saved.code !== String(code ?? '')) {
      return send(res, 400, { error: 'Неверный или просроченный код' })
    }
    const user = await mutate(() => findOrCreateUser(key))
    const token = sign({ sub: user.id, email: user.email, plan: user.plan, iat: now(), exp: now() + 86400000 }, secret)
    await mutate((s) => {
      delete s.emailCodes[key]
    })
    return send(res, 200, { token, account: accountOf(user.id) })
  }

  if (path === '/api/v1/device/confirm' && req.method === 'POST') {
    const { userCode, token } = await readJson(req)
    const claims = verify(token, secret)
    if (!claims?.sub) return send(res, 401, { error: 'Войти сначала нужно по e-mail' })
    const device = Object.values(store.devices).find((d) => d.userCode === String(userCode ?? '').toUpperCase())
    if (!device || device.expiresAt < now()) return send(res, 404, { error: 'Код не найден или устарел' })
    await mutate((s) => {
      s.devices[device.deviceCode].status = 'authorized'
      s.devices[device.deviceCode].userId = claims.sub
    })
    return send(res, 200, { message: 'Готово — вернись в приложение' })
  }

  if (path === '/api/v1/auth/cli/whoami' && req.method === 'GET') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Не авторизован' })
    const account = accountOf(claims.sub)
    if (!account) return send(res, 401, { error: 'Аккаунт не найден' })
    return send(res, 200, { ...account, planCode: claims.plan, subscriptionStatus: 'active' })
  }

  if (path === '/api/v1/auth/cli/logout' && req.method === 'POST') {
    const claims = bearer(req)
    if (claims) await mutate((s) => {
      if (s.revoked) s.revoked[claims.sub] = now()
    })
    return send(res, 200, { ok: true })
  }

  if (path === '/api/v1/me' && req.method === 'GET') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Не авторизован' })
    return send(res, 200, { account: accountOf(claims.sub) })
  }

  if (path === '/api/v1/billing/balance' && req.method === 'GET') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Не авторизован' })
    const user = store.users[claims.sub]
    return send(res, 200, { balance: user?.balance ?? null, plan: user?.plan, status: user?.plan ? 'active' : 'blocked' })
  }

  if (path === '/api/v1/billing/history' && req.method === 'GET') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Не авторизован' })
    const list = store.transactions
      .filter((t) => t.userId === claims.sub)
      .slice(0, 50)
      .map(({ id, type, model, amount, status, createdAt, chargedAt, refundedAt }) => ({
        id, type, model, amount, status, createdAt, chargedAt, refundedAt
      }))
    return send(res, 200, { ok: true, transactions: list })
  }

  // Пополнение баланса вручную (пока нет платёжного шлюза). Если задан
  // MILUTTI_ADMIN_TOKEN, требуется Bearer-токен; иначе доступ только локальный.
  if (path === '/api/v1/admin/balance' && req.method === 'POST') {
    if (ADMIN_TOKEN) {
      const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
      if (auth !== ADMIN_TOKEN) return send(res, 403, { error: 'Недостаточно прав' })
    }
    const body = await readJson(req)
    const email = String(body.email ?? '').trim().toLowerCase()
    const delta = Number(body.amount)
    if (!email || !Number.isFinite(delta) || delta === 0) {
      return send(res, 400, { error: 'Укажи email и ненулевую сумму' })
    }
    const found = Object.values(store.users).find((u) => u.email === email)
    if (!found) return send(res, 404, { error: 'Пользователь не найден' })
    await mutate((s) => {
      const user = s.users[found.id]
      user.balance = (user.balance ?? 0) + delta
      s.transactions.unshift({
        id: crypto.randomUUID(), userId: user.id, amount: delta, status: 'charged',
        type: 'topup', createdAt: now(), chargedAt: now()
      })
    })
    return send(res, 200, { ok: true, balance: store.users[found.id].balance })
  }

  if (path === '/api/v1/audio/transcriptions' && req.method === 'POST') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Нужна авторизация' })
    const raw = await readBody(req)
    const form = new FormData()
    const type = String(req.headers['content-type'] ?? 'audio/webm')
    form.append('file', new Blob([raw], { type }), 'audio.webm')
    form.append('model', SPEECH_MODEL)
    form.append('language', 'ru')
    const upstream = await fetch(`${PROXY_BASE}/v1/audio/transcriptions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${PROXY_KEY}` },
      body: form,
      signal: AbortSignal.timeout(120000)
    })
    const text = await upstream.text()
    return send(res, upstream.status, { text: safeText(text) })
  }

  // Генерация изображений. Возвращаем готовые data: URL — рендерер не должен
  // светить ключ провайдера и обращаться к чужому домену напрямую.
  if (path === '/api/v1/images/generations' && req.method === 'POST') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Нужна авторизация' })
    if (!PROXY_KEY) return send(res, 503, { error: 'На сервере не настроен ключ платного провайдера' })
    const body = await readJson(req)
    const payload = {
      model: String(body.model ?? 'openai/gpt-image-2.6-flare'),
      prompt: String(body.prompt ?? ''),
      n: Math.min(Math.max(Number(body.n) || 1, 1), 4),
      size: body.size ? String(body.size) : undefined
    }
    // Фото товара уходит в модель тем же способом, что и кадры видео:
    // без data: префикса, только base64.
    if (typeof body.image === 'string' && body.image.startsWith('data:image/')) {
      payload.image = body.image.slice(body.image.indexOf(',') + 1)
    }
    if (!payload.prompt.trim() && !payload.image) {
      return send(res, 400, { error: 'Опиши, что нужно нарисовать, или прикрепи фото' })
    }
    const amount = userPrice(imageCost(payload.model, payload.n))
    const entryId = await billingReserve(claims.sub, amount, { type: 'image', model: payload.model })
    if (!entryId) {
      return send(res, 402, { ok: false, error: `Недостаточно средств: нужно ${amount} ₽. Пополни баланс.` })
    }
    let upstream
    try {
      upstream = await fetch(`${PROXY_BASE}/v1/images/generations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${PROXY_KEY}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(180000)
      })
    } catch (error) {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, 502, { ok: false, error: `Провайдер недоступен: ${error.message}` })
    }
    const raw = await upstream.text()
    if (!upstream.ok) {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, upstream.status, { ok: false, error: providerError(raw) })
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, 502, { ok: false, error: 'Провайдер вернул не JSON' })
    }
    const images = []
    for (const item of Array.isArray(parsed.data) ? parsed.data : []) {
      if (typeof item?.b64_json === 'string') {
        images.push(`data:image/png;base64,${item.b64_json}`)
      } else if (typeof item?.url === 'string') {
        const downloaded = await downloadAsDataUrl(item.url, 'image/png')
        if (downloaded) images.push(downloaded)
      }
    }
    if (!images.length) {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, 502, { ok: false, error: 'Провайдер не вернул изображения' })
    }
    const actual = providerCost(parsed, upstream.headers) ?? imageCost(payload.model, payload.n)
    const charged = Math.ceil(actual * MARKUP)
    await billingSettle(claims.sub, entryId, charged)
    return send(res, 200, { ok: true, images, model: payload.model, cost: charged })
  }

  // Редактирование изображения (inpainting): маска задаёт область, которую
  // модель перерисовывает. Проксируем multipart-форму в провайдер.
  if (path === '/api/v1/images/edits' && req.method === 'POST') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Нужна авторизация' })
    if (!PROXY_KEY) return send(res, 503, { error: 'На сервере не настроен ключ платного провайдера' })
    const body = await readJson(req)
    const model = String(body.model ?? 'openai/gpt-image-2.6-flare')
    const prompt = String(body.prompt ?? '')
    const sources = Array.isArray(body.images) ? body.images : (body.image ? [body.image] : [])
    if (!prompt.trim() || !sources.length) {
      return send(res, 400, { error: 'Нужны описание изменений и исходное изображение' })
    }
    const amount = userPrice(imageCost(model, 1))
    const entryId = await billingReserve(claims.sub, amount, { type: 'image', model })
    if (!entryId) {
      return send(res, 402, { ok: false, error: `Недостаточно средств: нужно ${amount} ₽. Пополни баланс.` })
    }

    const asBlob = (dataUrl, fallbackName) => {
      const mime = dataUrl.slice(dataUrl.indexOf(':') + 1, dataUrl.indexOf(';')) || 'image/png'
      const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
      const ext = mime.split('/')[1]?.split('+')[0] ?? 'png'
      return [new Blob([bytes], { type: mime }), fallbackName.replace('{ext}', ext)]
    }
    const form = new FormData()
    form.set('model', model)
    form.set('prompt', prompt)
    for (const dataUrl of sources) {
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) continue
      const [blob, name] = asBlob(dataUrl, 'image.{ext}')
      form.set('image', blob, name)
    }
    if (typeof body.mask === 'string' && body.mask.startsWith('data:image/')) {
      const [blob, name] = asBlob(body.mask, 'mask.png')
      form.set('mask', blob, name)
    }
    if (body.size) form.set('size', String(body.size))
    if (body.n) form.set('n', String(Math.min(Math.max(Number(body.n) || 1, 1), 4)))

    let upstream
    try {
      upstream = await fetch(`${PROXY_BASE}/v1/images/edits`, {
        method: 'POST',
        headers: { authorization: `Bearer ${PROXY_KEY}` },
        body: form,
        signal: AbortSignal.timeout(180000)
      })
    } catch (error) {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, 502, { ok: false, error: `Провайдер недоступен: ${error.message}` })
    }
    const raw = await upstream.text()
    if (!upstream.ok) {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, upstream.status, { ok: false, error: providerError(raw) })
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, 502, { ok: false, error: 'Провайдер вернул не JSON' })
    }
    const out = []
    for (const item of Array.isArray(parsed.data) ? parsed.data : []) {
      if (typeof item?.b64_json === 'string') {
        out.push(`data:image/png;base64,${item.b64_json}`)
      } else if (typeof item?.url === 'string') {
        const downloaded = await downloadAsDataUrl(item.url, 'image/png')
        if (downloaded) out.push(downloaded)
      }
    }
    if (!out.length) {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, 502, { ok: false, error: 'Провайдер не вернул изображения' })
    }
    const actual = providerCost(parsed, upstream.headers) ?? imageCost(model, 1)
    const charged = Math.ceil(actual * MARKUP)
    await billingSettle(claims.sub, entryId, charged)
    return send(res, 200, { ok: true, images: out, model, cost: charged })
  }

  // Создание задачи на генерацию видео.
  if (path === '/api/v1/videos' && req.method === 'POST') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Нужна авторизация' })
    if (!PROXY_KEY) return send(res, 503, { error: 'На сервере не настроен ключ платного провайдера' })
    const body = await readJson(req)
    const payload = {
      model: String(body.model ?? 'bytedance/seedance-2.6'),
      prompt: String(body.prompt ?? '')
    }
    const size = body.size ? String(body.size) : ''
    if (size && /^\s*\d+\s*[x×]\s*\d+\s*$/i.test(size)) {
      payload.size = size.replace(/\s/g, '').replace('×', 'x')
    } else if (size) {
      payload.resolution = size
    }
    if (body.aspectRatio) payload.aspect_ratio = String(body.aspectRatio)
    if (body.duration) payload.seconds = Math.min(Math.max(Number(body.duration) || 4, 1), 20)
    if (body.generateAudio === false) payload.generate_audio = false
    // Кадры принимают не все модели — для остальных провайдер вернёт 400.
    const FRAMES_MODELS = new Set([
      'bytedance/seedance-2.0-mini',
      'bytedance/seedance-2.0-fast',
      'bytedance/seedance-2.6',
      'alibaba/wan-3.0',
      'alibaba/wan-3.0-prime'
    ])
    const frames = FRAMES_MODELS.has(payload.model) && Array.isArray(body.frames) ? body.frames : []
    const frameImages = frames
      .filter((f) => f && typeof f.dataUrl === 'string' && f.dataUrl.startsWith('data:image/'))
      .slice(0, 2)
      .map((f) => ({
        type: 'image_url',
        image_url: { url: f.dataUrl },
        frame_type: f.type === 'last_frame' ? 'last_frame' : 'first_frame'
      }))
    if (frameImages.length > 0) {
      payload.frame_images = frameImages
      // С входными кадрами форма берётся из картинки: явный размер и
      // соотношение сторон провайдер отклоняет.
      delete payload.resolution
      delete payload.size
      payload.aspect_ratio = 'adaptive'
    } else if (typeof body.image === 'string' && body.image.startsWith('data:')) {
      payload.image = body.image.slice(body.image.indexOf(',') + 1)
    }
    if (!payload.prompt.trim() && !payload.image && frameImages.length === 0) {
      return send(res, 400, { error: 'Опиши сцену или приложи картинку' })
    }
    const seconds = payload.seconds ?? 4
    const amount = userPrice(videoCost(payload.model, body.size, seconds))
    const entryId = await billingReserve(claims.sub, amount, { type: 'video', model: payload.model })
    if (!entryId) {
      return send(res, 402, { ok: false, error: `Недостаточно средств: нужно ${amount} ₽. Пополни баланс.` })
    }
    let upstream
    try {
      upstream = await fetch(`${PROXY_BASE}/v1/videos`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${PROXY_KEY}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(120000)
      })
    } catch (error) {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, 502, { ok: false, error: `Провайдер недоступен: ${error.message}` })
    }
    const raw = await upstream.text()
    if (!upstream.ok) {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, upstream.status, { ok: false, error: videoProviderError(raw) })
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      await billingFinalize(claims.sub, entryId, 'refunded')
      return send(res, 502, { ok: false, error: 'Провайдер вернул не JSON' })
    }
    // Провайдер списывает стоимость сразу при создании задачи — фиксируем.
    await billingFinalize(claims.sub, entryId, 'charged')
    const jobId = parsed.id ?? parsed.task_id ?? null
    const requestId = upstream.headers.get('x-request-id')
    await billingAttachJob(claims.sub, entryId, jobId, requestId)
    return send(res, 200, {
      ok: true,
      id: jobId,
      status: normalizeVideoStatus(parsed.status),
      cost: amount
    })
  }

  // Статус задачи; после завершения отдаём видео data: URL.
  const videoMatch = /^\/api\/v1\/videos\/([^/]+)$/.exec(path)
  if (videoMatch && req.method === 'GET') {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Нужна авторизация' })
    if (!PROXY_KEY) return send(res, 503, { error: 'На сервере не настроен ключ платного провайдера' })
    const id = encodeURIComponent(videoMatch[1])
    let upstream
    try {
      upstream = await fetch(`${PROXY_BASE}/v1/videos/${id}`, {
        headers: { authorization: `Bearer ${PROXY_KEY}` },
        signal: AbortSignal.timeout(60000)
      })
    } catch (error) {
      return send(res, 502, { ok: false, error: `Провайдер недоступен: ${error.message}` })
    }
    const raw = await upstream.text()
    if (!upstream.ok) return send(res, upstream.status, { ok: false, error: providerError(raw) })
    let parsed
    try { parsed = JSON.parse(raw) } catch { return send(res, 502, { ok: false, error: 'Провайдер вернул не JSON' }) }
    const status = normalizeVideoStatus(parsed.status)
    let videoUrl
    if (status === 'completed') {
      const remote = parsed.video_url ?? parsed.url ?? parsed.output
      if (typeof remote === 'string') {
        videoUrl = await downloadAsDataUrl(remote, 'video/mp4')
      } else {
        try {
          const content = await fetch(`${PROXY_BASE}/v1/videos/${id}/content`, {
            headers: { authorization: `Bearer ${PROXY_KEY}` },
            signal: AbortSignal.timeout(180000)
          })
          if (content.ok) {
            const buffer = Buffer.from(await content.arrayBuffer())
            if (buffer.length <= MEDIA_MAX_BYTES) videoUrl = `data:${content.headers.get('content-type') ?? 'video/mp4'};base64,${buffer.toString('base64')}`
          }
        } catch { /* статус вернём даже без файла */ }
      }
      // Видео оплачивается после завершения — уточняем списание по факту.
      const requestId = await billingGetRequestId(claims.sub, videoMatch[1])
      if (requestId) {
        const actual = providerCost(parsed, upstream.headers) ?? await requestCost(requestId)
        if (actual) await billingSettleRequest(claims.sub, requestId, actual * MARKUP)
      }
    }
    let message
    if (status === 'failed') {
      // Задача создана, но провайдер не выдал ролик — деньги возвращаем.
      await billingRefundJob(claims.sub, videoMatch[1])
      const rawError = parsed.error?.message ?? parsed.error ?? 'Генерация не удалась'
      message = videoProviderError(JSON.stringify({ error: rawError }))
    }
    return send(res, 200, {
      ok: true,
      id: parsed.id ?? videoMatch[1],
      status,
      url: videoUrl,
      error: message
    })
  }

  if (path.startsWith('/api/v1/llm/')) {
    const claims = bearer(req)
    if (!claims) return send(res, 401, { error: 'Нужна авторизация' })
    const rest = path.slice('/api/v1/llm/'.length)
    return proxyToProvider(req, res, `${rest}${url.search}`)
  }

  return send(res, 404, { error: 'Не найдено' })
}

function safeText(raw) {
  try {
    const parsed = JSON.parse(raw)
    return typeof parsed.text === 'string' ? parsed.text : raw
  } catch {
    return raw
  }
}

const MEDIA_MAX_BYTES = 40 * 1024 * 1024

function providerError(raw) {
  try {
    const parsed = JSON.parse(raw)
    return parsed?.error?.message ?? parsed?.error ?? parsed?.message ?? raw.slice(0, 300)
  } catch {
    return raw.slice(0, 300)
  }
}

/** Фактическая стоимость запроса, которую провайдер вернул в ответе. */
function providerCost(parsed, headers) {
  const usage = parsed?.usage ?? {}
  const value = Number(usage.cost_rub ?? usage.cost ?? headers?.get?.('x-cost-rub'))
  return Number.isFinite(value) && value > 0 ? value : undefined
}

/** Точная стоимость готовой задачи — провайдер отдаёт её по x-request-id. */
async function requestCost(requestId) {
  if (!requestId) return undefined
  try {
    const response = await fetch(
      `${PROXY_BASE}/proxyapi/requests/${encodeURIComponent(requestId)}`,
      { headers: { authorization: `Bearer ${PROXY_KEY}` }, signal: AbortSignal.timeout(20000) }
    )
    if (!response.ok) return undefined
    const data = await response.json()
    const value = Number(data.cost_rub ?? data.cost)
    return Number.isFinite(value) && value > 0 ? value : undefined
  } catch {
    return undefined
  }
}

/** Понятное сообщение об ошибке генерации видео вместо английского текста провайдера. */
function videoProviderError(raw) {
  const text = String(providerError(raw) ?? '')
  if (/copyright|audio.*restrict|restrict.*audio/i.test(text)) {
    return 'Провайдер заблокировал звук из-за авторских прав. Попробуй выключить звук или изменить описание — деньги за задачу возвращены.'
  }
  return text
}

function normalizeVideoStatus(status) {
  const s = String(status ?? '').toLowerCase()
  if (s === 'succeeded' || s === 'success' || s === 'done') return 'completed'
  if (s === 'inprogress' || s === 'processing' || s === 'running' || s === 'pending') return 'in_progress'
  if (s === 'rejected' || s === 'error') return 'failed'
  return ['queued', 'in_progress', 'completed', 'failed', 'cancelled'].includes(s) ? s : 'queued'
}

async function downloadAsDataUrl(remote, fallbackMime) {
  try {
    const parsed = new URL(remote)
    if (!['http:', 'https:'].includes(parsed.protocol)) return undefined
    const response = await fetch(remote, {
      headers: { authorization: `Bearer ${PROXY_KEY}` },
      signal: AbortSignal.timeout(120000)
    })
    if (!response.ok) return undefined
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > MEDIA_MAX_BYTES) return undefined
    const mime = response.headers.get('content-type')?.split(';')[0] ?? fallbackMime
    return `data:${mime};base64,${buffer.toString('base64')}`
  } catch {
    return undefined
  }
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error('[milutti]', error)
    if (!res.headersSent) send(res, 500, { error: error.message })
  })
})

server.listen(PORT, () => {
  console.log(`[milutti] сервер: ${PUBLIC_ROOT}`)
  console.log(`[milutti] данные: ${STORE_FILE}`)
  console.log(`[milutti] шлюз: ${PROXY_BASE}/v1 (ключ ${PROXY_KEY ? 'настроен' : 'НЕ настроен'})`)
})
