/** Bips et synthé 8 bits WebAudio pour « Krakie's Graph Drift ». Coupé par défaut. */
type Note = [freq: number, dur: number, type?: OscillatorType, vol?: number]

const SEQ: Record<string, Note[]> = {
  shiftCur: [[440, 0.04, 'triangle', 0.06], [659, 0.06, 'triangle', 0.06]],
  shiftNeo: [[587, 0.04, 'square', 0.04], [440, 0.05, 'square', 0.04]],
  gate: [[523, 0.04, 'square', 0.04], [784, 0.05, 'square', 0.04], [1047, 0.08, 'triangle', 0.05]],
  link: [[659, 0.04, 'triangle', 0.05], [880, 0.04, 'triangle', 0.05], [1175, 0.07, 'triangle', 0.05]],
  smash: [[260, 0.05, 'sawtooth', 0.06], [520, 0.04, 'square', 0.05], [880, 0.08, 'square', 0.05]],
  turbo: [[392, 0.05, 'sawtooth', 0.04], [523, 0.05, 'sawtooth', 0.04], [784, 0.06, 'square', 0.05], [1175, 0.12, 'triangle', 0.06]],
  shield: [[587, 0.07, 'triangle', 0.06], [880, 0.09, 'triangle', 0.06]],
  heal: [[523, 0.06, 'triangle', 0.05], [659, 0.06, 'triangle', 0.05], [784, 0.1, 'triangle', 0.06]],
  hit: [[240, 0.08, 'sawtooth', 0.07], [150, 0.12, 'sawtooth', 0.07], [95, 0.16, 'sawtooth', 0.06]],
  level: [[440, 0.06, 'square', 0.04], [554, 0.06, 'square', 0.04], [659, 0.06, 'square', 0.04], [880, 0.14, 'triangle', 0.06]],
  over: [[392, 0.14, 'sawtooth', 0.05], [330, 0.14, 'sawtooth', 0.05], [262, 0.14, 'sawtooth', 0.05], [196, 0.32, 'sawtooth', 0.05]],
}

export class DriftSfx {
  enabled = false
  private ctx: AudioContext | null = null

  setEnabled(on: boolean) {
    this.enabled = on
    if (!on) return
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!this.ctx && AC) this.ctx = new AC()
      void this.ctx?.resume()
    } catch { this.ctx = null }
  }

  play(name: string) {
    const ctx = this.ctx
    if (!this.enabled || !ctx || ctx.state !== 'running') return
    let t = ctx.currentTime
    for (const [f, d, type = 'square', vol = 0.05] of SEQ[name] ?? []) {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = type
      o.frequency.value = f
      g.gain.setValueAtTime(vol, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + d)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + d + 0.02)
      t += d
    }
  }

  close() {
    try { void this.ctx?.close() } catch { /* ignoré */ }
    this.ctx = null
  }
}
