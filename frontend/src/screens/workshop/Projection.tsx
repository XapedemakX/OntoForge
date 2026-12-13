// Vue projetée (maquette 2) : grand écran, lecture seule, vocabulaire métier seulement (aucune IRI : la projection du serveur
// n'en contient pas). Votes anonymes (totaux), propositions en attente marquées « en attente » (D-L57-01).
// Page à part (#/projection/<projet>/<séance>), hors du shell : ouverte dans une autre fenêtre, sur le second écran.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dagre from '@dagrejs/dagre'
import { useI18n } from '../../i18n'
import { Icon } from '../../kit'
import { useTheme } from '../../shell/theme'
import { LiveBadge, LoadState, Timer } from './common'
import { useLive, useNow, useResilientLoad } from './live'
import { ageSeconds, batcher, builtinOf, latestOnly, projectionStale, markerIds, phaseName, pushTicker, tickerLine, wrapLabel, type AgendaPhase, type LiveEvent, type TickerItem, type TimerView } from './logic'
import { wapi, type Projection as P } from './wapi'
import { NeLegend, NeMark, Wall } from './Board'
import { KrakieStage } from './Krakie'
import { RequestsBand } from './Requests'
import './workshop.css'

export function Projection({ pid, sid }: { pid: string; sid: string }) {
  const { t } = useI18n()
  const [themePref, cycleTheme] = useTheme()
  const [data, setData] = useState<P | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [feed, setFeed] = useState<TickerItem[]>([])
  const seq = useRef(0)
  // L58 : bulles de Krakie, diffusées par le serveur en mode actif seulement (D-L57-03) ; elles s'effacent après 30 s
  const [bubbles, setBubbles] = useState<{ id: number; text: string; at: number }[]>([])
  useEffect(() => {
    if (!bubbles.length) return
    const h = setTimeout(() => setBubbles(b => b.filter(x => Date.now() - x.at < 30_000)), 5000)
    return () => clearTimeout(h)
  }, [bubbles])
  useEffect(() => { document.documentElement.classList.add('ws-projecting'); return () => document.documentElement.classList.remove('ws-projecting') }, [])
  // L62 : remplacement complet à chaque lecture, jamais de fusion ; une réponse plus ancienne que la dernière demandée est jetée
  // (deux lectures en vol peuvent revenir dans le désordre) ; `fetchedAt` alimente le témoin de fraîcheur.
  const [fetchedAt, setFetchedAt] = useState(0)
  const latest = useRef(latestOnly())
  const fetchOnce = useCallback(async () => {
    const k = latest.current.next()
    try { const d = await wapi.projection(pid, sid); if (latest.current.isLatest(k)) { setData(d); setFetchedAt(Date.now()); setErr(null) } } catch (e) { setErr(e instanceof Error ? e.message : String(e)); throw e }
  }, [pid, sid])
  // écran sans surveillance : le premier chargement se réessaie seul (2 s, 5 s, puis toutes les 10 s)
  const res = useResilientLoad(fetchOnce, pid + '/' + sid)
  const load = res.reload
  useEffect(() => { if (data) document.title = data.title + ' · OntoForge' }, [data?.title])
  const batch = useMemo(() => batcher(() => { void load() }, 150), [load])   // L62 : 150 ms (350 avant) : regroupe une rafale sans retarder l'écran
  useEffect(() => () => batch.cancel(), [batch])
  const onEvent = useCallback((e: LiveEvent) => {
    if (e.type === 'tick') return
    if (e.session_id && e.session_id !== sid && e.type.startsWith('phase.')) return
    if (e.type === 'krakie.said') {
      if (e.session_id && e.session_id !== sid) return
      const said = ((e.data ?? {}) as { bubbles?: unknown }).bubbles
      const list = Array.isArray(said) ? said.filter((x): x is string => typeof x === 'string').slice(0, 3) : []
      setBubbles(b => [...b, ...list.map(text => ({ id: ++seq.current, text: text.slice(0, 300), at: Date.now() }))].slice(-3))
      return
    }
    const line = tickerLine(e)
    if (line) setFeed(f => pushTicker(f, line, ++seq.current, 3))
    batch.push()
  }, [batch, sid])
  const live = useLive(pid, data ? data.last_event_id : undefined, onEvent)
  // L62 : relecture complète au retour de l'onglet, au retour du réseau, au retour du flux en direct, puis tous les 30 s au plus tard
  // (filet : événement perdu, instance redémarrée, modèle modifié hors de l'atelier, onglet endormi)
  const now = useNow(1000)
  const loadRef = useRef(load); loadRef.current = load
  useEffect(() => {
    const again = () => { void loadRef.current() }
    const vis = () => { if (document.visibilityState === 'visible') again() }
    document.addEventListener('visibilitychange', vis); window.addEventListener('online', again); window.addEventListener('focus', again)
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', again); window.removeEventListener('focus', again) }
  }, [])
  const prevMode = useRef(live.mode)
  useEffect(() => { if (prevMode.current !== 'live' && live.mode === 'live' && fetchedAt) void loadRef.current(); prevMode.current = live.mode }, [live.mode])   // eslint-disable-line react-hooks/exhaustive-deps
  const lastTry = useRef(0)   // une lecture en cours ou ratée n'est pas relancée chaque seconde
  useEffect(() => { if (fetchedAt && projectionStale(Math.max(fetchedAt, lastTry.current), now, document.hidden)) { lastTry.current = now; void loadRef.current() } }, [now])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (data?.server_time) live.setOffset(new Date(data.server_time).getTime() - Date.now()) }, [data?.server_time])   // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div className="wsp"><div style={{ margin: 'auto', fontSize: '1rem' }}><LoadState failing={res.failing} nextAt={res.nextAt} message={err} retry={() => void res.retryNow()} /></div></div>
  const ph = data.phase
  // L60 : déroulé souple (libellé et consigne de la phase), statut de la séance, marqueurs ≠
  // le serveur résout le libellé (« 1 · Découverte et glossaire ») : seul un libellé renommé remplace celui de l'écran
  const agenda = (data.agenda ?? []).map(a => ({ ...a, instruction: '', label: a.builtin && a.label.replace(/^\d+\s·\s/, '') === t('ws.phaseLong.' + a.builtin) ? '' : a.label })) as AgendaPhase[]
  const builtin = ph.builtin !== undefined ? ph.builtin : builtinOf(ph.id, agenda)
  const pLabel = (id: string) => phaseName(id, agenda, b => t('ws.phaseLong.' + b), t('ws.phaseRemoved'))
  const curLabel = ph.label && !builtin ? ph.label : pLabel(ph.id)
  const status = data.status ?? 'live'
  const marks = markerIds(data.disagreement_markers)
  // la projection donne la phase avec son minuteur : on reconstruit la vue attendue par <Timer>
  const timer: TimerView = { phase: ph.id, index: ph.index, count: ph.count, running: ph.running, started_at: null, server_time: data.server_time, phases: { [ph.id]: { planned_min: ph.planned_min, elapsed_s: ph.elapsed_s, remaining_s: ph.remaining_s } } }
  const must = data.questions.filter(q => q.priority === 'must')
  const ordered = [...data.questions].sort((a, b) => ['must', 'should', 'later'].indexOf(a.priority) - ['must', 'should', 'later'].indexOf(b.priority) || b.votes - a.votes)
  const f = data.focus
  // L58 : le mur à l'écran pendant les phases de post-it (découverte, brouillon du modèle), sinon la carte
  const showWall = !!data.board && data.board.notes.length > 0 && (builtin === 'discovery' || builtin === 'draft_modeling' || builtin === null)
  const label = (id: string) => data.board?.notes.find(n => n.id === id)?.text ?? data.board?.groups.find(g => g.id === id)?.name
  const topDots = Object.entries(data.board?.dots ?? {}).filter(([id]) => label(id)).sort((a, b) => b[1] - a[1]).slice(0, 3)
  // nombre de questions affichées : ce qui tient sans couper (moins quand des propositions attendent) ; le reste en « + N autres »
  const shownQ = Math.max(2, (f ? 4 : 6) - (data.pending.length ? 1 : 0) - (topDots.length ? 2 : 0))
  return (
    <div className={'wsp' + (status !== 'live' ? ' st-' + status : '')} data-testid="ws-projection" data-status={status}>
      <header className="wsp-head">
        <div className="t"><small>{t('ws.pj.workshop')}{data.date ? ' · ' + data.date : ''}</small><b>{data.title}</b>
          <div className="wsp-ctl" data-testid="wsp-controls">
            <LiveBadge mode={live.mode} />
            {fetchedAt > 0 && <small className="wsp-fresh" data-testid="wsp-fresh" title={t('ws.pj.freshTitle')}>{t('ws.pj.fresh', { n: ageSeconds(fetchedAt, now) })}</small>}
            <button type="button" className="btn" onClick={cycleTheme} aria-label={t('head.theme.' + themePref)} title={t('head.theme.' + themePref)}><Icon name="circle-half-stroke" /></button>
            <button type="button" className="btn" onClick={() => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()) }}><Icon name="expand" /> {t('ws.pj.fullscreen')}</button>
          </div>
        </div>
        <div className="wsp-ph">
          <div className="lbl">{t('ws.pj.phaseOf', { n: ph.index, of: ph.count })} · <span>{curLabel}</span></div>
          <div className="wsp-ask" data-testid="wsp-guide">{builtin ? t('ws.guide.' + builtin + '.short') : (ph.instruction || '')}</div>
          <div className="wsp-segs" aria-hidden="true">{Array.from({ length: ph.count }, (_, i) => <i key={i} className={i + 1 < ph.index ? 'd' : i + 1 === ph.index ? 'c' : ''} />)}</div>
        </div>
        <Timer className="wsp-timer" timer={timer} phase={ph.id} offset={live.offset} />
      </header>
      <main className="wsp-stage">
        {showWall
          ? <section className="wsp-map wsp-wall" aria-label={t('wb.wall')} data-testid="wsp-wall">
            <h2>{t('wb.wall')}</h2>
            <Wall notes={data.board!.notes} groups={data.board!.groups} links={data.board!.links} tallies={data.board!.dots} showAuthors={false} projected disputed={marks.card} />
            {marks.card.size > 0 && <NeLegend className="wsp-ne" />}
          </section>
          : <section className="wsp-map" aria-label={t('ws.pj.map')}>
            <h2>{t('ws.pj.map')}</h2>
            <ConceptMap map={data.map} disputed={marks.term} />
          </section>}
        <aside className="wsp-side">
          {f && <section className="wsp-focus" aria-live="polite" data-testid="wsp-focus">
            <div className="eyebrow"><Icon name="comments" /> {t('ws.discussing')}</div>
            {f.terms && f.terms.length > 0
              ? <div className="wsp-pair" data-testid="wsp-pair">   {/* L58 : deux mots, ou un mot et deux définitions, côte à côte */}
                <h1>{f.terms.length > 1 ? t('ws.pj.sameThing', { a: f.terms[0].term, b: f.terms[1].term }) : t('ws.pj.twoMeanings', { w: f.terms[0].term })}</h1>
                <div className="defs">
                  {f.terms.map(x => <div key={x.id} className="def"><b>{marks.term.has(x.id) && <NeMark inline />}{x.term}</b><p>{x.definition || t('ws.noDef')}</p></div>)}
                  {f.other_definition && <div className="def"><b>{f.terms[0].term}</b><p>{f.other_definition}</p></div>}
                </div></div>
              : <><h1>{f.kind === 'term' && marks.term.has(f.id) && <NeMark inline />}{f.text}</h1>{f.definition && <p>{f.definition}</p>}</>}
            {((f.kind === 'term' && marks.term.has(f.id)) || (f.terms ?? []).some(x => marks.term.has(x.id))) && <NeLegend className="wsp-ne-focus" />}
            <div className="wsp-rx" aria-label={t('ws.reactions')}>
              <span><Icon name="thumbs-up" /><b>{f.votes ?? 0}</b></span>
              {f.reactions && <>{/* D-L57-04 : seulement si le BA a rendu les réactions publiques */}
                <span><Icon name="check" />{t('ws.react.agree')} <b>{f.reactions.agree ?? 0}</b></span>
                <span><Icon name="xmark" />{t('ws.react.disagree')} <b>{f.reactions.disagree ?? 0}</b></span>
                <span><Icon name="circle-question" />{t('ws.react.unclear')} <b>{f.reactions.unclear ?? 0}</b></span></>}
            </div>
          </section>}
          {topDots.length > 0 && <section className="wsp-box" aria-labelledby="wsp-d-h" data-testid="wsp-dots">
            <h2 id="wsp-d-h">{t('wb.topDots')} <small>{t('wb.topDotsSub')}</small></h2>
            <ol className="wsp-dots">{topDots.map(([id, n]) => <li key={id}><span>{label(id)}</span><b><i aria-hidden="true" />{n}</b></li>)}</ol>
          </section>}
          <section className="wsp-box grow" aria-labelledby="wsp-q-h">
            <h2 id="wsp-q-h">{t('ws.pj.questions')} <small>{t('ws.pj.questionsSub')}</small></h2>
            <ol aria-live="polite" data-testid="wsp-questions">
              {ordered.slice(0, shownQ).map(q => (
                <li key={q.id} className={'wsp-q ' + q.level} data-level={q.level}><span className="ic" aria-hidden="true" />
                  <span>{q.priority === 'must' && <span className="must">{t('ws.prio.must')}</span>}{q.text}<span className="w">{t('ws.covLong.' + q.level)}</span></span>
                  <span className="vt"><Icon name="thumbs-up" /> {q.votes}</span></li>))}
              {!data.questions.length && <li className="muted">{t('ws.questionsEmpty')}</li>}
            </ol>
            {ordered.length > shownQ && <div className="wsp-more">{t('ws.pj.more', { n: ordered.length - shownQ })}</div>}
            {must.length > 0 && <div className="wsp-sum">{t('ws.pj.mustCov')} : <b>{t('ws.pj.aOfB', { a: must.filter(q => q.level === 'full').length, b: must.length })}</b></div>}
          </section>
          {data.pending.length > 0 && <section className="wsp-box wsp-pend" aria-labelledby="wsp-p-h" data-testid="wsp-pending">
            <h2 id="wsp-p-h">{t('ws.pj.pending')} <small>{t('ws.pj.pendingSub')}</small></h2>
            <ul aria-live="polite">{data.pending.slice(-4).reverse().map(x => <li key={x.id}><em>{t('ws.pj.waiting')}</em><span>{x.text}</span></li>)}</ul>
          </section>}
        </aside>
      </main>
      <KrakieStage bubbles={bubbles} />
      {status !== 'live' && <div className="wsp-status" role="status" data-testid="wsp-status"><Icon name={status === 'paused' ? 'circle-pause' : 'flag-checkered'} />
        <div><b>{t(status === 'paused' ? 'ses.pj.paused' : 'ses.pj.closed')}</b>{status === 'paused' && <span>{data.pause_message || t('ses.pj.pausedSub')}</span>}</div></div>}
      {res.failing && <div className="wsp-stale" role="status" data-testid="wsp-stale"><Icon name="triangle-exclamation" /> {t('ws.stale')}</div>}
      <footer className="wsp-ticker">
        <div className="feed" aria-live="polite" data-testid="wsp-ticker">
          {feed.map(x => <span key={x.id} className="ws-arrive"><Icon name={x.key === 'ws.tick.vote' ? 'thumbs-up' : 'circle-check'} />{x.key === 'ws.tick.vote' ? t('ws.tick.votes', { n: x.n }) : t(x.key, x.key === 'ws.tick.phase' ? { phase: phaseName(x.params.phase, agenda, b => t('ws.phase.' + b), t('ws.phaseRemoved')) } : x.params)}</span>)}
          {!feed.length && <span>{t('ws.pj.counts', { terms: data.counts.terms, v: data.counts.validated, q: data.counts.questions })}</span>}
        </div>
        <RequestsBand req={data.requests} />
        {data.strict_scope !== undefined && <span className="wsp-scope" data-testid="wsp-scope" data-strict={data.strict_scope ? 1 : 0} title={t(data.strict_scope ? 'ws.pj.scopeStrictTitle' : 'ws.pj.scopeWideTitle')}><Icon name={data.strict_scope ? 'filter' : 'layer-group'} />{t(data.strict_scope ? 'ws.pj.scopeStrict' : 'ws.pj.scopeWide')}</span>}
        <span className="pts"><Icon name="flag" />{t('ws.openPoints')} : <b>{data.counts.open_points}</b></span>
      </footer>
    </div>
  )
}

