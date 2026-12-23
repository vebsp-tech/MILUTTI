import type { Dispatch, SetStateAction } from 'react'
import type { SessionAttachment, SessionMessage } from '@milutti/shared'

export interface ChatEntry {
  key: string
  role: SessionMessage['role']
  content: string
  ts: number
  attachments?: SessionAttachment[]
  /** Сообщение лежит в очереди и ещё не отправлено в движок. */
  queued?: boolean
  /** Сообщение отправлено, но ответ ещё не пришёл — показываем «отвечаю…». */
  awaitingReply?: boolean
  /** Ключ исходного сообщения, на которое отвечает ассистент (цитата в ленте). */
  replyToKey?: string
  /** Первый (локальный) ключ сообщения — эхо движка присылает его уже с другим key. */
  originKey?: string
  /** Промежуточное сообщение генерации — не сохраняем на диск. */
  mediaPending?: boolean
  /** Служебное сообщение не об ошибке — показываем нейтрально, без розового. */
  neutral?: boolean
}

export interface PendingItem {
  sessionId: string
  content: string
  files: SessionAttachment[]
  localKey: string
}

export function appendSystemNotice(
  setChat: Dispatch<SetStateAction<ChatEntry[]>>,
  keyPrefix: string,
  content: string,
  neutral = false
): void {
  setChat((prev) => {
    const last = prev[prev.length - 1]
    if (last && last.role === 'system' && last.content === content) return prev
    return [
      ...prev,
      { key: `${keyPrefix}-${Date.now()}`, role: 'system', content, ts: Date.now(), neutral }
    ]
  })
}
