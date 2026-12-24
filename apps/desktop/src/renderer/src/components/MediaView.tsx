import { useEffect, useState, type ChangeEvent, type ReactElement } from 'react'
import {
  BILLING_MARKUP,
  IMAGE_MODELS,
  VIDEO_MODELS,
  type AccountStatus,
  type IpcApi,
  type MediaVideoTask,
  type SessionAttachment,
  type VideoQuality
} from '@milutti/shared'
import type { Palette } from '../lib/theme'
import {
  BANNER_DEFAULT_TEXT,
  bannerBackgroundPrompt,
  bannerImageSize
} from '../lib/bannerCommands'
import { IconBack } from './Icons'
import { normalizeMediaUri } from '../lib/mediaUri'

interface Props {
  api: IpcApi
  palette: Palette
  projectPath?: string
  onLogin: () => void
  onBack: () => void
  /** Готовый результат генерации уходит в ленту чата как вложение. */
  onResult?: (attachments: SessionAttachment[], caption: string) => void
}

type Tab = 'image' | 'video' | 'banner'

type TaskState = { id: string; status: MediaVideoTask['status'] }

const BANNER_LEGAL_DEFAULT = [
  'Акция распространяется на изделия с бриллиантами с 25.12.2026 по 31.12.2026',
  'Реклама ООО “Даймонд Дистрикт” ОГРН 1227700460998 ИНН 9709084021'
]

const IMAGE_SIZE_OPTIONS = [
  { value: '1024x1024', label: 'Квадрат · 1024×1024' },
  { value: '1536x1024', label: 'Горизонтально · 1536×1024' },
  { value: '1024x1536', label: 'Вертикально · 1024×1536' },
  { value: '1536x1536', label: 'Квадрат · 1536×1536' }
]

