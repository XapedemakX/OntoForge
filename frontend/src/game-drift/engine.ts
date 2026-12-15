import {
  ANY_GATES,
  CURIOSITY_GATES,
  GRAPH_EDGES,
  GRAPH_NODES,
  NEO4J_GATES,
  TRAP_NODES,
  computeScore,
  gateMatches,
  isTrapWave,
  levelForDistance,
  nextTarget,
  type DriftTarget,
  type EntityKind,
  type GateTarget,
} from './content'
import { drawText, norm, textCanvas, textWidth } from './font'
import type { DriftSfx } from './audio'
import type { BolideSprites } from './sprites'

export type Phase = 'ready' | 'playing' | 'paused' | 'over'

export interface DriftHud {
  score: number
  lives: number
  level: number
  meters: number
  target: DriftTarget
  mult: number
  nodes: number
  links: number
  shield: boolean
  inf: number
  overdrive: boolean
  trap: boolean
}

export interface DriftResult {
  score: number
  meters: number
  nodes: number
  links: number
  level: number
}

export interface DriftEngineOpts {
  canvas: HTMLCanvasElement
  reduced: boolean
  sfx: DriftSfx
  sprites: () => BolideSprites | null
  labels: { score: string; level: string; curiosity: string; neo4j: string; overdrive: string; trap: string }
  on: {
    phase(p: Phase): void
    hud(h: DriftHud): void
    say(key: string, params?: Record<string, string | number>): void
    over(r: DriftResult): void
  }
}

const C = {
  ink: '#0B2B33',
  abyss: '#061A1F',
  sky1: '#071F26',
  sky2: '#0B2B33',
  sky3: '#0E3940',
  road: '#10242D',
  roadAlt: '#132B35',
  cur: '#1FA39E',
  curHi: '#7FDCD4',
  neo: '#E0A23B',
  neoHi: '#F3C468',
  any: '#BFF3EE',
  red: '#D6453D',
  redD: '#8F2420',
  paper: '#F5E6C8',
  grey: '#8A99A3',
  greyHi: '#B8C4CB',
  glass: '#CDEFF5',
  purple: '#C79BF2',
  purpleHi: '#E2C8FA',
  blue: '#3E5C9A',
  orange: '#F5861F',
  yellow: '#FFE27A',
  white: '#FFFFFF',
}

interface Entity {
  id: number
  kind: EntityKind
  lane: number
  x: number
  y: number
  w: number
  h: number
  label: string
  gateTarget?: GateTarget
  ph: number
  weave?: number
}

interface Part {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  c: string
  s: number
}

interface Pop {
  x: number
  y: number
  text: string
  color: string
  life: number
}

interface SkyNode {
  label: string
  x: number
  y: number
  target: DriftTarget
  t: number
}

interface SkyEdge {
  from: number
  to: number
  label: string
  target: DriftTarget
  t: number
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]
const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

function line(x: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1)
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (let n = 0; n < 400; n++) {
    x.fillRect(x0, y0, 1, 1)
    if (x0 === x1 && y0 === y1) break
    const e2 = 2 * err
    if (e2 >= dy) { err += dy; x0 += sx }
    if (e2 <= dx) { err += dx; y0 += sy }
  }
}

const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...']
const heartCache = new Map<boolean, HTMLCanvasElement>()
function heartSprite(on: boolean): HTMLCanvasElement {
  const hit = heartCache.get(on)
  if (hit) return hit
  const c = mk(7, 6), x = c.getContext('2d')!
  HEART.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === 'X') {
      x.fillStyle = on ? (j < 2 && i < 3 ? '#FF8A80' : C.red) : '#1F4A50'
      x.fillRect(i, j, 1, 1)
    }
  }))
  heartCache.set(on, c)
  return c
}

const pillCache = new Map<string, HTMLCanvasElement>()
function pillSprite(style: 'node' | 'edge' | 'shacl' | 'inf' | 'forge', label: string, sub?: DriftTarget): HTMLCanvasElement {
  const key = `${style}|${sub ?? ''}|${label}`
  const hit = pillCache.get(key)
  if (hit) return hit
  const txt = norm(label)
  const tw = textWidth(txt)
  const h = 9
  const w = tw + (style === 'edge' ? 9 : 8)
  const c = mk(w, h), x = c.getContext('2d')!
  let fill = C.cur, hi = C.curHi, out = C.ink, fg = C.ink
  if (style === 'node') {
    fill = sub === 'neo4j' ? C.neo : C.cur
    hi = sub === 'neo4j' ? C.neoHi : C.curHi
  } else if (style === 'edge') {
    fill = C.curHi; hi = C.white
  } else if (style === 'shacl') {
    fill = C.glass; hi = C.white; out = C.white; fg = C.blue
  } else if (style === 'inf') {
    fill = C.purple; hi = C.purpleHi; out = C.white
  } else if (style === 'forge') {
    fill = C.yellow; hi = C.white; out = C.orange
  }

  for (let r = 0; r < h; r++) {
    const d = Math.min(r, h - 1 - r)
    const l = style === 'node' ? Math.max(0, 2 - d) : 0
    const rt = style === 'edge' ? Math.round(Math.abs(r - (h - 1) / 2)) : l
    x.fillStyle = out
    x.fillRect(l, r, w - l - rt, 1)
    if (r > 0 && r < h - 1) {
      x.fillStyle = fill
      x.fillRect(l + 1, r, Math.max(1, w - l - rt - 2), 1)
    }
  }
  x.fillStyle = hi
  x.fillRect(2, 1, Math.max(1, w - (style === 'edge' ? 8 : 5)), 1)
  x.drawImage(textCanvas(txt, fg), 4, 2)
  pillCache.set(key, c)
  return c
}

export class DriftEngine {
  W = 300
  H = 200
  scale = 3
  phase: Phase = 'ready'

  private ctx: CanvasRenderingContext2D
  private bg: HTMLCanvasElement | null = null
  private raf = 0
  private last = 0
  private clock = 0
  private nextId = 1

  // état de partie
  private score = 0
  private lives = 3
  private meters = 0
  private level = 1
  private target: DriftTarget = 'curiosity'
  private mult = 1
  private streak = 0
  private nodesCount = 0
  private linksCount = 0
  private shield = false
  private inf = 0 // 0..100
  private overdriveT = 0

