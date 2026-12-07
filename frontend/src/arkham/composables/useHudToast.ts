import { readonly, ref } from 'vue'

export type HudToastTone = 'success' | 'info'

export interface HudToastItem {
  id: number
  title: string
  detail?: string
  tone: HudToastTone
}

const toasts = ref<HudToastItem[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let nextToastId = 1

export function dismissHudToast(id: number) {
  const timer = timers.get(id)
  if (timer !== undefined) {
    clearTimeout(timer)
    timers.delete(id)
  }
  toasts.value = toasts.value.filter((item) => item.id !== id)
}

export function showHudToast(options: {
  title: string
  detail?: string
  tone?: HudToastTone
  durationMs?: number
}): number {
  const id = nextToastId++
  const item: HudToastItem = {
    id,
    title: options.title,
    detail: options.detail,
    tone: options.tone ?? 'success',
  }
  // Keep at most 2 stacked toasts so the top area never gets cluttered
  const trimmed = toasts.value.slice(-1)
  toasts.value = [...trimmed, item]

  const duration = options.durationMs ?? 4200
  if (duration > 0) {
    const timer = setTimeout(() => dismissHudToast(id), duration)
    timers.set(id, timer)
  }
  return id
}

export function clearAllHudToasts() {
  for (const timer of timers.values()) clearTimeout(timer)
  timers.clear()
  toasts.value = []
}

export function useHudToast() {
  return {
    toasts: readonly(toasts),
    showHudToast,
    dismissHudToast,
    clearAllHudToasts,
  }
}
