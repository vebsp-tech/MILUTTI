import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import type {
  AccountStatus, BalanceResult, BillingHistoryResult, IpcApi, PlanSnapshot
} from '@milutti/shared'
import type { Palette } from '../lib/theme'
import { formatBalance } from '../lib/uiFormat'

interface Props {
  api: IpcApi
  palette: Palette
  balance: BalanceResult | null
  onBalanceRefresh: () => void
  fallbackText: string
}

/** Блок аккаунта в сайдбаре: аватар, почта и баланс. Остальное — по наведению на почту. */
export function AccountPanel({
  api, palette: c, balance, onBalanceRefresh, fallbackText
}: Props): ReactElement {
  const [status, setStatus] = useState<AccountStatus>({ state: 'signed-out' })
  const [plan, setPlan] = useState<PlanSnapshot | null>(null)
  const [history, setHistory] = useState<BillingHistoryResult | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null)
  const emailRef = useRef<HTMLSpanElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelClose = (): void => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = null
  }
  const scheduleClose = (): void => {
    cancelClose()
    closeTimer.current = setTimeout(() => setAnchor(null), 180)
  }
  const openPopover = (): void => {
    const rect = emailRef.current?.getBoundingClientRect()
    if (!rect) return
    cancelClose()
    setShowHistory(false)
    setAnchor({ top: rect.top - 8, left: rect.left })
  }

  useEffect(() => {
    void api.accountStatus().then(setStatus).catch(() => {})
    const offAccount = api.onAccountEvent((event) => {
      if (event.type === 'status') {
        setStatus(event.status)
        if (event.status.state !== 'signed-in') setAnchor(null)
      }
    })
    const timer = setInterval(onBalanceRefresh, 60000)
    return () => {
      offAccount()
      clearInterval(timer)
      cancelClose()
    }
  }, [api, onBalanceRefresh])

  useEffect(() => {
    if (!anchor || status.state !== 'signed-in') return
    void api.planGet().then(setPlan).catch(() => {})
    void api.billingHistory().then(setHistory).catch(() => {})
  }, [api, anchor, status.state])

  const start = (): void => {
    void api.accountLoginStart()
      .then(setStatus)
      .catch((error: unknown) => {
        console.error('[account] не удалось начать вход:', error)
        setStatus({
          state: 'signed-out',
          error: error instanceof Error ? error.message : String(error)
        })
      })
  }

  const logout = (): void => {
    setAnchor(null)
    void api.accountLogout()
      .then(() => api.accountStatus())
      .then(setStatus)
      .catch(() => {})
  }

  const fmtAmount = (value: number): string =>
    `${value > 0 ? '+' : ''}${value.toFixed(2).replace(/\.00$/, '')} ₽`

  const typeLabel: Record<string, string> = {
    image: 'Картинка', video: 'Видео', topup: 'Пополнение'
  }
  const statusLabel: Record<string, string> = {
    charged: '', hold: ' · резерв', refunded: ' · возврат'
  }

  const controlStyle: CSSProperties = {
    width: '100%',
    padding: '6px 9px',
    borderRadius: 7,
    border: `1px solid ${c.border}`,
    background: c.inputBg,
    color: c.textSecondary,
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: 11.5,
    textAlign: 'left'
  }

  const historyList = (
    <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
      {!history && <div style={{ fontSize: 11, color: c.textSecondary, padding: '6px 0' }}>Загрузка…</div>}
      {history && !history.ok && (
        <div style={{ fontSize: 11, color: c.errorText, padding: '6px 0' }}>{history.error}</div>
      )}
      {history?.ok && history.transactions.length === 0 && (
        <div style={{ fontSize: 11, color: c.textSecondary, padding: '6px 0' }}>Операций пока нет</div>
      )}
      {history?.ok && history.transactions.map((t) => (
        <div
          key={t.id}
          style={{
            display: 'flex', justifyContent: 'space-between', gap: 8,
            padding: '5px 0', borderBottom: `1px solid ${c.border}`,
            fontSize: 10.5, color: c.textSecondary
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {typeLabel[t.type] ?? t.type}
            {t.model ? ` · ${t.model.split('/').pop()}` : ''}
            {statusLabel[t.status] ?? ''}
          </span>
          <span style={{ color: t.amount > 0 ? c.accent : c.errorText, flexShrink: 0 }}>
            {fmtAmount(t.amount)}
          </span>
        </div>
      ))}
    </div>
  )

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: 1 }}>
        <div
          style={{
            width: 32, height: 32, borderRadius: '50%',
            background: c.accent, color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, fontWeight: 700, flexShrink: 0
          }}
        >
          С
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, gap: 4 }}>
          <span
            ref={emailRef}
            onMouseEnter={status.state === 'signed-in' ? openPopover : undefined}
            onMouseLeave={status.state === 'signed-in' ? scheduleClose : undefined}
            onClick={status.state === 'signed-in' ? (anchor ? () => setAnchor(null) : openPopover) : undefined}
            style={{
              fontSize: 12.5, fontWeight: 600,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              cursor: status.state === 'signed-in' ? 'pointer' : 'default',
              borderBottom: status.state === 'signed-in' ? `1px dashed ${c.border}` : undefined
            }}
            title={status.state === 'signed-in' ? status.account?.email : undefined}
          >
            {status.state === 'signed-in'
              ? (status.account?.email ?? 'Аккаунт Milutti')
              : status.state === 'authorizing'
                ? 'Ожидаем подтверждения…'
                : 'Локальный движок'}
          </span>
          <span
            onClick={onBalanceRefresh}
            title={
              balance && !balance.ok
                ? 'Баланс недоступен. Нажмите, чтобы обновить'
                : 'Нажмите, чтобы обновить информацию о балансе'
            }
            style={{
              fontSize: 11, color: c.textSecondary, cursor: 'pointer',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
            }}
          >
            {balance?.ok
              ? `Баланс: ${formatBalance(balance.balance)}${balance.budget ? ` · бюджет ${formatBalance(balance.budget.limit)}` : ''}`
              : balance
                ? 'Баланс: недоступно'
                : status.state === 'signed-in'
                  ? 'Баланс: загрузка…'
                  : fallbackText}
          </span>
          {status.state === 'signed-out' && (
            <button onClick={start} style={{ ...controlStyle, marginTop: 2 }}>
              Войти в Milutti
            </button>
          )}
        </div>
      </div>

      {anchor && status.state === 'signed-in' && (
        <div
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          style={{
            position: 'fixed',
            top: anchor.top,
            left: anchor.left,
            transform: 'translateY(-100%)',
            zIndex: 95,
            width: 300,
            maxHeight: 'min(70vh, 520px)',
            overflowY: 'auto',
            padding: 12,
            background: c.bg,
            border: `1px solid ${c.border}`,
            borderRadius: 10,
            boxShadow: '0 12px 30px rgba(0,0,0,0.25)'
          }}
        >
          <div style={{ fontSize: 12, color: c.textSecondary, marginBottom: 6 }}>
            {status.account?.email}
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>
            План: {plan?.code ?? status.account?.plan ?? '—'}
            {plan?.status && plan.status !== 'active' && (
              <span style={{ color: c.errorText, fontWeight: 400 }}> · {plan.status}</span>
            )}
          </div>
          <div
            style={{
              display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
              padding: '8px 10px', marginBottom: 10, borderRadius: 8,
              background: c.inputBg, border: `1px solid ${c.border}`
            }}
          >
            <span style={{ fontSize: 11.5, color: c.textSecondary }}>Баланс</span>
            <span style={{ fontSize: 16, fontWeight: 700, color: c.accent }}>
              {balance?.ok
                ? `${formatBalance(balance.balance)} ₽`
                : '—'}
            </span>
          </div>
          <button
            onClick={() => setShowHistory((prev) => !prev)}
            style={{ ...controlStyle, marginBottom: 8 }}
          >
            {showHistory ? 'Скрыть историю' : 'История операций'} ▾
          </button>
          {showHistory && <div style={{ marginBottom: 10 }}>{historyList}</div>}
          <button onClick={logout} style={{ ...controlStyle, color: c.errorText }}>
            Выйти из аккаунта
          </button>
        </div>
      )}

      {status.error && status.state !== 'authorizing' && (
        <div
          onClick={() => setStatus((prev) => ({ ...prev, error: undefined }))}
          style={{
            position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)',
            zIndex: 100, maxWidth: 'min(520px, calc(100vw - 40px))',
            padding: '10px 14px', borderRadius: 8, cursor: 'pointer',
            background: c.errorBg, color: c.errorText, fontSize: 13,
            border: `1px solid ${c.border}`
          }}
        >
          {status.error}
        </div>
      )}

      {status.state === 'authorizing' && status.device && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 95,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.5)'
          }}
        >
          <div
            style={{
              width: 'min(440px, calc(100vw - 40px))',
              background: c.bg, border: `1px solid ${c.border}`,
              borderRadius: 12, padding: 24, color: c.text
            }}
          >
            <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 10 }}>
              Вход в Milutti
            </div>
            <div style={{ fontSize: 13, color: c.textSecondary, marginBottom: 16 }}>
              Открой страницу входа и введи код. Мы сами определим, когда ты подтвердишь.
            </div>
            <div
              style={{
                textAlign: 'center', fontSize: 28, fontWeight: 700, letterSpacing: 4,
                padding: '14px 0', border: `1px dashed ${c.border}`,
                borderRadius: 8, marginBottom: 16, userSelect: 'all'
              }}
            >
              {status.device.userCode}
            </div>
            <button
              onClick={() => void api.accountOpenUrl(status.device!.verificationUrl)}
              style={{
                width: '100%', padding: '9px 12px', borderRadius: 8, border: 'none',
                background: c.accent, color: '#fff', cursor: 'pointer',
                fontFamily: 'inherit', fontSize: 13, fontWeight: 600, marginBottom: 8
              }}
            >
              Открыть страницу входа
            </button>
            <div style={{ fontSize: 11, color: c.textSecondary, marginBottom: 14, wordBreak: 'break-all' }}>
              {status.device.verificationUrl}
            </div>
            <button
              onClick={() =>
                void api.accountLoginCancel()
                  .then(() => api.accountStatus())
                  .then(setStatus)
                  .catch(() => {})
              }
              style={{
                width: '100%', padding: '8px 12px', borderRadius: 8,
                border: `1px solid ${c.border}`, background: c.inputBg,
                color: c.textSecondary, cursor: 'pointer',
                fontFamily: 'inherit', fontSize: 13
              }}
            >
              Отмена
            </button>
            {status.error && (
              <div style={{ fontSize: 12, color: c.errorText, marginTop: 12 }}>{status.error}</div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