  // véhicule & voie
  private lane = 1
  private ky = 130
  private kx = 42
  private turbo = false
  private brake = false
  private keyU = false
  private keyD = false
  private keyL = false
  private keyR = false
  private laneCooldown = 0
  private invuln = 0
  private shake = 0
  private flash = 0
  private flashColor = C.red
  private shiftFlash = 0
  private animT = 0
  private roadScroll = 0
  private waveT = 0.6
  private pendingNode = false
  private prevTrap = false

  // monde & constellation
  private entities: Entity[] = []
  private parts: Part[] = []
  private pops: Pop[] = []
  private stars: { x: number; y: number; s: number; ph: number }[] = []
  private skyNodes: SkyNode[] = []
  private skyEdges: SkyEdge[] = []

  constructor(private o: DriftEngineOpts) {
    this.ctx = o.canvas.getContext('2d')!
    for (let i = 0; i < 28; i++) {
      this.stars.push({ x: Math.random() * 340, y: 27 + Math.random() * 58, s: Math.random() < 0.25 ? 2 : 1, ph: Math.random() * 6 })
    }
    this.seedDemoSky()
  }

  private seedDemoSky() {
    this.skyNodes = [
      { label: 'CAR', x: 0.22, y: 0.34, target: 'curiosity', t: 0 },
      { label: 'ENGINE', x: 0.48, y: 0.25, target: 'curiosity', t: 0 },
      { label: 'MECHANIC', x: 0.74, y: 0.42, target: 'neo4j', t: 0 },
    ]
    this.skyEdges = [
      { from: 0, to: 1, label: 'HAS PART', target: 'curiosity', t: 0 },
      { from: 2, to: 0, label: 'FIXES', target: 'neo4j', t: 0 },
    ]
  }

  start() { this.loop(performance.now()) }
  destroy() { cancelAnimationFrame(this.raf) }
  private setPhase(p: Phase) { this.phase = p; this.o.on.phase(p) }

  newGame() {
    this.score = 0
    this.lives = 3
    this.meters = 0
    this.level = 1
    this.target = 'curiosity'
    this.mult = 1
    this.streak = 0
    this.nodesCount = 0
    this.linksCount = 0
    this.shield = false
    this.inf = 0
    this.overdriveT = 0
    this.lane = 1
    this.ky = this.laneCenterY(1)
    this.kx = Math.max(30, Math.round(this.W * 0.16))
    this.invuln = 0
    this.shake = 0
    this.flash = 0
    this.shiftFlash = 0
    this.waveT = 0.5
    this.pendingNode = false
    this.prevTrap = false
    this.entities = []
    this.parts = []
    this.pops = []
    this.skyNodes = []
    this.skyEdges = []
    this.setPhase('playing')
    this.emit()
  }

  pause() { if (this.phase === 'playing') this.setPhase('paused') }
  resume() { if (this.phase === 'paused') { this.last = performance.now(); this.setPhase('playing') } }

  setKeys(k: { u?: boolean; d?: boolean; l?: boolean; r?: boolean }) {
    if (k.u !== undefined) this.keyU = k.u
    if (k.d !== undefined) this.keyD = k.d
    if (k.l !== undefined) this.keyL = k.l
    if (k.r !== undefined) this.keyR = k.r
  }

  moveLane(delta: -1 | 1, repeatDelay = 0.28) {
    if (this.phase !== 'playing') return
    this.laneCooldown = repeatDelay
    const next = Math.max(0, Math.min(2, this.lane + delta))
    if (next !== this.lane) {
      this.lane = next
      this.burst(this.kx - 10, this.ky, this.targetColor(), 4)
    }
  }

  setLaneByClientY(clientY: number) {
    if (this.phase !== 'playing') return
    const b = this.o.canvas.getBoundingClientRect()
    if (!b.height) return
    const y = ((clientY - b.top) / b.height) * this.H
    const { roadTop, laneH } = this.roadGeom()
    if (y < roadTop - 6) return
    const idx = Math.max(0, Math.min(2, Math.floor((y - roadTop) / laneH)))
    if (idx !== this.lane) this.lane = idx
  }

  shiftTarget() {
    if (this.phase !== 'playing') return
    this.target = nextTarget(this.target)
    this.shiftFlash = 0.25
    this.o.sfx.play(this.target === 'curiosity' ? 'shiftCur' : 'shiftNeo')
    const col = this.targetColor()
    this.burst(this.kx, this.ky, col, 8)
    this.pop(this.kx + 6, this.ky - 16, this.target === 'curiosity' ? 'CURIOSITY' : 'NEO4J', col)
    this.o.on.say(this.target === 'curiosity' ? 'drift.say.curiosity' : 'drift.say.neo4j')
    this.emit()
  }

  resize(availW: number, availH: number) {
    let s = 1
    for (let c = 5; c >= 1; c--) {
      if (Math.floor(availW / c) >= 180 && Math.floor(availH / c) >= 165) { s = c; break }
    }
    this.scale = s
    this.W = Math.max(180, Math.min(320, Math.floor(availW / s)))
    this.H = Math.max(165, Math.min(220, Math.floor(availH / s)))
    const cv = this.o.canvas
    cv.width = this.W
    cv.height = this.H
    cv.style.width = this.W * s + 'px'
    cv.style.height = this.H * s + 'px'
    this.ctx = cv.getContext('2d')!
    this.ctx.imageSmoothingEnabled = false
    this.bg = this.makeBg()
    if (this.phase === 'ready') this.ky = this.laneCenterY(1)
  }

  snapshot() {
    return {
      phase: this.phase,
      W: this.W,
      H: this.H,
      lane: this.lane,
      target: this.target,
      score: this.score,
      lives: this.lives,
      level: this.level,
      meters: Math.floor(this.meters),
      mult: this.mult,
      nodes: this.nodesCount,
      links: this.linksCount,
      shield: this.shield,
      overdrive: this.overdriveT > 0,
      entities: this.entities.map(e => ({ kind: e.kind, lane: e.lane, x: Math.round(e.x), label: e.label, gateTarget: e.gateTarget })),
    }
  }

  private roadGeom() {
    const skyH = Math.floor(this.H * 0.44)
    const roadBot = this.H - 10
    const laneH = Math.floor((roadBot - skyH) / 3)
    const roadTop = roadBot - laneH * 3
    return { skyH, roadTop, roadBot, laneH }
  }

