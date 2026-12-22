import { useEffect, useState, type ReactElement } from 'react'
import type { QuestionRequest } from '@milutti/shared'
import type { Palette } from '../lib/theme'

/** Состояние opроса: показываем по одному вопросу, ответы копим в answers. */
export interface QuestionFlow {
  request: QuestionRequest
  step: number
  answers: string[][]
}

interface Props {
  palette: Palette
  flow: QuestionFlow | null
  onNext: (values: string[]) => void
  onCustom: () => void
  onReject: () => void
}

/**
 * Опрос от модели (инструмент question). Показывает вопросы по одному.
 * Последний вариант — «Свой ответ»: диалог закрывается, и пользователь
 * дописывает ответ обычным сообщением в чат.
 */
export function QuestionDialog({
  palette: c,
  flow,
  onNext,
  onCustom,
  onReject
}: Props): ReactElement | null {
  const [picked, setPicked] = useState<string[]>([])

  useEffect(() => {
    setPicked(flow ? (flow.answers[flow.step] ?? []) : [])
  }, [flow?.request.id, flow?.step])

  if (!flow) return null
  const question = flow.request.questions[flow.step]
  if (!question) return null

  const multiple = Boolean(question.multiple)
  const total = flow.request.questions.length

  const choose = (label: string): void => {
    if (!multiple) {
      onNext([label])
      return
    }
    setPicked((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    )
  }

  const next = (): void => {
    if (multiple && picked.length === 0) return
    onNext(multiple ? picked : [])
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0, 0, 0, 0.5)'
      }}
    >
      <div
        style={{
          width: 'min(560px, calc(100vw - 40px))',
          maxHeight: 'calc(100vh - 80px)',
          overflowY: 'auto',
          background: c.bg,
          color: c.text,
          border: `1px solid ${c.border}`,
          borderRadius: 12,
          padding: 24,
          boxShadow: '0 18px 50px rgba(0,0,0,0.35)'
        }}
      >
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>
          Модель просит уточнить
        </div>
        <div style={{ fontSize: 12, color: c.textSecondary, marginBottom: 18 }}>
          {total > 1
            ? `Вопрос ${flow.step + 1} из ${total} — остальные покажутся следующими`
            : 'Выбери вариант или напиши свой ответ в чате'}
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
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
                    padding: '9px 12px',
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
            <button
              onClick={onCustom}
              style={{
                textAlign: 'left',
                padding: '9px 12px',
                borderRadius: 8,
                border: `1px dashed ${c.border}`,
                background: 'transparent',
                color: c.textSecondary,
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: 13,
                fontWeight: 600
              }}
            >
              ✎ Свой ответ — напишу в чате
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
          <button
            onClick={onReject}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: `1px solid ${c.border}`,
              background: c.inputBg,
              color: c.textSecondary,
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 13
            }}
          >
            Отмена
          </button>
          {multiple && (
            <button
              onClick={next}
              disabled={picked.length === 0}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                background: c.accent,
                color: '#fff',
                cursor: picked.length === 0 ? 'default' : 'pointer',
                fontFamily: 'inherit',
                fontSize: 13,
                fontWeight: 600,
                opacity: picked.length === 0 ? 0.5 : 1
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
