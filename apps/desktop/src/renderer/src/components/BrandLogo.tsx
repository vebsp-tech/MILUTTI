import { useEffect, useState, type CSSProperties } from 'react'
import type { IpcApi } from '@milutti/shared'

const cache = new Map<string, string>()
const failed = new Set<string>()
const SVG_PREFIX = 'data:image/svg+xml;base64,'

/** Монохромные SVG из LobeHub красятся в цвет текста, чтобы не пропадать в тёмной теме. */
function tintSvg(dataUrl: string, color?: string): string {
  if (!color || !dataUrl.startsWith(SVG_PREFIX)) return dataUrl
  try {
    const svg = atob(dataUrl.slice(SVG_PREFIX.length)).replaceAll('currentColor', color)
    return `${SVG_PREFIX}${btoa(svg)}`
  } catch {
    return dataUrl
  }
}

/**
 * Логотип провайдера или соцсети. Внешний src напрямую не работает: CSP
 * рендерера разрешает только data:, поэтому картинка тянется через main и
 * превращается в data URL. Если сеть недоступна — показываем букву.
 */
export function BrandLogo({
  url,
  label,
  api,
  tint,
  size = 22
}: {
  url?: string
  label: string
  api: IpcApi
  tint?: string
  size?: number
}): React.ReactElement {
  const [src, setSrc] = useState<string | null>(() => (url ? cache.get(url) ?? null : null))

  useEffect(() => {
    if (!url) return
    const cached = cache.get(url)
    if (cached) {
      setSrc(cached)
      return
    }
    if (failed.has(url)) return
    let alive = true
    void api.mediaFetch({ url })
      .then((res) => {
        if (!alive) return
        if (res.ok && res.dataUrl) {
          cache.set(url, res.dataUrl)
          setSrc(res.dataUrl)
        } else {
          failed.add(url)
        }
      })
      .catch(() => {
        if (alive) failed.add(url)
      })
    return () => {
      alive = false
    }
  }, [url, api])

  const style: CSSProperties = {
    width: size,
    height: size,
    borderRadius: 6,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  }

  if (src) {
    return <img src={tintSvg(src, tint)} alt="" style={{ ...style, objectFit: 'contain' }} />
  }
  return (
    <span style={{ ...style, border: '1px solid var(--milutti-border, #e6e6e3)', fontSize: Math.round(size * 0.55), fontWeight: 700 }}>
      {label.slice(0, 1).toUpperCase()}
    </span>
  )
}
