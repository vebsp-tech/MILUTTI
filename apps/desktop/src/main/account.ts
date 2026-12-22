import { app, safeStorage } from 'electron'
import { readFile, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import { join } from 'path'
import type {
  AccountEvent, AccountInfo, AccountStatus, BillingHistoryResult, DeviceCode, PlanSnapshot
} from '@milutti/shared'

/**
 * Аккаунт Milutti по образцу RUFP: device-code вход, токен в системном
 * хранилище через safeStorage, план синхронизируется с сервером.
 */

const API_ROOT = (process.env.MILUTTI_API_ROOT_URL ?? 'http://127.0.0.1:4014/api/v1').replace(/\/+$/, '')
const FILE = join(app.getPath('userData'), 'account.json')
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

interface StoredAccount {
  token: string
  account: AccountInfo
  updatedAt: number
}

let cached: StoredAccount | undefined
let status: AccountStatus = { state: 'signed-out' }
let timer: ReturnType<typeof setTimeout> | undefined
let listeners: Array<(event: AccountEvent) => void> = []

function emit(event: AccountEvent): void {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch {
      /* слушатель не должен ломать опрос */
    }
  }
}

function setStatus(next: AccountStatus): void {
  status = next
  emit({ type: 'status', status: next })
}

function encode(value: string): string {
  return safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(value).toString('base64')
    : Buffer.from(value, 'utf8').toString('base64')
}

function decode(value: string): string {
  try {
    const buffer = Buffer.from(value, 'base64')
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buffer) : buffer.toString('utf8')
  } catch {
    return ''
  }
}

async function load(): Promise<StoredAccount | undefined> {
  if (cached) return cached
  if (!existsSync(FILE)) return undefined
  try {
    const raw = JSON.parse(await readFile(FILE, 'utf8')) as { token?: string; account?: AccountInfo }
    const token = raw.token ? decode(raw.token) : ''
    if (!token || !raw.account) return undefined
    cached = { token, account: raw.account, updatedAt: Date.now() }
    return cached
  } catch {
    return undefined
  }
}

async function save(value: StoredAccount | undefined): Promise<void> {
  cached = value
  if (!value) {
    try {
      await writeFile(FILE, '', 'utf8')
    } catch {
      /* лучшее, что можно сделать, — очистить кэш */
    }
    return
  }
  await writeFile(
    FILE,
    JSON.stringify({ token: encode(value.token), account: value.account, updatedAt: value.updatedAt }, null, 2),
    'utf8'
  )
}

