import { describe, expect, it } from 'vitest'
import { OpencodeEngine } from '../packages/engine/src/index'
import type { SessionEvent } from '../packages/shared/src/index'

/**
 * Движок получает события V2 от opencode. Раньше слушались несуществующие
 * `session.execution.*`, из-за чего индикатор «Думаю…» никогда не появлялся.
 */
function feed(engine: OpencodeEngine, event: Record<string, unknown>): SessionEvent[] {
  const out: SessionEvent[] = []
  const off = engine.onEvent((e) => out.push(e))
  ;(engine as unknown as { handleEvent(e: Record<string, unknown>): void }).handleEvent(event)
  off()
  return out
}

describe('V2 status events drive the thinking indicator', () => {
  it('session.status busy turns the indicator on, idle turns it off', () => {
    const engine = new OpencodeEngine()
    const on = feed(engine, {
      type: 'session.status',
      data: { sessionID: 's1', status: { type: 'busy' } }
    })
    expect(on.filter((e) => e.type === 'status')).toEqual([
      { type: 'status', sessionId: 's1', busy: true }
    ])

    const off = feed(engine, {
      type: 'session.status',
      data: { sessionID: 's1', status: { type: 'idle' } }
    })
    expect(off.filter((e) => e.type === 'status')).toEqual([
      { type: 'status', sessionId: 's1', busy: false }
    ])
  })

  it('session.idle also clears busy even without a status event', () => {
    const engine = new OpencodeEngine()
    feed(engine, { type: 'session.status', data: { sessionID: 's2', status: { type: 'busy' } } })
    const off = feed(engine, { type: 'session.idle', data: { sessionID: 's2' } })
    expect(off.filter((e) => e.type === 'status')).toEqual([
      { type: 'status', sessionId: 's2', busy: false }
    ])
  })

  it('does not emit duplicate busy on repeated status events', () => {
    const engine = new OpencodeEngine()
    const first = feed(engine, {
      type: 'session.status',
      data: { sessionID: 's3', status: { type: 'busy' } }
    })
    const second = feed(engine, {
      type: 'session.status',
      data: { sessionID: 's3', status: { type: 'busy' } }
    })
    expect(first.some((e) => e.type === 'status' && e.busy)).toBe(true)
    expect(second.some((e) => e.type === 'status')).toBe(false)
  })
})

describe('reasoning events', () => {
  it('reads message.part.updated from the V2 data envelope', () => {
    const engine = new OpencodeEngine()
    const events = feed(engine, {
      type: 'message.part.updated',
      data: {
        sessionID: 's4',
        part: { type: 'reasoning', text: 'проверяю импорты', sessionID: 's4' }
      }
    })
    expect(events).toContainEqual({
      type: 'reasoning',
      sessionId: 's4',
      text: 'проверяю импорты'
    })
  })

  it('accumulates reasoning deltas and sends full text', () => {
    const engine = new OpencodeEngine()
    feed(engine, {
      type: 'session.next.reasoning.started',
      data: { sessionID: 's5', reasoningID: 'r1' }
    })
    feed(engine, {
      type: 'session.next.reasoning.delta',
      data: { sessionID: 's5', reasoningID: 'r1', delta: 'думаю' }
    })
    const events = feed(engine, {
      type: 'session.next.reasoning.delta',
      data: { sessionID: 's5', reasoningID: 'r1', delta: '…' }
    })
    expect(events.filter((e) => e.type === 'reasoning').at(-1)).toEqual({
      type: 'reasoning',
      sessionId: 's5',
      text: 'думаю…'
    })
  })
})
