import type { IpcApi } from '@milutti/shared'

/** Ссылка, которую рендерер не может показать напрямую из-за CSP. */
export function isRemoteUri(uri: string): boolean {
  return /^https?:\/\//i.test(uri.trim())
}

/**
 * Приводит удалённую ссылку к data URL через main-процесс: img-src в рендерере
 * разрешает только 'self', data: и blob:, поэтому https-картинка иначе
 * отобразится плашкой. data: и локальные URI возвращаются как есть.
 */
export async function normalizeMediaUri(uri: string, api: IpcApi): Promise<string> {
  if (!isRemoteUri(uri)) return uri
  try {
    const res = await api.mediaFetch({ url: uri.trim() })
    return res.ok && res.dataUrl ? res.dataUrl : uri
  } catch {
    return uri
  }
}
