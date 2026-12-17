import { describe, expect, it } from 'vitest'
import { OpencodeEngine } from '../packages/engine/src/index'
import type { SessionEvent } from '../packages/shared/src/index'

/**
 * CLI opencode 2.4 рассылает события, которых нет в типах SDK 1.19:
 * `session.text.*`, `session.execution.*`, `session.inbox.enqueued`,
 * `session.renamed`. После «оптимизации» эти кейсы были удалены, и поток
 * сообщений полностью исчез (показывались только после перезагрузки окна).
 * Тесты кормят движок реальными именами и форматами данных из CLI.
 */
function feed(engine: OpencodeEngine, event: Record<string, unknown>): SessionEvent[] {
  const out: SessionEvent[] = []
  const off = engine.onEvent((e) => out.push(e))
  ;(engine as unknown as { handleEvent(e: Record<string, unknown>): void }).handleEvent(event)
  off()
  return out
}

describe('статус / индикатор «Думаю…»', () => {
  it('session.execution.started включает, succeeded выключает', () => {
    const engine = new OpencodeEngine()
    const on = feed(engine, {
      type: 'session.execution.started',
      data: { sessionID: 's1' }
    })
    expect(on.filter((e) => e.type === 'status')).toEqual([
      { type: 'status', sessionId: 's1', busy: true }
    ])

    const off = feed(engine, {
      type: 'session.execution.succeeded',
      data: { sessionID: 's1' }
    })
    expect(off.filter((e) => e.type === 'status')).toEqual([
      { type: 'status', sessionId: 's1', busy: false }
    ])
  })

  it('session.status busy/idle тоже работают и не дублируют статус', () => {
    const engine = new OpencodeEngine()
    feed(engine, { type: 'session.status', data: { sessionID: 's2', status: { type: 'busy' } } })
    const dup = feed(engine, {
      type: 'session.status',
      data: { sessionID: 's2', status: { type: 'busy' } }
    })
    expect(dup.some((e) => e.type === 'status')).toBe(false)
    const off = feed(engine, { type: 'session.idle', data: { sessionID: 's2' } })
    expect(off.filter((e) => e.type === 'status')).toEqual([
      { type: 'status', sessionId: 's2', busy: false }
    ])
  })
})

describe('поток ответа ассистента (session.text.*)', () => {
  it('started → delta → ended даёт полный текст и корректные события', () => {
    const engine = new OpencodeEngine()
    const sid = 's3'
    const mid = 'msg_1'
    const base = { sessionID: sid, assistantMessageID: mid, ordinal: 0 }

    const start = feed(engine, { type: 'session.text.started', data: base })
    expect(start).toContainEqual({
      type: 'message-start',
      sessionId: sid,
      messageId: mid,
      role: 'assistant',
      text: '',
      ts: expect.any(Number)
    })

    const delta = feed(engine, {
      type: 'session.text.delta',
      data: { ...base, delta: 'Привет' }
    })
    expect(delta.filter((e) => e.type === 'message-delta')).toEqual([
      { type: 'message-delta', sessionId: sid, messageId: mid, delta: 'Привет' }
    ])

    const end = feed(engine, {
      type: 'session.text.ended',
      data: { ...base, text: 'Привет' }
    })
    expect(end.filter((e) => e.type === 'message-end')).toEqual([
      { type: 'message-end', sessionId: sid, messageId: mid, text: 'Привет', ts: expect.any(Number) }
    ])
    // «ended» несёт text — его нельзя принимать за message-start.
    expect(end.some((e) => e.type === 'message-start')).toBe(false)
  })
})

describe('вспомогательные события CLI', () => {
  it('session.inbox.enqueued добавляет сообщение пользователя', () => {
    const engine = new OpencodeEngine()
    const events = feed(engine, {
      type: 'session.inbox.enqueued',
      data: {
        sessionID: 's4',
        inboxID: 'msg_user',
        item: { payload: { text: 'Вопрос' } }
      }
    })
    expect(events.some((e) => e.type === 'message' && e.message.content === 'Вопрос')).toBe(true)
  })

  it('session.renamed обновляет заголовок', () => {
    const engine = new OpencodeEngine()
    const events = feed(engine, {
      type: 'session.renamed',
      data: { sessionID: 's5', title: 'Новое название' }
    })
    expect(events).toContainEqual({
      type: 'title',
      sessionId: 's5',
      title: 'Новое название'
    })
  })

  it('message.part.updated читает reasoning из data.part', () => {
    const engine = new OpencodeEngine()
    const events = feed(engine, {
      type: 'message.part.updated',
      data: {
        sessionID: 's6',
        part: { type: 'reasoning', text: 'проверяю импорты', sessionID: 's6' }
      }
    })
    expect(events).toContainEqual({
      type: 'reasoning',
      sessionId: 's6',
      text: 'проверяю импорты'
    })
  })

  it('session.next.reasoning.delta копит полный текст мыслей', () => {
    const engine = new OpencodeEngine()
    feed(engine, {
      type: 'session.next.reasoning.started',
      data: { sessionID: 's7', reasoningID: 'r1' }
    })
    feed(engine, {
      type: 'session.next.reasoning.delta',
      data: { sessionID: 's7', reasoningID: 'r1', delta: 'думаю' }
    })
    const events = feed(engine, {
      type: 'session.next.reasoning.delta',
      data: { sessionID: 's7', reasoningID: 'r1', delta: '…' }
    })
    expect(events.filter((e) => e.type === 'reasoning').at(-1)).toEqual({
      type: 'reasoning',
      sessionId: 's7',
      text: 'думаю…'
    })
  })
})
