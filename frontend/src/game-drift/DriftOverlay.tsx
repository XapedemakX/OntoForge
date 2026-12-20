import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './strings'
import './drift.css'
import { useI18n } from '../i18n'
import { Icon } from '../kit'
import { Krakie } from '../krakie/Krakie'
import { DriftSfx } from './audio'
import { DriftEngine, type DriftEngineOpts, type DriftHud, type DriftResult, type Phase } from './engine'
import { loadBolideSprites, type BolideSprites } from './sprites'

const BEST_KEY = 'ontoforge.drift.best'
const SND_KEY = 'ontoforge.drift.sound'

const store = {
  get(k: string) { try { return localStorage.getItem(k) } catch { return null } },
  set(k: string, v: string) { try { localStorage.setItem(k, v) } catch { /* stockage indisponible */ } },
}
const readBest = () => { const n = Number(store.get(BEST_KEY)); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0 }
const HAPPY = 800

interface End extends DriftResult {
  best: number
  record: boolean
  same: boolean
  phrase: string
}

export default function DriftOverlay({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const tRef = useRef(t); tRef.current = t
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const engine = useRef<DriftEngine | null>(null)
  const sprites = useRef<BolideSprites | null>(null)
  const sfx = useRef<DriftSfx>(new DriftSfx())
  const keys = useRef({ u: false, d: false, l: false, r: false })
  const best = useRef(readBest())

  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef<Phase>('ready'); phaseRef.current = phase
  const [hud, setHud] = useState<DriftHud>({
    score: 0, lives: 3, level: 1, meters: 0, target: 'curiosity', mult: 1,
    nodes: 0, links: 0, shield: false, inf: 0, overdrive: false, trap: false,
  })
  const [end, setEnd] = useState<End | null>(null)
  const [sound, setSound] = useState(() => store.get(SND_KEY) === '1')
  const [say, setSay] = useState('')
  const [loaded, setLoaded] = useState(false)
  const loadedRef = useRef(false); loadedRef.current = loaded

  const syncKeys = useCallback(() => { engine.current?.setKeys(keys.current) }, [])
  const start = useCallback(() => { if (!loadedRef.current) return; setEnd(null); engine.current?.newGame() }, [])
  const togglePause = useCallback(() => {
    const e = engine.current; if (!e) return
    if (e.phase === 'playing') e.pause(); else if (e.phase === 'paused') e.resume()
  }, [])
  const toggleSound = useCallback(() => {
    setSound(s => { const n = !s; sfx.current.setEnabled(n); store.set(SND_KEY, n ? '1' : '0'); return n })
  }, [])

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const root = document.getElementById('root') as (HTMLElement & { inert?: boolean }) | null
    if (root) root.inert = true
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const s = sfx.current
    s.setEnabled(store.get(SND_KEY) === '1')

    const opts: DriftEngineOpts = {
      canvas: canvasRef.current!,
      reduced: !!mq?.matches,
      sfx: s,
      sprites: () => sprites.current,
      labels: {
        score: tRef.current('drift.hud.score'),
        level: tRef.current('drift.hud.level'),
        curiosity: tRef.current('drift.hud.curiosity'),
        neo4j: tRef.current('drift.hud.neo4j'),
        overdrive: tRef.current('drift.hud.overdrive'),
        trap: tRef.current('drift.hud.trap'),
      },
      on: {
        phase: setPhase,
        hud: setHud,
        say: (k, p) => setSay(prevS => tRef.current(k, p) + (prevS.endsWith('\u200b') ? '' : '\u200b')),
        over: r => {
          const prevBest = best.current
          const record = r.score > prevBest
          const same = r.score > 0 && r.score === prevBest
          if (record) { best.current = r.score; store.set(BEST_KEY, String(r.score)) }
          const key = record && prevBest > 0 ? 'drift.end.record' : same ? 'drift.end.same' : `drift.end.${r.score >= HAPPY ? 'hi' : 'low'}.${1 + Math.floor(Math.random() * 4)}`
          setEnd({ ...r, best: best.current, record, same, phrase: tRef.current(key) })
        },
      },
    }

    const eng = new DriftEngine(opts)
    engine.current = eng
    const onMq = () => { opts.reduced = !!mq?.matches }
    mq?.addEventListener?.('change', onMq)

    let alive = true
    void loadBolideSprites().then(sp => { if (alive) { sprites.current = sp; setLoaded(true) } })

    const fit = () => { const st = stageRef.current; if (st) eng.resize(st.clientWidth - 12, st.clientHeight - 12) }
    fit()
    const ro = new ResizeObserver(fit)
    if (stageRef.current) ro.observe(stageRef.current)
    addEventListener('resize', fit)
    eng.start()

    if (store.get('ontoforge.game.debug') === '1') {
      const w = window as unknown as { __ontoforgeDrift?: unknown }
      w.__ontoforgeDrift = eng
    }

    const onVis = () => { if (document.hidden) eng.pause() }
    document.addEventListener('visibilitychange', onVis)
    dialogRef.current?.focus()

    return () => {
      alive = false
      eng.destroy()
      ro.disconnect()
      removeEventListener('resize', fit)
      mq?.removeEventListener?.('change', onMq)
      document.removeEventListener('visibilitychange', onVis)
      s.close()
      engine.current = null
      delete (window as unknown as { __ontoforgeDrift?: unknown }).__ontoforgeDrift
      if (root) root.inert = false
      prev?.focus?.()
    }
  }, [])

  useEffect(() => {
    const isBtn = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('button, a')
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (/^Arrow/.test(e.key) || e.key === 'Tab' || (e.key === ' ' && !isBtn(e.target))) e.preventDefault()

      const k = e.key
      if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'z' || k === 'Z') {
        if (!e.repeat && phaseRef.current === 'playing') engine.current?.moveLane(-1)
        keys.current.u = true; syncKeys(); return
      }
      if (k === 'ArrowDown' || k === 's' || k === 'S') {
        if (!e.repeat && phaseRef.current === 'playing') engine.current?.moveLane(1)
        keys.current.d = true; syncKeys(); return
      }
      if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'q' || k === 'Q') { keys.current.l = true; syncKeys(); return }
      if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.current.r = true; syncKeys(); return }

      if (e.repeat) return
      if (k === 'p' || k === 'P') togglePause()
      else if (k === 'm' || k === 'M') toggleSound()
      else if ((k === ' ' || k === 'Tab' || k === 'e' || k === 'E') && phaseRef.current === 'playing' && !isBtn(e.target)) {
        engine.current?.shiftTarget()
      } else if ((k === 'Enter' || k === ' ') && !isBtn(e.target)) {
        if (phaseRef.current === 'ready' || phaseRef.current === 'over') start()
        else if (phaseRef.current === 'paused') togglePause()
      }
    }
    const up = (e: KeyboardEvent) => {
      const k = e.key
      if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'z' || k === 'Z') { keys.current.u = false; syncKeys() }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { keys.current.d = false; syncKeys() }
      else if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'q' || k === 'Q') { keys.current.l = false; syncKeys() }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.current.r = false; syncKeys() }
    }
    const blur = () => { keys.current = { u: false, d: false, l: false, r: false }; syncKeys() }
    addEventListener('keydown', down, true)
    addEventListener('keyup', up, true)
    addEventListener('blur', blur)
    return () => {
      removeEventListener('keydown', down, true)
      removeEventListener('keyup', up, true)
      removeEventListener('blur', blur)
    }
  }, [onClose, syncKeys, start, togglePause, toggleSound])

  useEffect(() => { if (phase === 'playing') dialogRef.current?.focus() }, [phase])

  const pointer = (e: React.PointerEvent) => {
    if (e.buttons || e.pointerType === 'touch') engine.current?.setLaneByClientY(e.clientY)
  }

  const pose = end ? (end.score >= HAPPY || end.record ? 'trophee' : 'inquiete') : 'bolide'
  const pillCls = hud.overdrive ? 'overdrive' : hud.target
  const pillText = hud.overdrive ? t('drift.hud.overdrive') : t(`drift.hud.${hud.target}`)
  const legend = (cls: string, chip: string, text: string) => (
    <li><span className={`gd-chip ${cls}`} aria-hidden="true">{chip}</span><span>{text}</span></li>
  )

  return createPortal(
    <div
      className="drift"
      role="dialog"
      aria-modal="true"
      aria-label={t('drift.dialog')}
      ref={dialogRef}
      tabIndex={-1}
      data-phase={phase}
      data-target={hud.target}
      data-overdrive={hud.overdrive ? '1' : '0'}
      data-score={hud.score}
      data-lives={hud.lives}
      data-level={hud.level}
    >
      <header className="gd-bar">
        <h2 className="gd-title">
          <Krakie pose="bolide" size={28} float={false} animated={false} presence="decor" />
          <span>{t('drift.title')}</span>
        </h2>
        <span className={`gd-pill ${pillCls}`}>{pillText}</span>
        <span className="gd-grow" />
        <button
          type="button"
          className="gd-btn"
          onClick={togglePause}
          disabled={phase !== 'playing' && phase !== 'paused'}
          aria-label={phase === 'paused' ? t('drift.resume') : t('drift.pause')}
          title={t('drift.pause') + ' (P)'}
        >
          <Icon name={phase === 'paused' ? 'play' : 'pause'} />
        </button>
        <button
          type="button"
          className="gd-btn"
          onClick={toggleSound}
          aria-pressed={sound}
          aria-label={sound ? t('drift.sound.off') : t('drift.sound.on')}
          title={(sound ? t('drift.sound.off') : t('drift.sound.on')) + ' (M)'}
        >
          <Icon name={sound ? 'volume-high' : 'volume-xmark'} />
        </button>
        <button type="button" className="gd-btn" onClick={onClose} aria-label={t('drift.close')} title={t('drift.close') + ' (Esc)'}>
          <Icon name="xmark" />
        </button>
      </header>

      <div className="gd-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          className="gd-canvas"
          role="img"
          aria-label={t('drift.canvas')}
          onPointerDown={e => { e.currentTarget.setPointerCapture?.(e.pointerId); pointer(e) }}
          onPointerMove={pointer}
        />

        {phase === 'ready' && (
          <div className="gd-card">
            <Krakie pose="bolide" size={76} float={false} presence="modal" />
            <h3>{t('drift.title')}</h3>
            <p>{t('drift.intro')}</p>
            <ul className="gd-legend">
              {legend('cur', 'C# DEC', t('drift.legend.cur'))}
              {legend('neo', 'CYPHER', t('drift.legend.neo'))}
              {legend('graph', 'N+E', t('drift.legend.graph'))}
              {legend('shacl', 'SHACL', t('drift.legend.shacl'))}
              {legend('inf', 'INF', t('drift.legend.inf'))}
              {legend('bad', '_:B0', t('drift.legend.bad'))}
            </ul>
            <button type="button" className="gd-btn primary" onClick={start} disabled={!loaded} autoFocus>
              {t('drift.play')}
            </button>
          </div>
        )}

        {phase === 'paused' && (
          <div className="gd-card small">
            <h3>{t('drift.paused')}</h3>
            <button type="button" className="gd-btn primary" onClick={togglePause} autoFocus>{t('drift.resume')}</button>
            <button type="button" className="gd-btn" onClick={onClose}>{t('drift.close')}</button>
          </div>
        )}

        {phase === 'over' && end && (
          <div className="gd-card">
            <Krakie pose={pose} size={88} float={false} presence="modal" />
            <h3>{t('drift.over')}</h3>
            <p className="gd-score">
              {t('drift.result', { score: end.score, meters: end.meters, nodes: end.nodes, links: end.links, level: end.level })}
            </p>
            <p className="gd-best">{end.record ? <b>{t('drift.newbest')}</b> : null}{t('drift.best', { best: end.best })}</p>
            <p className="gd-quote">« {end.phrase} »</p>
            <div className="gd-row">
              <button type="button" className="gd-btn primary" onClick={start} autoFocus>{t('drift.again')}</button>
              <button type="button" className="gd-btn" onClick={onClose}>{t('drift.close')}</button>
            </div>
          </div>
        )}
      </div>

      <div className="gd-pad">
        <button type="button" className="gd-btn pad" aria-label={t('drift.up')} onClick={() => engine.current?.moveLane(-1)}>
          <Icon name="arrow-up" />
        </button>
        <button
          type="button"
          className={`gd-btn pad shift ${hud.target}`}
          aria-label={t('drift.shift')}
          onClick={() => engine.current?.shiftTarget()}
        >
          <Icon name="arrows-rotate" />
          <span>{t('drift.shift.btn', { target: t(`drift.hud.${hud.target}`) })}</span>
        </button>
        <button type="button" className="gd-btn pad" aria-label={t('drift.down')} onClick={() => engine.current?.moveLane(1)}>
          <Icon name="arrow-down" />
        </button>
      </div>

      <footer className="gd-keys">{t('drift.keys')}</footer>
      <div className="gd-sr" role="status" aria-live="polite">{say}</div>
    </div>,
    document.body,
  )
}
