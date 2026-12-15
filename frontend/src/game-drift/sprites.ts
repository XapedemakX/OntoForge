/** Chargement des frames du bolide de Krakie (public/krakie/anim/bolide-1..4.svg) en canvas 32×32, avec repli pixel art. */
export interface BolideSprites {
  frames: HTMLCanvasElement[]
  durations: number[]
}

const FRAMES = 4
const DEFAULT_MS = [110, 110, 110, 110]
const TIMEOUT = 8000
const base = () => (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')

const mk32 = () => { const c = document.createElement('canvas'); c.width = c.height = 32; return c }

function inked(c: HTMLCanvasElement) {
  try {
    const d = c.getContext('2d')!.getImageData(0, 0, 32, 32).data
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true
    return false
  } catch { return true }
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const i = new Image()
    let done = false
    const end = (v: HTMLImageElement | null) => { if (!done) { done = true; clearTimeout(t); res(v) } }
    const t = setTimeout(() => end(null), TIMEOUT)
    i.onload = () => { const d = i.decode?.(); if (d) d.then(() => end(i), () => end(i)); else end(i) }
    i.onerror = () => end(null)
    i.src = src
  })
}

async function frameCanvas(url: string): Promise<HTMLCanvasElement | null> {
  for (const u of [url, url + (url.includes('?') ? '&' : '?') + 'r=' + Date.now()]) {
    const img = await loadImg(u)
    if (!img) continue
    const c = mk32(), x = c.getContext('2d')!
    x.imageSmoothingEnabled = false
    try { x.drawImage(img, 0, 0, 32, 32) } catch { continue }
    if (inked(c)) return c
  }
  return null
}

/** Repli pixel art fidèle de Krakie dans son bolide rouge si les SVG sont indisponibles. */
export function fallbackBolide(): BolideSprites {
  const K = '#0B2B33', R = '#D6453D', r = '#8F2420', W = '#FFFFFF', L = '#1FA39E', H = '#7FDCD4', G = '#CDEFF5', g = '#8A99A3'
  const frames = [0, 1].map(f => {
    const c = mk32(), x = c.getContext('2d')!
    // tête de Krakie
    x.fillStyle = K; x.fillRect(6, 4, 15, 13)
    x.fillStyle = L; x.fillRect(7, 5, 13, 11)
    x.fillStyle = H; x.fillRect(8, 5, 5, 3)
    x.fillStyle = K; x.fillRect(9, 10, 3, 4); x.fillRect(16, 10, 3, 4)
    x.fillStyle = W; x.fillRect(9, 10, 1, 1); x.fillRect(16, 10, 1, 1)
    // pare-brise
    x.fillStyle = K; x.fillRect(20, 15, 5, 5)
    x.fillStyle = G; x.fillRect(21, 16, 3, 3)
    // carrosserie du bolide
    x.fillStyle = K; x.fillRect(1, 19, 29, 9)
    x.fillStyle = R; x.fillRect(2, 20, 27, 6)
    x.fillStyle = W; x.fillRect(2, 22, 26, 1)
    x.fillStyle = r; x.fillRect(2, 26, 27, 1)
    // roues
    for (const wx of [7, 24]) {
      x.fillStyle = K; x.fillRect(wx - 3, 25, 6, 6)
      x.fillStyle = g; x.fillRect(wx - 1, 27, 2, 2)
      if (f % 2) { x.fillStyle = K; x.fillRect(wx, 27, 1, 1) }
    }
    return c
  })
  return { frames, durations: [140, 140] }
}

export async function loadBolideSprites(): Promise<BolideSprites> {
  const b = base()
  let durations = DEFAULT_MS
  try {
    const r = await fetch(b + 'krakie/anim/manifest.json', { cache: 'no-cache' })
    if (r.ok) {
      const m = await r.json()
      if (Array.isArray(m?.bolide) && m.bolide.length >= 2) durations = m.bolide
    }
  } catch { /* manifeste facultatif */ }
  const n = durations.length || FRAMES
  const urls = Array.from({ length: n }, (_, k) => `${b}krakie/anim/bolide-${k + 1}.svg`)
  const got = await Promise.all(urls.map(frameCanvas))
  if (got.some(x => !x)) {
    console.warn("[Krakie's Graph Drift] sprites bolide incomplets → silhouette pixel art de repli")
    return fallbackBolide()
  }
  return { frames: got as HTMLCanvasElement[], durations }
}
