import type { CSSProperties } from 'react'

const URL_RE = /(https?:\/\/[^\s<>"']+)/g

interface RichTextProps {
  text: string
  onOpenUrl: (url: string) => void
  style?: CSSProperties
  linkColor: string
}

/**
 * Отображает текст с переносом длинных слов/ссылок и превращает URL в
 * кликабельные ссылки, которые открываются во встроенном браузере.
 */
export function RichText({ text, onOpenUrl, style, linkColor }: RichTextProps): React.ReactElement {
  const chunks = text.split(URL_RE)
  return (
    <div
      style={{
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        ...style
      }}
    >
      {chunks.map((chunk, i) => {
        if (!/^https?:\/\//.test(chunk)) return <span key={i}>{chunk}</span>
        return (
          <a
            key={i}
            href={chunk}
            onClick={(e) => {
              e.preventDefault()
              onOpenUrl(chunk)
            }}
            title={chunk}
            style={{ color: linkColor, textDecoration: 'underline', cursor: 'pointer' }}
          >
            {chunk}
          </a>
        )
      })}
    </div>
  )
}
