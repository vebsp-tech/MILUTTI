import { afterEach, describe, expect, it, vi } from 'vitest'
import { OpencodeEngine } from '../packages/engine/src/index'

/**
 * Баг «не отматывается история»: fetchMessages брал только первую страницу
 * (`limit=200`), поэтому в длинном чате старые сообщения не загружались.
 * Актуальный API отдаёт постраничный `cursor.next`; при курсоре нельзя
 * передавать `order` — иначе сервер отвечает 400 InvalidCursorError.
 */

type Page = { data: unknown[]; cursor?: { next?: string; previous?: string } }

const PAGE_SIZE = 200

function message(index: number) {
  const user = index % 2 === 1
  return {
    id: `m${index}`,
    type: user ? 'user' : 'assistant',
    text: user ? `вопрос ${index}` : undefined,
    content: user ? [] : [{ type: 'text', text: `ответ ${index}` }],
    time: { created: index * 1000 },
    parts: []
  }
}

/** Полная страница, как её отдаёт API: newest-first. */
function fullPage(from: number, to: number) {
  const out = []
  for (let i = to; i >= from; i--) out.push(message(i))
  return out
}

function prepare(engine: OpencodeEngine, pages: Page[]): string[] {
  const internals = engine as unknown as {
    password: string
    server: { url: string }
  }
  internals.password = 'pw'
  internals.server = { url: 'http://engine.test' }
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const url = String(input)
    calls.push(url)
    const page = pages.shift() ?? { data: [] }
    return {
      ok: true,
      json: async () => page
    } as Response
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('загрузка истории чата', () => {
  it('проходит по всем страницам курсора и возвращает сообщения в хронологическом порядке', async () => {
    const engine = new OpencodeEngine()
    const calls = prepare(engine, [
      {
        data: fullPage(201, 400),
        cursor: { next: 'CURSOR-1' }
      },
      {
        data: [
          ...fullPage(1, 200),
          // Повтор из предыдущей страницы не должен попасть в историю дважды.
          message(201)
        ],
        cursor: { next: 'CURSOR-2' }
      },
      { data: [] }
    ])

    const messages = await engine.fetchMessages('session-1')

    expect(messages).toHaveLength(400)
    expect(messages[0].content).toBe('вопрос 1')
    expect(messages.at(-1)?.content).toBe('ответ 400')
    expect(calls).toHaveLength(3)
    expect(calls[0]).toContain('limit=200')
    expect(calls[0]).toContain('order=desc')
    expect(calls[0]).not.toContain('cursor=')
    expect(calls[1]).toContain('cursor=CURSOR-1')
    expect(calls[1]).not.toContain('order=')
    expect(calls[2]).toContain('cursor=CURSOR-2')
    expect(calls[2]).not.toContain('order=')
  })

  it('не зацикливается, если сервер повторяет тот же курсор', async () => {
    const engine = new OpencodeEngine()
    const calls = prepare(engine, [
      { data: fullPage(201, 400), cursor: { next: 'SAME' } },
      { data: fullPage(1, 200), cursor: { next: 'SAME' } }
    ])

    const messages = await engine.fetchMessages('session-2')

    expect(messages).toHaveLength(400)
    expect(calls).toHaveLength(2)
  })

  it('резервный before работает, когда курсора нет в ответе', async () => {
    const engine = new OpencodeEngine()
    const calls = prepare(engine, [
      { data: fullPage(201, 400) },
      { data: fullPage(1, 200) }
    ])

    const messages = await engine.fetchMessages('session-3')

    expect(messages).toHaveLength(400)
    expect(calls).toHaveLength(3)
    expect(calls[1]).toContain('before=m201')
    expect(calls[2]).toContain('before=m1')
  })
})