async function request(route: string, body?: unknown, token?: string): Promise<Response> {
  return fetch(`${API_ROOT}/${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  })
}

export function onAccountEvent(listener: (event: AccountEvent) => void): () => void {
  listeners.push(listener)
  return () => {
    listeners = listeners.filter((item) => item !== listener)
  }
}

export function accountStatus(): AccountStatus {
  return status
}

export async function restoreAccount(): Promise<void> {
  const stored = await load()
  if (!stored) return
  // Сразу восстанавливаем статус из сохранённого токена, не дожидаясь сети:
  // сервер аккаунтов на старте может быть ещё не поднят. Проверяем в фоне.
  setStatus({ state: 'signed-in', account: stored.account })
  void verifyStored(stored)
}

async function verifyStored(stored: StoredAccount): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt++) {
    // Пока проверяем, пользователь мог выйти или войти заново.
    if (tokenSync() !== stored.token || status.state !== 'signed-in') return
    try {
      const response = await request('auth/cli/whoami', undefined, stored.token)
      if (response.ok) {
        const account = (await response.json()) as AccountInfo
        await save({ ...stored, account })
        if (tokenSync() === stored.token) setStatus({ state: 'signed-in', account })
        return
      }
      if (response.status === 401) {
        // Сервер явно отклонил токен — это реальный конец сессии.
        if (tokenSync() !== stored.token) return
        await save(undefined)
        setStatus({ state: 'signed-out', error: 'Срок входа истёк — войди в аккаунт снова' })
        return
      }
    } catch {
      /* сервер ещё недоступен — повторим через короткую паузу */
    }
    await sleep(700)
  }
  // Сервер не ответил: остаёмся в сохранённом аккаунте и не теряем токен.
}

export async function loginStart(): Promise<AccountStatus> {
  if (timer) clearTimeout(timer)
  try {
    const response = await request('auth/cli/device/code', {})
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const raw = (await response.json()) as {
      device_code?: string
      user_code?: string
      verification_uri?: string
      expires_in?: number
      interval?: number
    }
    // Сервер отдаёт snake_case, внутри приложения принят camelCase.
    const device: DeviceCode = {
      deviceCode: String(raw.device_code ?? ''),
      userCode: String(raw.user_code ?? ''),
      verificationUrl: String(raw.verification_uri ?? ''),
      expiresIn: Number(raw.expires_in) || 600,
      interval: Number(raw.interval) || 5,
    }
    if (!device.deviceCode || !device.userCode || !device.verificationUrl) {
      throw new Error('Сервер вернул некорректные данные для входа')
    }
    setStatus({ state: 'authorizing', device })
    emit({ type: 'device', device })
    void poll(device)
    return status
  } catch (error) {
    setStatus({ state: 'signed-out', error: `Сервер аккаунтов недоступен: ${(error as Error).message}` })
    return status
  }
}

async function poll(device: DeviceCode): Promise<void> {
  const deadline = Date.now() + device.expiresIn * 1000
  let interval = device.interval
  while (Date.now() < deadline && status.state === 'authorizing') {
    await sleep(interval * 1000)
    if (status.state !== 'authorizing') return
    try {
      const response = await request('auth/cli/device/token', { device_code: device.deviceCode })
      const body = (await response.json()) as {
        access_token?: string
        account?: AccountInfo
        error?: string
        interval?: number
      }
      if (response.ok && body.access_token && body.account) {
        await save({ token: body.access_token, account: body.account, updatedAt: Date.now() })
        setStatus({ state: 'signed-in', account: body.account })
        return
      }
      if (body.error === 'authorization_pending') continue
      if (body.error === 'slow_down') {
        interval = Math.max(interval + 5, body.interval ?? interval)
        continue
      }
      if (body.error === 'expired_token') break
    } catch {
      /* временная недоступность сервера — продолжим опрос */
    }
  }
  if (status.state === 'authorizing') {
    setStatus({ state: 'signed-out', error: 'Время подтверждения вышло' })
  }
}

export function loginCancel(): void {
  if (timer) clearTimeout(timer)
  timer = undefined
  if (status.state === 'authorizing') setStatus({ state: 'signed-out' })
}

export async function logout(): Promise<void> {
  const stored = await load()
  if (stored) {
    try {
      await request('auth/cli/logout', {}, stored.token)
    } catch {
      /* локальный выход всё равно выполняем */
    }
  }
  await save(undefined)
  setStatus({ state: 'signed-out' })
}

export function tokenSync(): string | undefined {
  return cached?.token
}

export async function token(): Promise<string | undefined> {
  return (await load())?.token
}

export async function planGet(): Promise<PlanSnapshot> {
  const stored = await load()
  if (!stored) return { active: false, reason: 'Нет аккаунта' }
  try {
    const response = await request('billing/balance', undefined, stored.token)
    if (!response.ok) return { active: false, reason: `HTTP ${response.status}` }
    const body = (await response.json()) as { balance?: number; plan?: string; status?: string }
    return {
      active: body.status !== 'blocked' && Boolean(body.plan),
      code: body.plan,
      status: body.status,
      balance: body.balance ?? undefined
    }
  } catch (error) {
    return { active: false, reason: (error as Error).message }
  }
}

/** История списаний и пополнений пользователя. */
export async function billingHistory(): Promise<BillingHistoryResult> {
  const stored = await load()
  if (!stored) return { ok: false, error: 'Нет аккаунта' }
  try {
    const response = await request('billing/history', undefined, stored.token)
    if (!response.ok) return { ok: false, error: `HTTP ${response.status}` }
    const body = (await response.json()) as BillingHistoryResult
    return body
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

/** Переменные окружения для движка: запросы идут через наш шлюз. */
export async function gatewayEnv(): Promise<Record<string, string>> {
  const value = await token()
  if (!value || status.state !== 'signed-in') return {}
  return {
    MILUTTI_API_KEY: value,
    MILUTTI_API_ROOT_URL: API_ROOT,
    MILUTTI_LLM_BASE_URL: `${API_ROOT}/llm`
  }
}