  private laneCenterY(lane: number) {
    const { roadTop, laneH } = this.roadGeom()
    return roadTop + lane * laneH + Math.floor(laneH / 2)
  }

  private targetColor() {
    if (this.overdriveT > 0) return C.purpleHi
    return this.target === 'curiosity' ? C.curHi : C.neoHi
  }

  private emit() {
    this.o.on.hud({
      score: this.score,
      lives: this.lives,
      level: this.level,
      meters: Math.floor(this.meters),
      target: this.target,
      mult: this.mult,
      nodes: this.nodesCount,
      links: this.linksCount,
      shield: this.shield,
      inf: Math.round(this.inf),
      overdrive: this.overdriveT > 0,
      trap: isTrapWave(Math.floor(this.meters)),
    })
  }

  // ---------------------------------------------------------------- boucle
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(0.05, Math.max(0, (now - (this.last || now)) / 1000))
    this.last = now
    if (this.phase !== 'paused') this.clock += dt
    if (this.phase === 'playing') this.update(dt)
    else if (this.phase === 'ready') this.updateReady(dt)
    else if (this.phase === 'over') {
      this.flash = Math.max(0, this.flash - dt)
      this.shake = Math.max(0, this.shake - dt)
      this.updateParts(dt)
    }
    this.draw()
  }

  private updateReady(dt: number) {
    if (!this.o.reduced) {
      this.roadScroll += 58 * dt
      this.animT += dt * 1000
    }
    this.ky = this.laneCenterY(1)
    this.kx = Math.max(30, Math.round(this.W * 0.18))
  }

  private updateParts(dt: number) {
    for (const p of this.parts) {
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.life -= dt
    }
    this.parts = this.parts.filter(p => p.life > 0)
    for (const p of this.pops) {
      p.y -= 14 * dt
      p.life -= dt
    }
    this.pops = this.pops.filter(p => p.life > 0)
  }

  private get roadSpeed() {
    const base = Math.min(185, 82 + 12 * (this.level - 1))
    const factor = this.overdriveT > 0 ? 1.45 : this.turbo ? 1.32 : this.brake ? 0.72 : 1
    return base * factor * (this.o.reduced ? 0.65 : 1)
  }

  private update(dt: number) {
    this.updateParts(dt)
    this.invuln = Math.max(0, this.invuln - dt)
    this.shake = Math.max(0, this.shake - dt)
    this.flash = Math.max(0, this.flash - dt)
    this.shiftFlash = Math.max(0, this.shiftFlash - dt)
    this.laneCooldown = Math.max(0, this.laneCooldown - dt)

    if (this.overdriveT > 0) {
      this.overdriveT = Math.max(0, this.overdriveT - dt)
      this.inf = Math.round((this.overdriveT / 4) * 100)
    }

    if (this.laneCooldown <= 0) {
      if (this.keyU && !this.keyD) this.moveLane(-1, 0.18)
      else if (this.keyD && !this.keyU) this.moveLane(1, 0.18)
    }

    this.turbo = this.keyR && !this.keyL
    this.brake = this.keyL && !this.keyR

    const spd = this.roadSpeed
    this.roadScroll += spd * dt
    this.animT += dt * 1000 * (this.turbo || this.overdriveT > 0 ? 1.6 : 1)

    // distance & score continu
    const prevM = Math.floor(this.meters)
    this.meters += (spd * dt) / 6.2
    const curM = Math.floor(this.meters)
    if (curM > prevM) {
      this.score += (curM - prevM) * (this.turbo || this.overdriveT > 0 ? 2 : 1)
      const lv = levelForDistance(curM)
      if (lv > this.level) {
        this.level = lv
        this.o.sfx.play('level')
        this.pop(this.W / 2, 42, norm(this.o.labels.level) + ' ' + lv, C.neoHi)
        this.o.on.say('drift.say.level', { level: lv })
      }
      const trapNow = isTrapWave(curM)
      if (trapNow && !this.prevTrap) {
        this.pop(this.W / 2, 54, this.o.labels.trap, C.red)
        this.o.on.say('drift.say.trap')
      }
      this.prevTrap = trapNow
      this.emit()
    }

    // glissement fluide du bolide vers la voie cible
    const ty = this.laneCenterY(this.lane)
    this.ky += (ty - this.ky) * Math.min(1, dt * 18)
    const tx = Math.max(30, Math.round(this.W * (this.turbo || this.overdriveT > 0 ? 0.24 : this.brake ? 0.11 : 0.16)))
    this.kx += (tx - this.kx) * Math.min(1, dt * 10)

    // traînée d'échappement en turbo / overdrive
    if (!this.o.reduced && (this.turbo || this.overdriveT > 0) && Math.random() < 0.7) {
      this.parts.push({
        x: this.kx - 15,
        y: this.ky + rnd(6, 11),
        vx: -rnd(35, 70),
        vy: rnd(-8, 8),
        life: 0.25,
        max: 0.25,
        c: this.overdriveT > 0 ? pick([C.purpleHi, C.curHi, C.white]) : pick([C.yellow, C.orange, C.red]),
        s: Math.random() < 0.4 ? 2 : 1,
      })
    }

    // vagues d'entités
    this.waveT -= dt
    if (this.waveT <= 0) {
      this.spawnWave()
      const trap = isTrapWave(curM)
      this.waveT = Math.max(0.68, (trap ? 0.92 : 1.18) - 0.055 * (this.level - 1)) * (this.o.reduced ? 1.28 : 1) * rnd(0.88, 1.12)
    }

    // déplacement & collisions
    const bx0 = this.kx - 11, bx1 = this.kx + 12
    const by0 = this.ky - 8, by1 = this.ky + 11
    for (const e of this.entities) {
      e.x -= spd * dt
      if (e.weave && !this.o.reduced) {
        e.y = this.laneCenterY(e.lane) + Math.sin(this.clock * 4 + e.ph) * e.weave
      }
      // attraction magnétique légère des nœuds/arêtes pendant Overdrive
      if (this.overdriveT > 0 && (e.kind === 'node' || e.kind === 'edge') && Math.abs(e.x - this.kx) < 42) {
        e.y += (this.ky - e.y) * Math.min(1, dt * 6)
      }
      const ex0 = e.x - e.w / 2, ex1 = e.x + e.w / 2
      const ey0 = e.y - e.h / 2, ey1 = e.y + e.h / 2
      if (ex1 > bx0 && ex0 < bx1 && ey1 > by0 && ey0 < by1) {
        e.x = -999
        this.collide(e)
      }
    }
    this.entities = this.entities.filter(e => e.x > -40)

    if (this.lives <= 0 && this.phase === 'playing') {
      this.setPhase('over')
      this.o.sfx.play('over')
      this.o.on.say('drift.say.over', { score: this.score })
      this.o.on.over({
        score: this.score,
        meters: Math.floor(this.meters),
        nodes: this.nodesCount,
        links: this.linksCount,
        level: this.level,
      })
    }
  }

  private spawnWave() {
    const trap = isTrapWave(Math.floor(this.meters))
    const x0 = this.W + 24
    const lanes = [0, 1, 2].sort(() => Math.random() - 0.5)
    const r = Math.random()

    if (r < 0.38) {
      // Vague de portes de transposition (toujours au moins 1 voie sûre ou cible compatible)
      const g1 = pick(CURIOSITY_GATES)
      const g2 = pick(NEO4J_GATES)
      const gAny = pick(ANY_GATES)
      this.addGate(lanes[0], x0, g1.target, g1.label)
      this.addGate(lanes[1], x0, g2.target, g2.label)
      if (Math.random() < 0.65) {
        this.addPickup(lanes[2], x0 + 6, Math.random() < 0.5 ? 'node' : 'edge')
      } else {
        this.addGate(lanes[2], x0, gAny.target, gAny.label)
      }
    } else if (r < 0.72) {
      // Ruban sémantique + obstacle
      const hazKind: EntityKind = trap ? pick(['cycle', 'shacl_bad', 'blank']) : pick(['blank', 'shacl_bad'])
      this.addHazard(lanes[0], x0 + rnd(0, 12), hazKind)
      this.addPickup(lanes[1], x0, this.pendingNode ? 'edge' : 'node')
      if (Math.random() < 0.6) {
        this.addPickup(lanes[2], x0 + 26, 'node')
      }
    } else {
      // Vague mixte avec porte + danger + bonus éventuel
      const spec = pick([...CURIOSITY_GATES, ...NEO4J_GATES, ...ANY_GATES])
      this.addGate(lanes[0], x0, spec.target, spec.label)
      this.addHazard(lanes[1], x0 + 4, trap ? 'cycle' : 'blank')
      const bRoll = Math.random()
      if (bRoll < 0.24 && !this.shield) this.addBonus(lanes[2], x0 + 8, 'shacl', 'SHACL')
      else if (bRoll < 0.44 && this.overdriveT <= 0) this.addBonus(lanes[2], x0 + 8, 'inf', 'INF')
      else if (bRoll < 0.56 && this.lives < 3) this.addBonus(lanes[2], x0 + 8, 'forge', 'FORGE')
      else this.addPickup(lanes[2], x0 + 8, this.pendingNode ? 'edge' : 'node')
    }
  }

  private addGate(lane: number, x: number, gateTarget: GateTarget, label: string) {
    const { laneH } = this.roadGeom()
    this.entities.push({
      id: this.nextId++,
      kind: 'gate',
      lane,
      x,
      y: this.laneCenterY(lane),
      w: 16,
      h: Math.max(22, laneH - 4),
      label,
      gateTarget,
      ph: Math.random() * 6,
    })
  }

  private addPickup(lane: number, x: number, kind: 'node' | 'edge') {
    const label = kind === 'node'
      ? (isTrapWave(Math.floor(this.meters)) && Math.random() < 0.4 ? pick(TRAP_NODES) : pick(GRAPH_NODES))
      : pick(GRAPH_EDGES)
    const spr = pillSprite(kind, label, this.target)
    this.entities.push({
      id: this.nextId++,
      kind,
      lane,
      x,
      y: this.laneCenterY(lane),
      w: spr.width,
      h: spr.height,
      label,
      ph: Math.random() * 6,
    })
  }

  private addBonus(lane: number, x: number, kind: 'shacl' | 'inf' | 'forge', label: string) {
    const spr = pillSprite(kind, label)
    this.entities.push({
      id: this.nextId++,
      kind,
      lane,
      x,
      y: this.laneCenterY(lane),
      w: spr.width,
      h: spr.height,
      label,
      ph: Math.random() * 6,
    })
  }

  private addHazard(lane: number, x: number, kind: 'blank' | 'cycle' | 'shacl_bad') {
    const label = kind === 'blank' ? '_:b0' : kind === 'cycle' ? 'CYCLE' : '!'
    this.entities.push({
      id: this.nextId++,
      kind,
      lane,
      x,
      y: this.laneCenterY(lane),
      w: kind === 'shacl_bad' ? 14 : 16,
      h: kind === 'shacl_bad' ? 20 : 14,
      label,
      ph: Math.random() * 6,
      weave: kind === 'cycle' ? 3.5 : 0,
    })
  }

  private collide(e: Entity) {
    const overdrive = this.overdriveT > 0
    if (e.kind === 'gate') {
      const ok = gateMatches(e.gateTarget ?? 'any', this.target, overdrive)
      if (ok) {
        const pts = computeScore(e.gateTarget === 'any' ? 25 : 40, this.mult, this.turbo || overdrive)
        this.score += pts
        this.addInf(16)
        const col = e.gateTarget === 'neo4j' ? C.neoHi : e.gateTarget === 'curiosity' ? C.curHi : C.any
        this.o.sfx.play('gate')
        this.burst(this.kx + 8, this.ky, col, 10)
        this.pop(this.kx + 8, this.ky - 14, '+' + pts, col)
        this.emit()
      } else {
        this.takeHit('LOST!')
      }
      return
    }

    if (e.kind === 'node') {
      this.nodesCount++
      this.pendingNode = true
      const pts = computeScore(20, this.mult, this.turbo || overdrive)
      this.score += pts
      this.addInf(8)
      this.pushSkyNode(e.label)
      const col = this.target === 'neo4j' ? C.neoHi : C.curHi
      this.o.sfx.play('link')
      this.burst(this.kx + 8, this.ky, col, 7)
      this.pop(this.kx + 6, this.ky - 14, '+' + pts, col)
      this.emit()
      return
    }

    if (e.kind === 'edge') {
      this.linksCount++
      this.streak++
      this.pendingNode = false
      if (this.streak % 2 === 0 && this.mult < 4) this.mult++
      const pts = computeScore(50, this.mult, this.turbo || overdrive)
      this.score += pts
      this.addInf(14)
      this.pushSkyEdge(e.label)
      this.o.sfx.play('link')
      this.burst(this.kx + 8, this.ky, C.curHi, 11)
      this.pop(this.kx + 6, this.ky - 16, `LINK +${pts}`, C.white)
      this.o.on.say('drift.say.link', { edge: e.label, score: this.score })
      this.emit()
      return
    }

    if (e.kind === 'shacl') {
      this.shield = true
      this.o.sfx.play('shield')
      this.burst(this.kx, this.ky, C.glass, 12)
      this.pop(this.kx, this.ky - 16, 'SHACL ON', C.glass)
      this.o.on.say('drift.say.shacl')
      this.emit()
      return
    }

    if (e.kind === 'inf') {
      this.addInf(60)
      this.o.sfx.play('turbo')
      this.burst(this.kx, this.ky, C.purpleHi, 12)
      this.pop(this.kx, this.ky - 16, 'INF+', C.purpleHi)
      this.emit()
      return
    }

    if (e.kind === 'forge') {
      if (this.lives < 3) {
        this.lives++
        this.pop(this.kx, this.ky - 16, '+1 FORGE', C.yellow)
      } else {
        this.score += 120
        this.pop(this.kx, this.ky - 16, '+120 FORGE', C.yellow)
      }
      this.o.sfx.play('heal')
      this.burst(this.kx, this.ky, C.yellow, 12)
      this.emit()
      return
    }

    // Dangers : SHACL shield fracasse les barrières '!' sans perdre le bouclier !
    if (e.kind === 'shacl_bad' && (this.shield || overdrive)) {
      const pts = computeScore(150, this.mult, this.turbo || overdrive)
      this.score += pts
      this.o.sfx.play('smash')
      this.burst(e.x, e.y, C.glass, 14)
      this.pop(this.kx + 10, this.ky - 16, `VALID! +${pts}`, C.glass)
      this.o.on.say('drift.say.smash', { score: this.score })
      this.emit()
      return
    }

    if (overdrive) {
      this.score += 40
      this.burst(e.x, e.y, C.purpleHi, 10)
      this.pop(this.kx + 8, this.ky - 14, '+40', C.purpleHi)
      this.emit()
      return
    }

    this.takeHit(e.kind === 'blank' ? '_:B0!' : e.kind === 'cycle' ? 'CYCLE!' : 'VIOLATION!')
  }

  private addInf(amount: number) {
    if (this.overdriveT > 0) return
    this.inf = Math.min(100, this.inf + amount)
    if (this.inf >= 100) {
      this.overdriveT = 4.0
      this.o.sfx.play('turbo')
      this.flashColor = C.purple
      this.flash = this.o.reduced ? 0 : 0.2
      this.pop(this.kx + 12, this.ky - 18, this.o.labels.overdrive, C.purpleHi)
      this.o.on.say('drift.say.overdrive')
    }
  }

  private takeHit(msg: string) {
    if (this.shield) {
      this.shield = false
      this.invuln = 0.8
      this.o.sfx.play('shield')
      this.burst(this.kx, this.ky, C.glass, 14)
      this.pop(this.kx, this.ky - 16, 'SHIELD!', C.glass)
      this.o.on.say('drift.say.shield')
      this.emit()
      return
    }
    if (this.invuln > 0) return
    this.lives--
    this.mult = 1
    this.streak = 0
    this.invuln = 1.4
    this.shake = this.o.reduced ? 0 : 0.28
    this.flashColor = C.red
    this.flash = this.o.reduced ? 0 : 0.2
    this.o.sfx.play('hit')
    this.burst(this.kx, this.ky, C.red, 14)
    this.pop(this.kx, this.ky - 16, msg, C.red)
    this.o.on.say('drift.say.life', { lives: this.lives })
    this.emit()
  }

  private pushSkyNode(label: string) {
    const slot = this.skyNodes.length
    const cols = [0.12, 0.29, 0.46, 0.63, 0.80, 0.20, 0.38, 0.55, 0.72]
    const rows = [0.22, 0.68, 0.22, 0.68, 0.22, 0.68, 0.22, 0.68, 0.22]
    const idx = slot % cols.length
    this.skyNodes.push({ label, x: cols[idx], y: rows[idx], target: this.target, t: this.clock })
    if (this.skyNodes.length > 9) {
      this.skyNodes.shift()
      this.skyEdges = this.skyEdges
        .map(ed => ({ ...ed, from: ed.from - 1, to: ed.to - 1 }))
        .filter(ed => ed.from >= 0 && ed.to >= 0)
    }
  }

  private pushSkyEdge(label: string) {
    if (this.skyNodes.length < 2) {
      this.pushSkyNode(pick(GRAPH_NODES))
      if (this.skyNodes.length < 2) this.pushSkyNode(pick(GRAPH_NODES))
    }
    const n = this.skyNodes.length
    this.skyEdges.push({ from: n - 2, to: n - 1, label, target: this.target, t: this.clock })
    if (this.skyEdges.length > 8) this.skyEdges.shift()
  }

  private pop(x: number, y: number, text: string, color: string) {
    this.pops.push({ x, y, text, color, life: 0.9 })
  }

  private burst(x: number, y: number, color: string, n: number) {
    const k = this.o.reduced ? Math.ceil(n / 3) : n
    for (let i = 0; i < k; i++) {
      const a = Math.random() * Math.PI * 2
      const s = rnd(16, 52)
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.25, 0.55), max: 0.55, c: color, s: Math.random() < 0.35 ? 2 : 1 })
    }
  }

  // ---------------------------------------------------------------- rendu
  private makeBg(): HTMLCanvasElement {
    const { W, H } = this
    const c = mk(W, H), x = c.getContext('2d')!
    const { roadTop, roadBot } = this.roadGeom()
    const bands = [C.abyss, C.sky1, C.sky2, C.sky3]
    const bh = roadTop / bands.length
    const ys = bands.map((_, i) => Math.floor(i * bh)); ys.push(roadTop)
    bands.forEach((col, i) => { x.fillStyle = col; x.fillRect(0, ys[i], W, ys[i + 1] - ys[i]) })
    // tramage pixel entre bandes du ciel
    for (let i = 1; i < bands.length; i++) {
      const y = ys[i]
      for (let px = 0; px < W; px++) {
        if (px % 2 === 0) { x.fillStyle = bands[i]; x.fillRect(px, y - 1, 1, 1) }
        if (px % 2 === 1) { x.fillStyle = bands[i - 1]; x.fillRect(px, y, 1, 1) }
      }
    }
    // asphalte de la route
    x.fillStyle = C.road
    x.fillRect(0, roadTop, W, roadBot - roadTop)
    // accotement bas
    x.fillStyle = '#091A20'
    x.fillRect(0, roadBot, W, H - roadBot)
    return c
  }

  private drawParallaxHorizon(roadTop: number) {
    const x = this.ctx, W = this.W
    const scroll = this.o.reduced ? 0 : this.roadScroll * 0.18
    // silhouettes de tours et forges OntoForge à l'horizon
    x.fillStyle = '#08232A'
    for (let i = 0; i < Math.ceil(W / 28) + 2; i++) {
      const bx = Math.floor(i * 28 - (scroll % 28))
      const bh = 8 + ((i * 7) % 14)
      x.fillRect(bx, roadTop - bh, 18, bh)
      x.fillRect(bx + 6, roadTop - bh - 4, 5, 4)
      // petite lumière sur les sommets
      x.fillStyle = i % 3 === 0 ? C.neo : C.cur
      x.fillRect(bx + 8, roadTop - bh - 5, 1, 1)
      x.fillStyle = '#08232A'
    }
  }

  private drawSkyGraph(skyTop: number, roadTop: number) {
    const x = this.ctx, W = this.W
    const h = Math.max(24, roadTop - skyTop - 10)
    const pos = (n: SkyNode) => ({
      x: Math.round(14 + n.x * (W - 28)),
      y: Math.round(skyTop + 6 + n.y * h),
    })

    for (const ed of this.skyEdges) {
      const aNode = this.skyNodes[ed.from], bNode = this.skyNodes[ed.to]
      if (!aNode || !bNode) continue
      const a = pos(aNode), b = pos(bNode)
      const age = this.clock - ed.t
      const fresh = Math.max(0, 1 - age / 2.2)
      x.globalAlpha = 0.45 + 0.55 * fresh
      x.fillStyle = ed.target === 'neo4j' ? C.neoHi : C.curHi
      line(x, a.x, a.y, b.x, b.y)
      // impulsion lumineuse qui parcourt l'arête
      if (!this.o.reduced) {
        const p = (this.clock * 0.9 + ed.from * 0.2) % 1
        x.fillStyle = C.white
        x.fillRect(Math.round(a.x + (b.x - a.x) * p), Math.round(a.y + (b.y - a.y) * p), 2, 2)
      }
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
      drawText(x, ed.label, mx - textWidth(norm(ed.label)) / 2, my - 6, C.paper)
    }

    for (const nd of this.skyNodes) {
      const p = pos(nd)
      const col = nd.target === 'neo4j' ? C.neo : C.cur
      const hi = nd.target === 'neo4j' ? C.neoHi : C.curHi
      x.globalAlpha = 0.92
      x.fillStyle = C.ink; x.fillRect(p.x - 3, p.y - 3, 7, 7)
      x.fillStyle = col; x.fillRect(p.x - 2, p.y - 2, 5, 5)
      x.fillStyle = hi; x.fillRect(p.x - 2, p.y - 2, 2, 2)
      const labelY = nd.y < 0.45 ? p.y - 9 : p.y + 5
      drawText(x, nd.label, p.x - textWidth(norm(nd.label)) / 2, labelY, hi)
    }
    x.globalAlpha = 1
  }

  private drawRoad() {
    const x = this.ctx, W = this.W
    const { roadTop, roadBot, laneH } = this.roadGeom()
    const scroll = Math.floor(this.roadScroll)
    const trap = this.phase === 'playing' && isTrapWave(Math.floor(this.meters))
    const col = trap && Math.floor(this.clock * 6) % 2 === 0 ? C.red : this.overdriveT > 0 ? C.purpleHi : this.target === 'curiosity' ? C.curHi : C.neoHi
    const colD = trap ? C.redD : this.target === 'curiosity' ? C.cur : C.neo

    // bordures néon synchronisées à la cible active
    x.fillStyle = colD; x.fillRect(0, roadTop - 2, W, 2); x.fillRect(0, roadBot, W, 2)
    x.fillStyle = col
    for (let px = -(scroll % 12); px < W; px += 12) {
      x.fillRect(px, roadTop - 2, 7, 1)
      x.fillRect(px, roadBot + 1, 7, 1)
    }

    // lignes pointillées entre les 3 voies
    x.fillStyle = '#244A54'
    for (const l of [1, 2]) {
      const ly = roadTop + l * laneH
      for (let px = -(scroll % 16); px < W; px += 16) {
        x.fillRect(px, ly, 9, 1)
      }
    }

    // grain d'asphalte qui défile
    x.fillStyle = C.roadAlt
    for (let i = 0; i < 18; i++) {
      const gx = ((i * 37 - scroll * (1 + (i % 2) * 0.1)) % W + W) % W
      const gy = roadTop + 4 + ((i * 19) % Math.max(8, roadBot - roadTop - 8))
      x.fillRect(Math.floor(gx), gy, 3, 1)
    }

    // bornes kilométriques sur l'accotement bas
    for (let px = -(Math.floor(this.roadScroll * 1.1) % 64); px < W; px += 64) {
      x.fillStyle = '#1E3C46'; x.fillRect(px, roadBot + 3, 2, 5)
      x.fillStyle = col; x.fillRect(px, roadBot + 3, 2, 2)
    }
  }

  private drawEntity(e: Entity) {
    const x = this.ctx
    const ix = Math.round(e.x), iy = Math.round(e.y)

    if (e.kind === 'gate') {
      const gt = e.gateTarget ?? 'any'
      const beam = gt === 'curiosity' ? C.cur : gt === 'neo4j' ? C.neo : C.any
      const hi = gt === 'curiosity' ? C.curHi : gt === 'neo4j' ? C.neoHi : C.white
      const top = iy - Math.floor(e.h / 2), bot = iy + Math.floor(e.h / 2)
      // faisceau du portail
      x.fillStyle = beam
      x.globalAlpha = 0.28 + (this.o.reduced ? 0 : Math.sin(this.clock * 8 + e.ph) * 0.08)
      x.fillRect(ix - 5, top + 2, 10, bot - top - 4)
      x.globalAlpha = 1
      x.fillStyle = hi
      x.fillRect(ix - 1, top + 2, 2, bot - top - 4)
      // pylônes haut/bas
      x.fillStyle = C.ink; x.fillRect(ix - 4, top, 8, 4); x.fillRect(ix - 4, bot - 4, 8, 4)
      x.fillStyle = hi; x.fillRect(ix - 3, top + 1, 6, 2); x.fillRect(ix - 3, bot - 3, 6, 2)
      // symbole distinctif (losange Curiosity, carré Neo4j, croix OWL)
      x.fillStyle = C.ink; x.fillRect(ix - 5, iy - 5, 10, 10)
      x.fillStyle = beam; x.fillRect(ix - 4, iy - 4, 8, 8)
      x.fillStyle = C.ink
      if (gt === 'curiosity') {
        // losange distinctif Curiosity
        x.fillRect(ix, iy - 3, 1, 7)
        x.fillRect(ix - 1, iy - 2, 3, 5)
        x.fillRect(ix - 2, iy - 1, 5, 3)
        x.fillRect(ix - 3, iy, 7, 1)
      } else if (gt === 'neo4j') {
        x.fillRect(ix - 2, iy - 2, 5, 5)
      } else {
        x.fillRect(ix - 2, iy, 5, 1); x.fillRect(ix, iy - 2, 1, 5)
      }
      // étiquette au-dessus du portail
      const tw = textWidth(norm(e.label))
      x.fillStyle = C.ink; x.fillRect(ix - Math.floor(tw / 2) - 2, top - 7, tw + 4, 7)
      drawText(x, e.label, ix - Math.floor(tw / 2), top - 6, hi)
      return
    }

    if (e.kind === 'node' || e.kind === 'edge' || e.kind === 'shacl' || e.kind === 'inf' || e.kind === 'forge') {
      const bob = this.o.reduced ? 0 : Math.round(Math.sin(this.clock * 5 + e.ph) * 1.5)
      const spr = pillSprite(e.kind, e.label, e.kind === 'node' ? this.target : undefined)
      // ombre portée sur la route
      x.fillStyle = 'rgba(0,0,0,0.35)'
      x.fillRect(ix - Math.floor(spr.width / 2) + 2, iy + 6, spr.width - 4, 2)
      x.drawImage(spr, Math.round(ix - spr.width / 2), Math.round(iy - spr.height / 2 + bob))
      if ((e.kind === 'shacl' || e.kind === 'inf' || e.kind === 'forge') && Math.floor(this.clock * 7) % 2 === 0) {
        x.fillStyle = C.white
        x.fillRect(ix - Math.floor(spr.width / 2) - 2, iy - 4 + bob, 1, 3)
        x.fillRect(ix + Math.floor(spr.width / 2) + 1, iy + 1 + bob, 1, 3)
      }
      return
    }

    if (e.kind === 'blank') {
      // nid-de-poule glitché _:b0
      x.fillStyle = C.ink; x.fillRect(ix - 8, iy - 6, 16, 12)
      x.fillStyle = '#334650'; x.fillRect(ix - 7, iy - 5, 14, 10)
      if (Math.floor(this.clock * 12) % 2 === 0) {
        x.fillStyle = C.greyHi; x.fillRect(ix - 6, iy - 3, 12, 1)
        x.fillStyle = C.red; x.fillRect(ix - 5, iy + 2, 10, 1)
      }
      drawText(x, '_:B0', ix - 7, iy - 2, C.white)
      return
    }

    if (e.kind === 'cycle') {
      // vortex cyclique rouge/violet
      const r = 7
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          const d = Math.hypot(i, j)
          if (d <= r) {
            x.fillStyle = d > r - 1.5 ? C.ink : d > r - 3.5 ? C.red : C.purple
            x.fillRect(ix + i, iy + j, 1, 1)
          }
        }
      }
      const a = this.o.reduced ? 0 : this.clock * 7
      x.fillStyle = C.white
      for (let k = 0; k < 3; k++) {
        const ang = a + (k * Math.PI * 2) / 3
        x.fillRect(Math.round(ix + Math.cos(ang) * 4), Math.round(iy + Math.sin(ang) * 4), 2, 2)
      }
      return
    }

    if (e.kind === 'shacl_bad') {
      // barrière rouge/blanche de violation SHACL
      x.fillStyle = C.ink; x.fillRect(ix - 7, iy - 10, 14, 20)
      for (let y = -9; y <= 8; y++) {
        x.fillStyle = ((y + 12) >> 2) % 2 === 0 ? C.red : C.white
        x.fillRect(ix - 6, iy + y, 12, 1)
      }
      x.fillStyle = C.ink; x.fillRect(ix - 3, iy - 4, 6, 8)
      drawText(x, '!', ix - 1, iy - 2, C.yellow)
    }
  }

  private drawBolide() {
    const x = this.ctx
    const sp = this.o.sprites()
    const kx = Math.round(this.kx), ky = Math.round(this.ky)
    const col = this.targetColor()

    // ombre sous le bolide
    x.fillStyle = 'rgba(0,0,0,0.45)'
    x.fillRect(kx - 13, ky + 11, 26, 3)

    // néon sous le châssis selon la cible active
    x.fillStyle = col
    x.globalAlpha = this.shiftFlash > 0 ? 0.9 : 0.45
    x.fillRect(kx - 12, ky + 10, 24, 2)
    x.globalAlpha = 1

    // aura Overdrive
    if (this.overdriveT > 0) {
      x.fillStyle = 'rgba(199,155,242,0.22)'
      const R = 19
      for (let j = -R; j <= R; j++) {
        const w = Math.floor(Math.sqrt(R * R - j * j))
        x.fillRect(kx - w, ky + j, w * 2 + 1, 1)
      }
    }

    if (this.invuln > 0 && Math.floor(this.clock * 14) % 2 === 0 && this.phase === 'playing') return

    if (sp && sp.frames.length > 0) {
      let f = 0
      if (!this.o.reduced && sp.frames.length > 1) {
        const tot = sp.durations.reduce((a, b) => a + b, 0) || 400
        let t = this.animT % tot
        while (f < sp.frames.length - 1 && t >= sp.durations[f]) { t -= sp.durations[f]; f++ }
      }
      // décalage discret 1 px lors d'un changement de voie (sans rotation)
      const dy = this.laneCenterY(this.lane) - this.ky
      const tilt = Math.abs(dy) > 3 ? (dy < 0 ? -1 : 1) : 0
      x.drawImage(sp.frames[f], kx - 16, ky - 18 + tilt)
    }

    // bouclier SHACL hexagonal autour du bolide
    if (this.shield) {
      const R = 19 + (this.o.reduced ? 0 : Math.round(Math.sin(this.clock * 5)))
      for (let a = 0; a < 360; a += 5) {
        const rad = (a * Math.PI) / 180
        x.fillStyle = (a / 5) % 3 === 0 ? C.white : C.glass
        x.fillRect(Math.round(kx + Math.cos(rad) * R), Math.round(ky - 2 + Math.sin(rad) * (R - 2)), 1, 1)
      }
    }
  }

  private drawHud() {
    const x = this.ctx, W = this.W
    const targetCol = this.overdriveT > 0 ? C.purpleHi : this.target === 'curiosity' ? C.curHi : C.neoHi

    x.fillStyle = 'rgba(6,24,30,0.9)'
    x.fillRect(0, 0, W, 24)
    x.fillStyle = targetCol
    x.fillRect(0, 24, W, 1)

    // score + multiplicateur + distance
    const compact = W < 220
    drawText(x, `${this.o.labels.score} ${this.score}`, 4, 3, C.paper)
    if (this.mult > 1) {
      drawText(x, `X${this.mult}`, 4 + textWidth(`${this.o.labels.score} ${this.score}`) + 4, 3, C.yellow)
    }
    const subLeft = compact ? `L${this.level} ${Math.floor(this.meters)}M` : `${this.o.labels.level} ${this.level}  ${Math.floor(this.meters)}M`
    drawText(x, subLeft, 4, 13, C.curHi)

    // pilule cible au centre
    const modeLabel = this.overdriveT > 0 ? this.o.labels.overdrive : this.target === 'curiosity' ? this.o.labels.curiosity : this.o.labels.neo4j
    const mw = Math.max(compact ? 42 : 48, textWidth(norm(modeLabel)) + 8)
    const mx = compact ? Math.max(54, Math.floor((W - mw) / 2) + 8) : Math.floor((W - mw) / 2)
    x.fillStyle = C.ink; x.fillRect(mx, 2, mw, 10)
    x.fillStyle = targetCol; x.fillRect(mx + 1, 3, mw - 2, 8)
    drawText(x, modeLabel, mx + Math.floor((mw - textWidth(norm(modeLabel))) / 2), 5, C.ink)

    // barre de charge INF sous la pilule cible
    const bw = mw, bx = mx, by = 14
    x.fillStyle = C.ink; x.fillRect(bx, by, bw, 6)
    x.fillStyle = '#153942'; x.fillRect(bx + 1, by + 1, bw - 2, 4)
    const fillW = Math.round(((bw - 2) * (this.overdriveT > 0 ? (this.overdriveT / 4) * 100 : this.inf)) / 100)
    if (fillW > 0) {
      x.fillStyle = this.overdriveT > 0 ? C.purpleHi : C.purple
      x.fillRect(bx + 1, by + 1, fillW, 4)
    }
    if (!compact) drawText(x, 'INF', bx - 14, by, C.purpleHi)

    // cœurs + bouclier à droite
    for (let i = 0; i < 3; i++) {
      x.drawImage(heartSprite(i < this.lives), W - 4 - (3 - i) * 9 + 2, 4)
    }
    if (this.shield) {
      x.fillStyle = C.glass
      x.fillRect(W - 35, 5, 4, 5)
      x.fillStyle = C.white
      x.fillRect(W - 34, 6, 2, 2)
    }
    if (this.phase === 'playing' && isTrapWave(Math.floor(this.meters))) {
      const tw = textWidth(norm(this.o.labels.trap))
      if (Math.floor(this.clock * 4) % 2 === 0) {
        drawText(x, this.o.labels.trap, W - tw - 4, 14, C.red)
      }
    }
  }

  private draw() {
    const x = this.ctx, { W, H } = this
    if (!this.bg) return
    const { roadTop } = this.roadGeom()

    x.save()
    if (this.shake > 0) x.translate(Math.round(rnd(-1.5, 1.5)), Math.round(rnd(-1.5, 1.5)))
    x.drawImage(this.bg, 0, 0)

    // étoiles scintillantes dans le ciel
    for (const st of this.stars) {
      if (st.y >= roadTop - 3 || st.x >= W) continue
      const tw = this.o.reduced ? 0.6 : 0.35 + 0.55 * Math.abs(Math.sin(this.clock * 2 + st.ph))
      x.globalAlpha = tw
      x.fillStyle = C.any
      x.fillRect(Math.round(st.x), Math.round(st.y), st.s, st.s)
    }
    x.globalAlpha = 1

    this.drawParallaxHorizon(roadTop)
    this.drawSkyGraph(25, roadTop)
    this.drawRoad()

    // trier les entités par voie pour la profondeur
    const sorted = [...this.entities].sort((a, b) => a.lane - b.lane)
    for (const e of sorted) this.drawEntity(e)

    this.drawBolide()

    for (const p of this.parts) {
      x.globalAlpha = Math.max(0, p.life / p.max)
      x.fillStyle = p.c
      x.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s)
    }
    x.globalAlpha = 1
    for (const p of this.pops) {
      drawText(x, p.text, p.x - textWidth(norm(p.text)) / 2, p.y, p.color)
    }

    this.drawHud()

    if (this.flash > 0) {
      x.fillStyle = this.flashColor === C.purple ? 'rgba(199,155,242,0.22)' : 'rgba(214,69,61,0.28)'
      x.fillRect(0, 0, W, H)
    }
    x.restore()
  }
}