/** Carte des choses et de leurs liens : disposition dagre, libellés en texte SVG (échappés par React). Les nouvelles choses
 *  et les nouveaux liens apparaissent avec une courte animation (coupée par prefers-reduced-motion). */
function ConceptMap({ map, disputed }: { map: P['map']; disputed?: Set<string> }) {
  const { t } = useI18n()
  const seen = useRef<Set<string> | null>(null)
  const lay = useMemo(() => {
    const g = new dagre.graphlib.Graph({ multigraph: true })
    g.setGraph({ rankdir: 'LR', nodesep: 50, ranksep: 120, marginx: 30, marginy: 60 })
    g.setDefaultEdgeLabel(() => ({}))
    const lines = new Map(map.nodes.map(n => [n.id, wrapLabel(n.label, 16, 3)]))
    for (const n of map.nodes) { const ls = lines.get(n.id)!; g.setNode(n.id, { width: Math.max(130, Math.max(...ls.map(l => l.length)) * 11 + 34), height: 34 + ls.length * 24 }) }
    for (const e of map.edges) g.setEdge(e.from, e.to, { label: e.label, width: e.label.length * 9 + 28, height: 30, labelpos: 'c' }, e.id)
    dagre.layout(g)
    const gr = g.graph() as { width?: number; height?: number }
    return { g, lines, w: Math.max(400, gr.width ?? 400), h: Math.max(300, gr.height ?? 300) }
  }, [map])
  const isNew = (id: string) => seen.current !== null && !seen.current.has(id)
  useEffect(() => { seen.current = new Set([...map.nodes.map(n => n.id), ...map.edges.map(e => e.id)]) }, [map])
  if (!map.nodes.length) return <div className="empty">{t('ws.pj.mapEmpty')}</div>
  const desc = map.edges.map(e => `${map.nodes.find(n => n.id === e.from)?.label ?? ''} ${e.label} ${map.nodes.find(n => n.id === e.to)?.label ?? ''}`).join(' ; ')
  return (
    <>
      <svg viewBox={`0 0 ${lay.w} ${lay.h}`} role="img" aria-label={t('ws.pj.map')} data-testid="wsp-map">
        <desc>{map.nodes.map(n => n.label + (disputed?.has(n.id) ? ' (' + t('ne.label') + ')' : '')).join(', ')}{desc ? ' — ' + desc : ''}</desc>
        <defs><marker id="wsp-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--muted)" /></marker></defs>
        {map.edges.map(e => {
          const ed = lay.g.edge({ v: e.from, w: e.to, name: e.id }) as { points: { x: number; y: number }[]; x?: number; y?: number } | undefined
          if (!ed) return null
          const d = ed.points.map((pt, i) => (i ? 'L' : 'M') + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1)).join(' ')
          return <g key={e.id} className={'wsp-edge' + (e.status === 'heard' ? ' todo' : '') + (isNew(e.id) ? ' new' : '')}><path d={d} markerEnd="url(#wsp-ar)" />{ed.x !== undefined && ed.y !== undefined && <EdgeLabel x={ed.x} y={ed.y} text={e.label} />}</g>
        })}
        {map.nodes.map(n => {
          const nd = lay.g.node(n.id) as { x: number; y: number; width: number; height: number }
          const ls = lay.lines.get(n.id)!
          const ne = !!disputed?.has(n.id)
          const cls = (ne ? 'wsp-node ne' : 'wsp-node') + (n.status === 'heard' || n.status === 'defined' ? ' todo' : '') + (n.status === 'model' ? ' model' : '') + (n.focus ? ' focus' : '') + (isNew(n.id) ? ' new' : '')
          return <g key={n.id} className={cls} data-node={n.label}>
            <rect x={nd.x - nd.width / 2} y={nd.y - nd.height / 2} width={nd.width} height={nd.height} rx={12} />
            {ls.map((l, i) => <text key={i} x={nd.x} y={nd.y + (i - (ls.length - 1) / 2) * 24}>{l}</text>)}
            {ne && <g className="wsp-ne-badge" data-testid="ws-ne"><circle cx={nd.x + nd.width / 2 - 2} cy={nd.y - nd.height / 2 + 2} r={13} /><text x={nd.x + nd.width / 2 - 2} y={nd.y - nd.height / 2 + 3}>≠</text></g>}
          </g>
        })}
      </svg>
      <div className="wsp-legend" aria-hidden="true"><span><span className="sw" />{t('ws.pj.lgValidated')}</span><span><span className="sw todo" />{t('ws.pj.lgTodo')}</span><span><span className="sw focus" />{t('ws.discussing')}</span>{(disputed?.size ?? 0) > 0 && <span><span className="ws-ne inline">≠</span>{t('ne.legend')}</span>}</div>
    </>
  )
}

/** Libellé d'un lien : sur un fond plein, centré sur le trait (dagre réserve sa place : aucun croisement avec les autres libellés). */
function EdgeLabel({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 9 + 20
  return <g><rect className="lbg" x={x - w / 2} y={y - 14} width={w} height={28} rx={6} /><text x={x} y={y + 1}>{text}</text></g>
}
