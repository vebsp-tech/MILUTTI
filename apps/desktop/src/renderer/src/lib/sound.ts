/** Звуковое оповещение об окончании ответа. Сигнал синтезируется локально, без аудиофайлов. */

type AudioContextCtor = typeof AudioContext

let context: AudioContext | null = null

function contextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as typeof window & { webkitAudioContext?: AudioContextCtor }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

function ensureContext(): AudioContext | null {
  if (context) return context
  const Ctor = contextCtor()
  if (!Ctor) return null
  context = new Ctor()
  return context
}

/** Готовит аудиоконтекст после первого действия пользователя (требование автополитики). */
export function primeSound(): void {
  const ctx = ensureContext()
  if (!ctx || ctx.state !== 'suspended') return
  void ctx.resume().catch(() => {})
}

/**
 * Двухтоновый сигнал. Если Web Audio недоступен или не удалось снять блокировку
 * автополитики, вызывается резервный системный звук через основной процесс.
 */
export function playAnswerSound(onFallback?: () => void): void {
  const ctx = ensureContext()
  if (!ctx) {
    onFallback?.()
    return
  }

  const emit = (): void => {
    const now = ctx.currentTime
    const notes = [880, 1174.66]
    notes.forEach((frequency, index) => {
      const start = now + index * 0.16
      const tone = ctx.createOscillator()
      const gain = ctx.createGain()
      tone.type = 'sine'
      tone.frequency.setValueAtTime(frequency, start)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34)
      tone.connect(gain)
      gain.connect(ctx.destination)
      tone.start(start)
      tone.stop(start + 0.35)
    })
  }

  if (ctx.state === 'suspended') {
    void ctx.resume().then(emit).catch(() => onFallback?.())
  } else {
    emit()
  }
}
