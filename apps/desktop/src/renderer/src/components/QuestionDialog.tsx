import { useEffect, useState, type ReactElement } from 'react'
import type { QuestionRequest } from '@milutti/shared'
import type { Palette } from '../lib/theme'

/** Состояние опроса: показываем по одному вопросу, ответы копим в answers. */
export interface QuestionFlow {
  request: QuestionRequest
  step: number
  answers: string[][]
}

interface Props {
  palette: Palette
  flow: QuestionFlow | null
  /** Выбранные варианты (одиночный выбор уходит сразу, мультивыбор — по «Далее»). */
  onAnswer: (values: string[]) => void
  /** Свой ответ печатается прямо в карточке и уходит сразу, без перехода в чат. */
  onCustom: (text: string) => void
  onReject: () => void
}

/**
 * Опрос от модели (инструмент question) — карточкой в ленте чата, а не модальным окном.
 * Так вопрос остаётся в контексте переписки и не рвёт диалог.
 */
export function QuestionCard({
  palette: c,
  flow,
  onAnswer,
  onCustom,
  onReject
}: Props): ReactElement | null {
  const [picked, setPicked] = useState<string[]>([])
  const [custom, setCustom] = useState('')

  useEffect(() => {
    setPicked(flow ? (flow.answers[flow.step] ?? []) : [])
    setCustom('')
  }, [flow?.request.id, flow?.step])

  if (!flow) return null
  const question = flow.request.questions[flow.step]
  if (!question) return null

  const multiple = Boolean(question.multiple)
  const total = flow.request.questions.length

  const choose = (label: string): void => {
    if (!multiple) {
      onAnswer([label])
      return
    }
    setPicked((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    )
  }

  const sendCustom = (): void => {
    const text = custom.trim()
    if (text) onCustom(text)
  }

  const inputStyle = {
    flex: 1,
    minWidth: 0,
    padding: '8px 10px',
    borderRadius: 8,
    border: `1px solid ${c.border}`,
    background: c.inputBg,
    color: c.text,
    fontSize: 13,
    fontFamily: 'inherit',
    outline: 'none'
  }

  return (
    <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
      <div
        style={{
          width: '100%',
          maxWidth: 680,
          background: c.userBubble,
          border: `1px solid ${c.accent}`,
          borderRadius: 14,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: 10,
              color: c.accent,
              border: `1px solid ${c.accent}`,
              borderRadius: 5,
              padding: '2px 6px'
            }}
          >
            Модель просит уточнить
          </span>
          <span style={{ fontSize: 11, color: c.textSecondary }}>
            {total > 1
              ? `Вопрос ${flow.step + 1} из ${total}`
              : 'Выбери вариант или напиши свой ответ'}
          </span>
        </div>

        {flow.step > 0 && (
          <div style={{ fontSize: 11, color: c.textSecondary }}>
            Ранее: {flow.answers.slice(0, flow.step)
              .map((answer, index) => `${index + 1}: ${answer.join(', ')}`)
              .join(' · ')}
          </div>
        )}

        <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.5 }}>
          {question.header && (
            <span
              style={{
                display: 'inline-block',
                fontSize: 10,
                color: c.accent,
                border: `1px solid ${c.accent}`,
                borderRadius: 5,
                padding: '2px 6px',
                marginRight: 8
              }}
            >
              {question.header}
            </span>
          )}
          {question.question}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {question.options.map((option) => {
            const active = picked.includes(option.label)
            return (
              <button
                key={option.label}
                onClick={() => choose(option.label)}
                style={{
                  textAlign: 'left',
                  padding: '8px 11px',
                  borderRadius: 8,
                  border: `1px solid ${active ? c.accent : c.border}`,
                  background: active ? c.selected : c.inputBg,
                  color: c.text,
                  cursor: 'pointer',
                  fontFamily: 'inherit'
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 600 }}>{option.label}</div>
                {option.description && (
                  <div style={{ fontSize: 11, color: c.textSecondary, marginTop: 2 }}>
                    {option.description}
                  </div>
                )}
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') sendCustom()
            }}
            placeholder="Или напиши свой ответ…"
            style={inputStyle}
          />
          <button
            onClick={sendCustom}
            disabled={!custom.trim()}
            style={{
              flexShrink: 0,
              padding: '8px 14px',
              borderRadius: 8,
              border: 'none',
              background: custom.trim() ? c.accent : c.disabledBtn,
              color: '#fff',
              fontSize: 13,
              fontWeight: 600,
              cursor: custom.trim() ? 'pointer' : 'default',
              fontFamily: 'inherit'
            }}
          >
            Ответить
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <button
            onClick={onReject}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              border: `1px solid ${c.border}`,
              background: 'transparent',
              color: c.textSecondary,
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 12
            }}
          >
            Отмена
          </button>
          {multiple && (
            <button
              onClick={() => onAnswer(picked)}
              disabled={picked.length === 0}
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                border: 'none',
                background: picked.length ? c.accent : c.disabledBtn,
                color: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: picked.length ? 'pointer' : 'default',
                fontFamily: 'inherit'
              }}
            >
              Далее
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
