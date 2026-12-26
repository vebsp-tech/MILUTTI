import { useEffect, useState, type CSSProperties } from 'react'
import type { IpcApi } from '@milutti/shared'

const cache = new Map<string, string>()
const failed = new Set<string>()

/**
 * Логотип провайдера или соцсети. Внешний src напрямую не работает: CSP
 * рендерера разрешает только data:, поэтому SVG тянется через main и
 * превращается в data URL. Если сеть недоступна — показываем букву.
 */
export function BrandLogo({
  slug,
  label,
  api,
  size = 22
}: {
  slug?: string
  label: string
  api: IpcApi
  size?: number
}): React.ReactElement {
  const [src, setSrc] = useState<string | null>(() => (slug ? cache.get(slug) ?? null : null))

  useEffect(() => {
    if (!slug) return
    const cached = cache.get(slug)
    if (cached) {
      setSrc(cached)
      return
    }
    if (failed.has(slug)) return
    let alive = true
    void api.mediaFetch({ url: `https://cdn.simpleicons.org/${slug}` })
      .then((res) => {
        if (!alive) return
        if (res.ok && res.dataUrl) {
          cache.set(slug, res.dataUrl)
          setSrc(res.dataUrl)
        } else {
          failed.add(slug)
        }
      })
      .catch(() => {
        if (alive) failed.add(slug)
      })
    return () => {
      alive = false
    }
  }, [slug, api])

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
    return <img src={src} alt="" style={{ ...style, objectFit: 'contain' }} />
  }
  return (
    <span style={{ ...style, border: '1px solid var(--milutti-border, #e6e6e3)', fontSize: Math.round(size * 0.55), fontWeight: 700 }}>
      {label.slice(0, 1).toUpperCase()}
    </span>
  )
}