/** Генерация картинок и видео через платный шлюз MILUTTI. */
export function MediaView({ api, palette: c, projectPath, onLogin, onBack, onResult }: Props): ReactElement {
  const [account, setAccount] = useState<AccountStatus>({ state: 'signed-out' })
  const [tab, setTab] = useState<Tab>('image')
  const [imageModel, setImageModel] = useState(IMAGE_MODELS[0]?.id ?? '')
  const [videoModel, setVideoModel] = useState(VIDEO_MODELS[0]?.id ?? '')
  const [imagePrompt, setImagePrompt] = useState('')
  const [videoPrompt, setVideoPrompt] = useState('')
  const [imageSize, setImageSize] = useState('1024x1024')
  const [customWidth, setCustomWidth] = useState(1024)
  const [customHeight, setCustomHeight] = useState(1024)
  const [imageCount, setImageCount] = useState(1)
  const [imageConfirmed, setImageConfirmed] = useState(false)
  const [videoSize, setVideoSize] = useState('720p')
  const [customVideoSize, setCustomVideoSize] = useState('1280x720')
  const [videoDuration, setVideoDuration] = useState(4)
  const [aspectRatio, setAspectRatio] = useState('16:9')
  const [videoConfirmed, setVideoConfirmed] = useState(false)
  const [generateAudio, setGenerateAudio] = useState(true)
  const [sourceImage, setSourceImage] = useState<string | null>(null)
  const [endImage, setEndImage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [images, setImages] = useState<string[]>([])
  const [imageFiles, setImageFiles] = useState<string[]>([])
  const [videoFile, setVideoFile] = useState<string | null>(null)
  const [task, setTask] = useState<TaskState | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)

  // Конвейер баннера: фон с надписями (загруженный или AI) + точный юртекст кодом.
  const [bannerSize, setBannerSize] = useState('1920x630')
  const [bannerPrompt, setBannerPrompt] = useState('')
  const [bannerModel, setBannerModel] = useState(IMAGE_MODELS[0]?.id ?? '')
  const [bannerConfirmed, setBannerConfirmed] = useState(false)
  const [bannerBackground, setBannerBackground] = useState<string | null>(null)
  const [bannerText, setBannerText] = useState(BANNER_DEFAULT_TEXT.text.join('|'))
  const [bannerLegal, setBannerLegal] = useState(BANNER_LEGAL_DEFAULT.join('\n'))
  const [bannerResult, setBannerResult] = useState<string | null>(null)
  const [bannerResultWebp, setBannerResultWebp] = useState<string | null>(null)
  const [bannerResultFile, setBannerResultFile] = useState<string | null>(null)
  const [bannerBusy, setBannerBusy] = useState(false)

  const signedIn = account.state === 'signed-in'

  const selectedVideo = VIDEO_MODELS.find((m) => m.id === videoModel)
  const availableQualities = Object.keys(selectedVideo?.prices ?? {}) as VideoQuality[]
  const priceQuality = videoSize === 'custom'
    ? (availableQualities[0] ?? '720p')
    : (videoSize as VideoQuality)
  const providerPrice =
    selectedVideo?.prices?.[priceQuality] ??
    Object.values(selectedVideo?.prices ?? {})[0]
  // Цена для пользователя с наценкой Milutti. Итог округляем так же, как на
  // сервере при списании, — ceil(цена провайдера × количество × наценка).
  const userPerSecond = providerPrice ? Math.ceil(providerPrice * BILLING_MARKUP) : undefined
  const estimatedCost = providerPrice
    ? Math.ceil(providerPrice * videoDuration * BILLING_MARKUP)
    : undefined
  const perSecondLabel = userPerSecond
    ? `≈${userPerSecond} ₽/сек`
    : 'цена уточняется провайдером'
  const costLabel = estimatedCost
    ? `${estimatedCost} ₽ за ${videoDuration} сек · ${perSecondLabel}`
    : perSecondLabel

  const selectedImage = IMAGE_MODELS.find((m) => m.id === imageModel)
  const imageUserPrice = selectedImage?.imagePrice
    ? Math.ceil(selectedImage.imagePrice * BILLING_MARKUP)
    : undefined
  const imageTotal = selectedImage?.imagePrice
    ? Math.ceil(selectedImage.imagePrice * imageCount * BILLING_MARKUP)
    : undefined
  const imagePerLabel = imageUserPrice
    ? `≈${imageUserPrice} ₽/шт`
    : 'цена уточняется провайдером'
  const imageCostLabel = imageTotal
    ? `${imageTotal} ₽ за ${imageCount} ${imageCount === 1 ? 'картинку' : 'картинки'} · ${imagePerLabel}`
    : imagePerLabel

  const bannerImageModel = IMAGE_MODELS.find((m) => m.id === bannerModel)
  const bannerBgCost = bannerImageModel?.imagePrice
    ? Math.ceil(bannerImageModel.imagePrice * BILLING_MARKUP)
    : undefined

  const customSizeValid =
    Number.isInteger(customWidth) && Number.isInteger(customHeight) &&
    customWidth >= 256 && customWidth <= 4096 &&
    customHeight >= 256 && customHeight <= 4096
  const effectiveImageSize = imageSize === 'custom'
    ? `${customWidth}x${customHeight}`
    : imageSize

  const availableVideoSizes = selectedVideo?.sizes ?? []
  const customVideoSizeValid = availableVideoSizes.includes(customVideoSize)
  const effectiveVideoSize = videoSize === 'custom'
    ? customVideoSize
    : videoSize
  // Два кадра идут через frame_images; один кадр — через обычное поле image,
  // которое поддерживают больше моделей. Модели без supportsFrames кадры не принимают.
  const videoFrames = selectedVideo?.supportsFrames && sourceImage && endImage
    ? [
        { dataUrl: sourceImage, type: 'first_frame' as const },
        { dataUrl: endImage, type: 'last_frame' as const }
      ]
    : []

  useEffect(() => {
    void api.accountStatus().then(setAccount).catch(() => {})
    return api.onAccountEvent((event) => {
      if (event.type === 'status') setAccount(event.status)
    })
  }, [api])

  useEffect(() => {
    if (!task || ['completed', 'failed', 'cancelled'].includes(task.status ?? '')) return
    const timer = setInterval(() => {
      void api.mediaVideoStatus(task.id).then((next) => {
        if (!next.ok) {
          setError(next.error ?? 'Не удалось проверить статус задачи')
          return
        }
        setTask((prev) => (prev ? { ...prev, status: next.status ?? prev.status } : prev))
        if (next.status === 'completed' && next.url) {
          setVideoUrl(next.url)
          setError(null)
          void api.mediaSave({
            dataUrl: next.url,
            name: 'milutti-video.mp4',
            projectPath
          }).then((saved) => {
            if (saved.ok && saved.path) setVideoFile(saved.path)
          }).catch(() => {})
        } else if (next.status === 'failed') {
          setError(next.error ?? 'Генерация видео не удалась')
        }
      }).catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err))
      })
    }, 5000)
    return () => clearInterval(timer)
  }, [api, task?.id, task?.status, projectPath])

  const pickImage = (
    event: ChangeEvent<HTMLInputElement>,
    set: (value: string | null) => void
  ): void => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => set(typeof reader.result === 'string' ? reader.result : null)
    reader.readAsDataURL(file)
    setVideoConfirmed(false)
  }

  const generateImage = async (): Promise<void> => {
    if (!imagePrompt.trim() || busy || !imageConfirmed || !customSizeValid) return
    setBusy(true)
    setError(null)
    try {
      const result = await api.mediaImageGenerate({
        model: imageModel,
        prompt: imagePrompt,
        size: effectiveImageSize || undefined,
        n: imageCount
      })
      if (!result.ok) setError(result.error ?? 'Не удалось создать изображение')
      else {
        // CSP запрещает удалённые img-src: даже если провайдер вернул ссылку,
        // превращаем её в data URL до показа и сохранения.
        const uris = await Promise.all((result.images ?? []).map((u) => normalizeMediaUri(u, api)))
        setImages(uris)
        const savedItems = await Promise.all(uris.map(async (uri, i) => {
          try {
            const saved = await api.mediaSave({
              dataUrl: uri,
              name: `картинка ${i + 1}.png`,
              projectPath
            })
            return saved.ok ? (saved.path ?? null) : null
          } catch {
            return null
          }
        }))
        setImageFiles(savedItems.filter((n): n is string => Boolean(n)))
        // Результат сразу же появляется в ленте чата, а не только
        // на этом экране: иначе после «Вернуться в чат» картинка пропадает.
        const attachments: SessionAttachment[] = uris.map((uri, i) => {
          const path = savedItems[i] ?? undefined
          return {
            uri,
            name: `картинка ${i + 1}.png`,
            ...(path ? { path } : {})
          }
        })
        if (attachments.length > 0) {
          onResult?.(attachments, `Готово — создано изображений: ${attachments.length}.`)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
      setImageConfirmed(false)
    }
  }

  const generateVideo = async (): Promise<void> => {
    if ((!videoPrompt.trim() && !sourceImage && !endImage) || busy || !videoConfirmed || !customVideoSizeValid) return
    setBusy(true)
    setError(null)
    setVideoUrl(null)
    setVideoFile(null)
    try {
      const result = await api.mediaVideoCreate({
        model: videoModel,
        prompt: videoPrompt,
        image: videoFrames.length === 0 ? (sourceImage ?? undefined) : undefined,
        frames: videoFrames.length > 0 ? videoFrames : undefined,
        size: videoFrames.length === 0 ? (effectiveVideoSize || undefined) : undefined,
        duration: videoDuration,
        aspectRatio: videoFrames.length > 0 ? 'adaptive' : aspectRatio,
        generateAudio
      })
      if (!result.ok || !result.id) {
        setError(result.error ?? 'Не удалось поставить задачу в очередь')
      } else {
        setTask({ id: result.id, status: result.status ?? 'queued' })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
      setVideoConfirmed(false)
    }
  }

  const generateBannerBackground = async (): Promise<void> => {
    if (!bannerPrompt.trim() || bannerBusy || !bannerConfirmed) return
    setBannerBusy(true)
    setError(null)
    try {
      const result = await api.mediaImageGenerate({
        model: bannerModel,
        prompt: bannerBackgroundPrompt(
          bannerPrompt,
          bannerSize,
          bannerText.split('|').map((s) => s.trim()).filter(Boolean)
        ),
        size: bannerImageSize(bannerSize)
      })
      if (!result.ok) setError(result.error ?? 'Не удалось создать фон')
      else if (result.images?.[0]) {
        setBannerBackground(result.images[0])
        setBannerResult(null)
        setBannerResultWebp(null)
        setBannerResultFile(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBannerBusy(false)
      setBannerConfirmed(false)
    }
  }

  const pickBannerBackground = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setBannerBackground(typeof reader.result === 'string' ? reader.result : null)
      setBannerResult(null)
      setBannerResultWebp(null)
      setBannerResultFile(null)
    }
    reader.readAsDataURL(file)
  }

  const composeBanner = async (): Promise<void> => {
    if (!bannerBackground || bannerBusy) return
    setBannerBusy(true)
    setError(null)
    try {
      const result = await api.bannerCompose({
        background: bannerBackground,
        size: bannerSize,
        text: bannerText.split('|').map((s) => s.trim()).filter(Boolean),
        legal: bannerLegal.split('\n').filter((line) => line.trim())
      })
      if (!result.ok || !result.dataUrl) {
        setError(result.error ?? 'Не удалось собрать баннер')
        return
      }
      setBannerResult(result.dataUrl)
      setBannerResultWebp(result.webpDataUrl ?? null)
      const saved = await api.mediaSave({
        dataUrl: result.dataUrl,
        name: `баннер-${bannerSize}.png`,
        projectPath
      }).catch(() => null)
      setBannerResultFile(saved?.ok ? (saved.path ?? null) : null)
      const path = saved?.ok ? (saved.path ?? undefined) : undefined
      onResult?.(
        [{
          uri: result.dataUrl,
          name: `баннер-${bannerSize}.png`,
          ...(path ? { path } : {})
        }],
        `Готово — баннер ${bannerSize} сохранён в чат.`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBannerBusy(false)
    }
  }

  const inputStyle = {
    width: '100%',
    boxSizing: 'border-box' as const,
    padding: '10px 12px',
    borderRadius: 8,
    border: `1px solid ${c.border}`,
    background: c.inputBg,
    color: c.text,
    fontSize: 13,
    fontFamily: 'inherit'
  }

  const labelStyle = { display: 'block', fontSize: 12, color: c.textSecondary, marginBottom: 6 }
  const hintStyle = {
    marginTop: 8, padding: '8px 10px', borderRadius: 8,
    background: c.sidebarBg, border: `1px solid ${c.border}`,
    fontSize: 12, color: c.textSecondary, lineHeight: 1.45
  }

  const tabButton = (id: Tab, label: string) => ({
    padding: '8px 16px',
    borderRadius: 8,
    border: `1px solid ${tab === id ? c.accent : c.border}`,
    background: tab === id ? c.accent : 'transparent',
    color: tab === id ? c.bg : c.textSecondary,
    cursor: 'pointer' as const,
    fontSize: 13,
    fontWeight: 600
  })

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '24px 28px 40px' }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <button
            onClick={onBack}
            title="Вернуться в чат"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 30, height: 30, borderRadius: 8,
              border: `1px solid ${c.border}`, background: 'transparent',
              color: c.textSecondary, cursor: 'pointer'
            }}
          >
            <IconBack />
          </button>
          <div>
            <div style={{ fontSize: 17, fontWeight: 700 }}>Генерация медиа</div>
            <div style={{ fontSize: 12, color: c.textSecondary }}>
              Картинки и видео через Milutti, без vpn
            </div>
          </div>
        </div>

        {!signedIn && (
          <div
            style={{
              padding: 16,
              borderRadius: 10,
              border: `1px solid ${c.border}`,
              background: c.sidebarBg,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16
            }}
          >
            <span style={{ fontSize: 13 }}>
              Для генерации нужно войти в аккаунт Milutti.
            </span>
            <button
              onClick={onLogin}
              style={{
                padding: '8px 14px', borderRadius: 8, border: 'none',
                background: c.accent, color: c.bg, cursor: 'pointer', fontWeight: 600, fontSize: 13
              }}
            >
              Войти
            </button>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <button style={tabButton('image', 'Картинки')} onClick={() => setTab('image')}>Картинки</button>
          <button style={tabButton('video', 'Видео')} onClick={() => setTab('video')}>Видео</button>
          <button style={tabButton('banner', 'Баннер')} onClick={() => setTab('banner')}>Баннер</button>
        </div>
        <div style={{ fontSize: 12, color: c.textSecondary, lineHeight: 1.45, marginBottom: 18 }}>
          Модели различаются по скорости, деталям и стоимости. Мы не переключаем их автоматически —
          выбери подходящую вручную; при отказе модели просто попробуй другую.
        </div>

        {error && (
          <div
            style={{
              padding: '10px 12px', borderRadius: 8, marginBottom: 14,
              background: c.errorBg, color: c.errorText, fontSize: 13
            }}
          >
            {error}
          </div>
        )}

        {tab === 'banner' ? (
          <>
            <div style={hintStyle}>
              Как это работает: 1) загрузи фон или сгенерируй его через AI вместе с надписями;
              2) задай размер и текст; 3) нажми «Собрать баннер». Надписи рисует модель,
              а юртекст добавляется кодом — он остаётся абсолютно точным.
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Размер · ШиринаxВысота</label>
              <input
                value={bannerSize}
                onChange={(e) => {
                  setBannerSize(e.target.value.trim())
                  setBannerResult(null)
                  setBannerResultWebp(null)
                  setBannerResultFile(null)
                }}
                placeholder="1920x630"
                style={inputStyle}
              />
              <div style={{ marginTop: 4, fontSize: 11, color: c.textSecondary }}>
                Любой размер, например 1200x628 или 1080x1080
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Фон баннера</label>
              <input type="file" accept="image/*" onChange={pickBannerBackground} style={{ fontSize: 12 }} />
              {bannerBackground && (
                <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <img
                    src={bannerBackground}
                    alt="Фон"
                    style={{ width: 96, height: 54, objectFit: 'cover', borderRadius: 6, border: `1px solid ${c.border}` }}
                  />
                  <button
                    onClick={() => {
                      setBannerBackground(null)
                      setBannerResult(null)
                      setBannerResultWebp(null)
                      setBannerResultFile(null)
                    }}
                    style={{ fontSize: 12, color: c.textSecondary, background: 'transparent', border: 'none', cursor: 'pointer' }}
                  >
                    Убрать
                  </button>
                </div>
              )}
              <div style={{ marginTop: 8, fontSize: 11, color: c.textSecondary }}>
                Можно загрузить готовый чистый фон — тогда результат совпадёт с эталоном один в один.
              </div>
            </div>

            <div style={{ marginBottom: 14, padding: 12, borderRadius: 10, border: `1px solid ${c.border}`, background: c.sidebarBg }}>
              <label style={labelStyle}>Или сгенерировать фон через AI (платно)</label>
              <textarea
                value={bannerPrompt}
                onChange={(e) => setBannerPrompt(e.target.value)}
                placeholder="Например: новогодний ювелирный баннер, тёмно-зелёная кожа, золотые орнаменты по краям, кольцо с бриллиантом"
                rows={2}
                style={{ ...inputStyle, resize: 'vertical' }}
              />
              <select
                value={bannerModel}
                onChange={(e) => {
                  setBannerModel(e.target.value)
                  setBannerConfirmed(false)
                }}
                style={{ ...inputStyle, marginTop: 8 }}
              >
                {IMAGE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {m.imagePrice ? Math.ceil(m.imagePrice * BILLING_MARKUP) : '?'} ₽
                  </option>
                ))}
              </select>
              <div style={{ marginTop: 8, fontSize: 12, color: c.text }}>
                Стоимость фона: ≈{bannerBgCost ?? '?'} ₽. Текст и пересборка — бесплатно.
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: c.text, marginTop: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={bannerConfirmed}
                  onChange={(e) => setBannerConfirmed(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                Я понимаю, что генерация фона платная ({bannerBgCost ?? '—'} ₽)
              </label>
              <button
                onClick={() => void generateBannerBackground()}
                disabled={bannerBusy || !signedIn || !bannerConfirmed || !bannerPrompt.trim()}
                style={{
                  marginTop: 10, padding: '8px 14px', borderRadius: 8, border: 'none',
                  background: bannerBusy || !signedIn || !bannerConfirmed || !bannerPrompt.trim() ? c.disabledBtn : c.accent,
                  color: c.bg, fontWeight: 600, fontSize: 12,
                  cursor: bannerBusy || !signedIn || !bannerConfirmed || !bannerPrompt.trim() ? 'default' : 'pointer'
                }}
              >
                {bannerBusy ? 'Рисуем фон…' : 'Сгенерировать фон'}
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Тексты баннера</label>
              <textarea
                value={bannerText}
                onChange={(e) => setBannerText(e.target.value)}
                rows={3}
                style={{ ...inputStyle, resize: 'vertical' }}
              />
              <div style={{ marginTop: 4, fontSize: 11, color: c.textSecondary }}>
                Одно поле: строки разделяй |. Надписи рисует модель и размещает в разных местах.
              </div>
              <div style={{ marginTop: 10 }}>
                <label style={{ display: 'block', fontSize: 11, color: c.textSecondary, marginBottom: 4 }}>
                  Юртекст — по строке на каждую надпись
                </label>
                <textarea
                  value={bannerLegal}
                  onChange={(e) => setBannerLegal(e.target.value)}
                  rows={2}
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </div>
            </div>

            <button
              onClick={() => void composeBanner()}
              disabled={bannerBusy || !bannerBackground}
              style={{
                padding: '10px 20px', borderRadius: 8, border: 'none',
                background: bannerBusy || !bannerBackground ? c.disabledBtn : c.accent,
                color: c.bg, fontWeight: 600, fontSize: 13,
                cursor: bannerBusy || !bannerBackground ? 'default' : 'pointer'
              }}
            >
              {bannerBusy ? 'Собираем…' : bannerResult ? 'Пересобрать с новыми текстами' : 'Собрать баннер'}
            </button>
            <div style={{ marginTop: 6, fontSize: 11, color: c.textSecondary }}>
              Бесплатно — можно пересобирать сколько угодно, меняя тексты.
            </div>

            {bannerResult && (
              <div style={{ marginTop: 22 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
                  Готовый баннер
                  <span style={{ marginLeft: 10, fontSize: 11, fontWeight: 400, color: c.textSecondary }}>
                    Добавлен в ленту чата · <button onClick={onBack} style={{ border: 'none', background: 'transparent', color: c.accent, cursor: 'pointer', fontSize: 11, fontFamily: 'inherit', padding: 0 }}>открыть</button>
                  </span>
                </div>
                <div style={{ border: `1px solid ${c.border}`, borderRadius: 10, padding: 8, background: c.sidebarBg }}>
                  <img src={bannerResult} alt="Баннер" style={{ width: '100%', borderRadius: 6, display: 'block' }} />
                  <div style={{ marginTop: 8, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                    <a href={bannerResult} download={`баннер-${bannerSize}.png`} style={{ fontSize: 12, color: c.accent }}>
                      Скачать PNG
                    </a>
                    {bannerResultWebp && (
                      <a href={bannerResultWebp} download={`баннер-${bannerSize}.webp`} style={{ fontSize: 12, color: c.accent }}>
                        Скачать WebP
                      </a>
                    )}
                  </div>
                  {bannerResultFile && (
                    <div style={{ marginTop: 6, fontSize: 11, color: c.textSecondary }}>
                      Сохранено: {bannerResultFile}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        ) : tab === 'image' ? (
          <>
            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Модель</label>
              <select
                value={imageModel}
                onChange={(e) => {
                  setImageModel(e.target.value)
                  setImageConfirmed(false)
                }}
                style={inputStyle}
              >
                {IMAGE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {m.imagePrice ? Math.ceil(m.imagePrice * BILLING_MARKUP) : '?'} ₽
                  </option>
                ))}
              </select>
              <div style={hintStyle}>
                <div>{selectedImage?.description}</div>
                <div style={{ marginTop: 6, color: c.text, fontWeight: 600 }}>
                  Стоимость: {imageCostLabel}
                </div>
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Что нарисовать</label>
              <textarea
                value={imagePrompt}
                onChange={(e) => setImagePrompt(e.target.value)}
                placeholder="Например: кот-астронавт на фоне туманности, реализм"
                rows={3}
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>
            <div style={{ display: 'flex', gap: 12, marginBottom: 14 }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>Размер</label>
                <select
                  value={imageSize}
                  onChange={(e) => {
                    setImageSize(e.target.value)
                    setImageConfirmed(false)
                  }}
                  style={inputStyle}
                >
                  {IMAGE_SIZE_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                  <option value="custom">Свой размер…</option>
                </select>
                {imageSize === 'custom' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
                    <input
                      type="number" min={256} max={4096} step={64}
                      value={customWidth}
                      onChange={(e) => {
                        setCustomWidth(Number(e.target.value))
                        setImageConfirmed(false)
                      }}
                      style={{ ...inputStyle, width: 100 }}
                    />
                    <span style={{ fontSize: 12, color: c.textSecondary }}>×</span>
                    <input
                      type="number" min={256} max={4096} step={64}
                      value={customHeight}
                      onChange={(e) => {
                        setCustomHeight(Number(e.target.value))
                        setImageConfirmed(false)
                      }}
                      style={{ ...inputStyle, width: 100 }}
                    />
                    <span style={{ fontSize: 11, color: c.textSecondary }}>
                      пиксели, 256–4096
                    </span>
                  </div>
                )}
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>Количество</label>
                <select
                  value={imageCount}
                  onChange={(e) => {
                    setImageCount(Number(e.target.value))
                    setImageConfirmed(false)
                  }}
                  style={inputStyle}
                >
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} шт.</option>)}
                </select>
              </div>
            </div>
            <div
              style={{
                padding: '10px 12px', borderRadius: 8, marginBottom: 12,
                background: c.errorBg, border: `1px solid ${c.border}`,
                color: c.errorText, fontSize: 12, lineHeight: 1.45
              }}
            >
              ⚠️ Генерация картинок платная. Выбрано: <b>{imageCostLabel}</b>.
              Сумма спишется с баланса Milutti; если картинки не получится создать — деньги вернутся.
            </div>
            <label
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                fontSize: 12, color: c.text, marginBottom: 14, cursor: 'pointer'
              }}
            >
              <input
                type="checkbox"
                checked={imageConfirmed}
                onChange={(e) => setImageConfirmed(e.target.checked)}
                style={{ cursor: 'pointer' }}
              />
              Я понимаю, что генерация картинок платная ({imageTotal ?? '—'} ₽)
            </label>
            <button
              onClick={() => void generateImage()}
              disabled={busy || !signedIn || !imageConfirmed || !imagePrompt.trim() || !customSizeValid}
              style={{
                padding: '10px 20px', borderRadius: 8, border: 'none',
                background: busy || !signedIn || !imageConfirmed || !imagePrompt.trim() || !customSizeValid ? c.disabledBtn : c.accent,
                color: c.bg, fontWeight: 600, fontSize: 13,
                cursor: busy || !signedIn || !imageConfirmed || !imagePrompt.trim() || !customSizeValid ? 'default' : 'pointer'
              }}
            >
              {busy ? 'Рисуем…' : 'Создать'}
            </button>

            {images.length > 0 && (
              <div style={{ marginTop: 22 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
                  Результат
                  <span style={{ marginLeft: 10, fontSize: 11, fontWeight: 400, color: c.textSecondary }}>
                    Добавлен в ленту чата · <button onClick={onBack} style={{ border: 'none', background: 'transparent', color: c.accent, cursor: 'pointer', fontSize: 11, fontFamily: 'inherit', padding: 0 }}>открыть</button>
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                  {images.map((src, i) => (
                    <div key={i} style={{ border: `1px solid ${c.border}`, borderRadius: 10, padding: 8, background: c.sidebarBg }}>
                      <img src={src} alt={`Результат ${i + 1}`} style={{ width: '100%', borderRadius: 6, display: 'block' }} />
                      <a
                        href={src}
                        download={`milutti-image-${i + 1}.png`}
                        style={{ display: 'inline-block', marginTop: 8, fontSize: 12, color: c.accent }}
                      >
                        Скачать
                      </a>
                      {imageFiles[i] && (
                        <div style={{ marginTop: 4, fontSize: 11, color: c.textSecondary }}>
                          Сохранено: {imageFiles[i]}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Модель</label>
              <select
                value={videoModel}
                onChange={(e) => {
                  const id = e.target.value
                  setVideoModel(id)
                  const model = VIDEO_MODELS.find((m) => m.id === id)
                  const qualities = Object.keys(model?.prices ?? {})
                  if (videoSize === 'custom' && !model?.sizes?.length) {
                    setVideoSize(qualities[0] ?? '720p')
                  } else if (videoSize !== 'custom' && qualities.length > 0 && !qualities.includes(videoSize)) {
                    setVideoSize(qualities[0] ?? '720p')
                  }
                  if (model?.sizes?.length && !model.sizes.includes(customVideoSize)) {
                    setCustomVideoSize(model.sizes[0] ?? '')
                  }
                  // Модель без поддержки кадров не примет последний кадр.
                  if (!model?.supportsFrames) setEndImage(null)
                  setVideoConfirmed(false)
                }}
                style={inputStyle}
              >
                {VIDEO_MODELS.map((m) => {
                  const prices = Object.values(m.prices ?? {})
                  const min = prices.length ? Math.min(...prices) : undefined
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} — от {min ? Math.ceil(min * BILLING_MARKUP) : '?'} ₽/сек
                    </option>
                  )
                })}
              </select>
              <div style={hintStyle}>
                <div>{selectedVideo?.description}</div>
                <div style={{ marginTop: 6, color: c.text, fontWeight: 600 }}>
                  Стоимость: {costLabel}
                </div>
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Сцена</label>
              <textarea
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                placeholder="Например: медленный полёт над ночным городом, дождь, неоновые вывески"
                rows={3}
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>
            <div style={{ display: 'flex', gap: 12, marginBottom: 14 }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>Качество</label>
                <select
                  value={videoSize}
                  onChange={(e) => {
                    setVideoSize(e.target.value)
                    setVideoConfirmed(false)
                  }}
                  style={inputStyle}
                >
                  {(availableQualities.length ? availableQualities : (['480p', '720p', '1080p'] as VideoQuality[])).map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {availableVideoSizes.length > 0 && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12, color: c.text, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={videoSize === 'custom'}
                      onChange={(e) => {
                        setVideoSize(e.target.checked ? 'custom' : (availableQualities[0] ?? '720p'))
                        setVideoConfirmed(false)
                      }}
                    />
                    Точный размер
                  </label>
                )}
                {videoSize === 'custom' && availableVideoSizes.length > 0 && (
                  <>
                    <select
                      value={customVideoSize}
                      onChange={(e) => {
                        setCustomVideoSize(e.target.value)
                        setVideoConfirmed(false)
                      }}
                      style={{ ...inputStyle, marginTop: 8 }}
                    >
                      {availableVideoSizes.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <div style={{ marginTop: 6, fontSize: 11, color: c.textSecondary }}>
                      Модель принимает только эти размеры — произвольные значения провайдер отклонит.
                    </div>
                  </>
                )}
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>Длительность, сек</label>
                <select
                  value={videoDuration}
                  onChange={(e) => {
                    setVideoDuration(Number(e.target.value))
                    setVideoConfirmed(false)
                  }}
                  style={inputStyle}
                >
                  {[4, 8, 12].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>Ориентация</label>
                <select
                  value={aspectRatio}
                  onChange={(e) => {
                    setAspectRatio(e.target.value)
                    setVideoConfirmed(false)
                  }}
                  style={inputStyle}
                >
                  <option value="16:9">Горизонтально (16:9)</option>
                  <option value="9:16">Вертикально (9:16)</option>
                  <option value="1:1">Квадрат (1:1)</option>
                  <option value="4:3">Горизонтально (4:3)</option>
                  <option value="3:4">Вертикально (3:4)</option>
                </select>
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: c.text, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={generateAudio}
                  onChange={(e) => {
                    setGenerateAudio(e.target.checked)
                    setVideoConfirmed(false)
                  }}
                />
                Генерировать звук
              </label>
              <div style={{ marginTop: 4, fontSize: 11, color: c.textSecondary }}>
                Если провайдер блокирует звук по авторским правам, выключи галочку — видео выйдет без звука.
              </div>
            </div>
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <label style={labelStyle}>
                    {selectedVideo?.supportsFrames ? 'Первый кадр (необязательно)' : 'Картинка для анимации (необязательно)'}
                  </label>
                  <input type="file" accept="image/*" onChange={(e) => pickImage(e, setSourceImage)} style={{ fontSize: 12 }} />
                  {sourceImage && (
                    <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
                      <img src={sourceImage} alt="Первый кадр" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 6 }} />
                      <button onClick={() => { setSourceImage(null); setVideoConfirmed(false) }} style={{ fontSize: 12, color: c.textSecondary, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                        Убрать
                      </button>
                    </div>
                  )}
                </div>
                {selectedVideo?.supportsFrames && (
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <label style={labelStyle}>Последний кадр (необязательно)</label>
                    <input type="file" accept="image/*" onChange={(e) => pickImage(e, setEndImage)} style={{ fontSize: 12 }} />
                    {endImage && (
                      <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
                        <img src={endImage} alt="Последний кадр" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 6 }} />
                        <button onClick={() => { setEndImage(null); setVideoConfirmed(false) }} style={{ fontSize: 12, color: c.textSecondary, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                          Убрать
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {videoFrames.length > 0 && (
                <div style={{ marginTop: 10, fontSize: 11.5, color: c.textSecondary }}>
                  При двух кадрах форма и размер видео берутся из картинки — выбранный размер не передаётся.
                </div>
              )}
            </div>
            <div
              style={{
                padding: '10px 12px', borderRadius: 8, marginBottom: 12,
                background: c.errorBg, border: `1px solid ${c.border}`,
                color: c.errorText, fontSize: 12, lineHeight: 1.45
              }}
            >
              ⚠️ Генерация видео — платная и самая дорогая. Выбрано: <b>{costLabel}</b>.
              Сумма спишется с баланса Milutti при создании задачи; точная цена зависит от модели,
              качества и длительности. Если задачи не получится создать — деньги вернутся.
            </div>
            <label
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                fontSize: 12, color: c.text, marginBottom: 14, cursor: 'pointer'
              }}
            >
              <input
                type="checkbox"
                checked={videoConfirmed}
                onChange={(e) => setVideoConfirmed(e.target.checked)}
                style={{ cursor: 'pointer' }}
              />
              Я понимаю, что генерация видео платная ({estimatedCost ?? '—'} ₽)
            </label>
            <button
              onClick={() => void generateVideo()}
              disabled={busy || !signedIn || !videoConfirmed || !customVideoSizeValid || (!videoPrompt.trim() && !sourceImage && !endImage)}
              style={{
                padding: '10px 20px', borderRadius: 8, border: 'none',
                background: busy || !signedIn || !videoConfirmed || !customVideoSizeValid || (!videoPrompt.trim() && !sourceImage && !endImage) ? c.disabledBtn : c.accent,
                color: c.bg, fontWeight: 600, fontSize: 13,
                cursor: busy || !signedIn || !videoConfirmed || !customVideoSizeValid || (!videoPrompt.trim() && !sourceImage && !endImage) ? 'default' : 'pointer'
              }}
            >
              {busy ? 'Ставим задачу…' : 'Создать видео'}
            </button>

            {task && (
              <div style={{ marginTop: 22, padding: 14, border: `1px solid ${c.border}`, borderRadius: 10, background: c.sidebarBg }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Задача #{task.id?.slice(0, 12)}…</div>
                <div style={{ fontSize: 12, color: c.textSecondary }}>
                  Статус: {task.status === 'in_progress' ? 'в работе' : task.status === 'queued' ? 'в очереди' : task.status === 'completed' ? 'готово' : task.status === 'failed' ? 'ошибка' : 'отменено'}
                </div>
                {videoUrl && (
                  <div style={{ marginTop: 12 }}>
                    <video src={videoUrl} controls style={{ width: '100%', maxWidth: 520, borderRadius: 8 }} />
                    <a
                      href={videoUrl}
                      download="milutti-video.mp4"
                      style={{ display: 'inline-block', marginTop: 8, fontSize: 12, color: c.accent }}
                    >
                      Скачать видео
                    </a>
                    {videoFile && (
                      <div style={{ marginTop: 4, fontSize: 11, color: c.textSecondary }}>
                        Сохранено: {videoFile}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
