// Tableau blanc Data Therapy (L58, maquettes 1, 2 et 5) : post-it par nature, groupes, traits, gommettes, bac « en attente »
// des post-it de Krakie (poste du BA seulement). Tout texte saisi passe par React (texte échappé), jamais de HTML injecté.
// Positions : coordonnées du serveur ; la mise en page (taille des cadres, places dans un groupe) est calculée par `layoutBoard`
// (logic.ts) et identique pour tous. Glisser-déposer aux pointer events ; équivalent clavier : flèches pour déplacer, menu du post-it.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { useI18n } from '../../i18n'
import { Icon, Krakie, useToast } from '../../kit'
import { useMobile } from '../../shell/sidePref'
import { useAuth } from '../../auth/AuthGate'
import { errText, FetchNote, useAsk, useDialog } from './common'
import { useOverlay, useWorkshopFetch } from './live'
import { alertSink, bindId, isTmp, rid, stableId, useBoardWrites } from './boardWrites'
import * as bp from './boardPatches'
import * as vp from './viewPatches'
import { Superseded } from './optimistic'
import { cardRect, freeSpot, groupSize, hitCard, hitRect, layoutBoard, linkEnds, linkGeom, LINK_LABEL_MAX, markerIds, myDotOn, NOTE_H, NOTE_MAX, NOTE_W, rectEdge, sameEnd, type CardEnd, type CardKind, type LaidGroup, type LaidNote, type Rect } from './logic'
import { NATURES, wapi, WorkshopError, type BoardView, type Group, type Link, type Nature, type Note, type Session, type Term, type WorkshopView } from './wapi'
import { Room } from './Krakie'
import './board.css'

/** `opts.patch` (L62) : effet appliqué à l'écran tout de suite, retiré si l'écriture échoue ; `opts.key` : objet visé (une file par objet) ;
 *  `opts.last` : une écriture en attente du même objet est remplacée (valeur absolue, jamais « basculer »). */
export interface ActOpts { patch?: (v: WorkshopView) => WorkshopView; key?: string; last?: boolean; reconcile?: (r: any) => ((v: WorkshopView) => WorkshopView) | null }   // eslint-disable-line @typescript-eslint/no-explicit-any
export type Act = (fn: () => Promise<unknown>, ok?: string, opts?: ActOpts) => Promise<boolean>
export const NATURE_ICON: Record<Nature, string> = { thing: 'cube', event: 'bolt', rule: 'scale-balanced', question: 'circle-question', irritant: 'fire' }

/** Chargement du tableau de la séance ; `rev` change à chaque rechargement de l'atelier (événement du direct, écriture). */
export function useBoard(pid: string, sid: string, rev: number, onError: (e: unknown) => Promise<unknown> = async () => {}) {
  const f = useWorkshopFetch(() => wapi.board(pid, sid), pid + '/' + sid, rev)
  const o = useOverlay<BoardView>(f.data, f.at)   // L62 : le tableau affiché = relecture du serveur + gestes en cours d'enregistrement
  const write = useBoardWrites(o.ov, f.at, f.reload, onError)
  return { board: o.data, err: f.err, load: f.reload, write, ov: o.ov, saving: o.pending }
}
/** Écriture optimistes du tableau (voir boardWrites.ts) et état « en cours d'enregistrement » par clé d'objet. */
export type BoardWrite = ReturnType<typeof useBoard>['write']
/** Gommette posée ou retirée (même geste) : le décompte change tout de suite ; le retrait d'une gommette encore provisoire attend son identifiant. */
async function toggleDot(write: BoardWrite, pid: string, sid: string, board: BoardView, target: { kind: 'note' | 'group'; id: string }): Promise<boolean> {
  const m = myDotOn(board.dots.mine, target.id, board.phase)
  if (m) return !!(await write('dot:' + target.id, bp.removeDot(target.id, board.phase), () => wapi.deleteDot(pid, rid(m.id)), false))
  const id = tmpId('d')
  return !!(await write('dot:' + target.id, bp.addDot({ id, target, phase: board.phase }), async () => { const r = await wapi.addDot(pid, { session_id: sid, target }); bindId(id, r.id); return r }, false,
    r => bp.addDot({ id: r.id, target, phase: board.phase })))
}
/** Création d'un trait : il apparaît tout de suite (nommable aussitôt) ; son nom et ses suppressions attendent l'identifiant définitif. */
function makeCreateLink(write: BoardWrite, pid: string, sid: string, by: string | null) {
  return async (from: CardEnd, to: CardEnd): Promise<string | null> => {
    const id = tmpId('l')
    void write('link:' + id, bp.upsertLink(bp.newLink(id, sid, from, to, by)), async () => { const l = await wapi.addLink(pid, { session_id: sid, source: from, target: to }); bindId(id, l.id); return l }, false,
      l => bp.upsertLink(l))
    return id
  }
}
const tmpId = (p: string) => p + '-tmp-' + Math.random().toString(36).slice(2, 9)

// ---- un post-it ------------------------------------------------------------------------------------------------------------
export function Sticky({ note, dots = 0, mine = false, pending = false, showAuthor = true, selected = false, disputed = false, saving = false, className = '', onKeyDown, onPointerDown, onClick, style, extra }: {
  note: Pick<Note, 'id' | 'nature' | 'text' | 'author' | 'result'> & { ai_role?: string | null }; dots?: number; mine?: boolean; pending?: boolean; showAuthor?: boolean; selected?: boolean; disputed?: boolean; saving?: boolean; className?: string
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void; onPointerDown?: (e: RPointerEvent<HTMLDivElement>) => void; onClick?: (e: React.MouseEvent<HTMLDivElement>) => void
  style?: React.CSSProperties; extra?: ReactNode
}) {
  const { t } = useI18n()
  const kk = note.author.kind === 'krakie'
  const ai = kk && !!note.ai_role   // L58 : proposé par Krakie avec IA, signé « Krakie (IA) »
  const who = kk ? (ai ? t('kk.aiName') : t('ws.krakie')) : showAuthor ? note.author.name : ''
  const label = t('wb.nature.' + note.nature) + ' : ' + note.text + (who ? ' · ' + who : '') + (dots ? ' · ' + t('wb.nDots', { n: dots }) : '') + (pending ? ' · ' + t('wb.waiting') : '') + (disputed ? ' · ' + t('ne.label') : '')
  return (
    <div className={'wb-pi n-' + note.nature + (kk ? ' kk' : '') + (ai ? ' ia' : '') + (pending ? ' pending' : '') + (selected ? ' sel' : '') + (note.result ? ' done' : '') + (saving ? ' saving' : '') + ' ' + className}
      role="button" tabIndex={0} aria-label={label} aria-pressed={selected || undefined} aria-busy={saving || undefined} data-testid="wb-note" data-note={note.id}
      onKeyDown={e => { if (e.target === e.currentTarget) onKeyDown?.(e) }}   // une touche sur la poignée « Relier à… » reste à la poignée
      onPointerDown={onPointerDown} onClick={onClick} style={style}>
      {pending && <span className="waiting">{t('wb.waiting')}</span>}
      {disputed && <NeMark />}
      <span className="nt"><Icon name={NATURE_ICON[note.nature]} />{t('wb.nature.' + note.nature)}{kk && <> · <span className={'kkb' + (ai ? ' ia' : '')}>{ai ? t('kk.withAi') : t('wb.calc')}</span></>}</span>
      <span className="tx">{note.text}</span>
      <span className="ft">
        {who && <span className="by">{kk && <Krakie pose="accueil" size={13} float={false} animated={false} presence="note" />}{who}</span>}
        {note.result && <span className="res" title={t('wb.became.' + note.result.kind)}><Icon name="circle-check" /></span>}
        {dots > 0 && <span className="dots" aria-hidden="true">{Array.from({ length: Math.min(dots, 4) }, (_, i) => <i key={i} className={mine && i === 0 ? 'me' : undefined} />)}{dots}</span>}
      </span>
      {extra}
    </div>
  )
}

/** Marqueur « ≠ » (L60, D-L60-05) : terme ou carte en désaccord ouvert ; jamais de prénom ni de motif. */
export function NeMark({ inline = false }: { inline?: boolean }) {
  const { t } = useI18n()
  return <span className={'ws-ne' + (inline ? ' inline' : '')} title={t('ne.label')} aria-hidden="true" data-testid="ws-ne">≠</span>
}
/** Légende du marqueur « ≠ ». */
export function NeLegend({ className = '' }: { className?: string }) {
  const { t } = useI18n()
  return <span className={'ws-ne-legend ' + className} data-testid="ws-ne-legend"><span className="ws-ne inline" aria-hidden="true">≠</span>{t('ne.legend')}</span>
}

// ---- le mur (rendu commun : BA, participant, écran projeté) --------------------------------------------------------------
/** Liens nommés entre cartes (L58, journal/L58/liens-contrat.md) : poignée sur chaque carte (tirer à la souris ; toucher ou
 *  Entrée = « Relier à… », puis toucher ou choisir la carte d'arrivée), nom saisi aussitôt au milieu du trait. */
/** Nombre de liens au-delà duquel les étiquettes se réduisent aux liens utiles (lisibilité et performance). */
export const LABELS_MAX = 100
export interface LinkOps {
  create: (s: CardEnd, t: CardEnd) => Promise<string | null>
  rename: (l: Link, label: string) => Promise<void>
  remove: (l: Link) => Promise<void>
  reverse?: (l: Link) => Promise<void>
  canEdit: (l: Link) => boolean
  extra?: (l: Link) => ReactNode   // actions du BA (vers une relation candidate…)
  badge?: (l: Link) => ReactNode   // état affiché en permanence (relation candidate, dans le modèle)
}
interface WallProps {
  notes: Note[]; groups: Group[]; links: Link[]; tallies: Record<string, number>
  glossary?: Term[]; showAuthors: boolean; projected?: boolean
  selected?: Set<string>; myDots?: Set<string>
  canDrag?: (n: Note) => boolean; canDragGroup?: boolean
  onNoteDrop?: (n: Note, x: number, y: number, into: Group | null) => void; onGroupDrop?: (g: Group, x: number, y: number) => void
  onNoteClick?: (n: Note, multi: boolean) => void; onNoteKey?: (n: Note, e: KeyboardEvent<HTMLDivElement>) => void
  groupHead?: (g: Group, count: number) => ReactNode
  links_?: LinkOps
  /** « Relier à… » : `{ from: null }` choisir le départ, `{ from }` choisir l'arrivée ; null : éteint (état tenu par le parent s'il le fournit) */
  pick?: { from: CardEnd | null } | null; setPick?: (v: { from: CardEnd | null } | null) => void
  raised?: string | null
  footer?: ReactNode
  disputed?: Set<string>   // L60 : cartes en désaccord ouvert (marqueur ≠)
  saving?: Set<string>     // L62 : objets en cours d'enregistrement (clés `note:ID`, `group:ID`) : aria-busy discret
}
export function Wall(p: WallProps) {
  const { t } = useI18n()
  const lay = useMemo(() => layoutBoard(p.notes, p.groups), [p.notes, p.groups])
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ kind: 'note' | 'group'; id: string; dx: number; dy: number; x0: number; y0: number; moved: boolean } | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const dragRef = useRef(drag); dragRef.current = drag
  const [ipick, isetPick] = useState<{ from: CardEnd | null } | null>(null)
  const pick = p.pick !== undefined ? p.pick : ipick
  const setPick = p.setPick ?? isetPick
  const [draw, setDraw] = useState<{ from: CardEnd; x: number; y: number; x0: number; y0: number; moved: boolean; pid: number } | null>(null)
  const drawRef = useRef(draw); drawRef.current = draw
  const [editing, setEditing] = useState<string | null>(null)
  const [hot, setHot] = useState<string | null>(null)
  const ops = p.links_
  const justDragged = useRef(false)   // le clic qui suit un glisser ne sélectionne rien
  // regroupement par image des mouvements du pointeur (revue devfront, performance du mur)
  const raf = useRef<{ id: number | null; fn: (() => void) | null }>({ id: null, fn: null })
  const frame = (fn: () => void) => {
    raf.current.fn = fn
    if (raf.current.id === null) raf.current.id = requestAnimationFrame(() => { raf.current.id = null; const f = raf.current.fn; raf.current.fn = null; f?.() })
  }
  useEffect(() => () => { if (raf.current.id !== null) cancelAnimationFrame(raf.current.id) }, [])
  const local = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect()
    return { x: e.clientX - r.left + ref.current!.scrollLeft, y: e.clientY - r.top + ref.current!.scrollTop }
  }
  const startNote = (n: Note, l: LaidNote<Note>) => (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !p.canDrag?.(n) || pick || (e.target as HTMLElement).closest('.wb-handle')) return
    const m = local(e)
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    setDrag({ kind: 'note', id: n.id, dx: m.x - l.x, dy: m.y - l.y, x0: m.x, y0: m.y, moved: false })
  }
  const startGroup = (g: Group, l: LaidGroup<Group>) => (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !p.canDragGroup || (e.target as HTMLElement).closest('button, a, input')) return
    if (pick) return
    const m = local(e)
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    setDrag({ kind: 'group', id: g.id, dx: m.x - l.x, dy: m.y - l.y, x0: m.x, y0: m.y, moved: false })
  }
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const finish = async (from: CardEnd, to: CardEnd | null) => {
    setPick(null); setDraw(null)
    if (!ops || !to || sameEnd(from, to)) return
    const id = await ops.create(from, to)
    if (id) setEditing(id)   // nommer tout de suite, au milieu du trait
  }
  /** Poignée « Relier à… » : souris = tirer (ou cliquer puis choisir) ; doigt ou clavier = choisir l'arrivée ensuite. */
  const handleDown = (from: CardEnd) => (e: RPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return   // le doigt : un toucher ouvre le choix de l'arrivée (onClick)
    const m = local(e)
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    setDraw({ from, x: m.x, y: m.y, x0: m.x, y0: m.y, moved: false, pid: e.pointerId })
  }
  const handleMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drawRef.current; if (!d) return
    const m = local(e)
    frame(() => { const d2 = drawRef.current; if (d2) setDraw({ ...d2, x: m.x, y: m.y, moved: d2.moved || Math.hypot(m.x - d2.x0, m.y - d2.y0) > 6 }) })
  }
  const handleUp = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drawRef.current; if (!d) return
    justDragged.current = true; setTimeout(() => { justDragged.current = false }, 0)
    if (!d.moved) { setDraw(null); setPick({ from: d.from }); return }
    const m = local(e)
    void finish(d.from, hitCard(lay.notes, lay.groups, m.x, m.y))
  }
  const handleClick = (from: CardEnd) => (e: React.MouseEvent) => {
    e.stopPropagation()
    if (justDragged.current) return
    setPick(pick?.from && sameEnd(pick.from, from) ? null : { from })
  }
  /** Carte touchée en mode « Relier à… ». Renvoie vrai si le toucher a servi au lien. */
  const pickCard = (end: CardEnd): boolean => {
    if (!pick) return false
    if (!pick.from) { setPick({ from: end }); return true }
    void finish(pick.from, end); return true
  }
  useEffect(() => {
    if (!pick && !draw) return
    const k = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { setPick(null); setDraw(null) } }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [pick, draw, setPick])
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current; if (!d) return
    const m = local(e)
    if (!d.moved && Math.hypot(m.x - d.x0, m.y - d.y0) < 5) return
    if (!d.moved) setDrag({ ...d, moved: true })
    frame(() => {   // un rendu par image au plus (le pointeur peut émettre 120 événements par seconde)
      setPos({ x: m.x - d.dx, y: m.y - d.dy })
      if (d.kind === 'note') { const g = hitRect(lay.groups.filter(x => x.group.id !== d.id), m.x, m.y); setOver(g ? g.group.id : null) }
    })
  }
  const end = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current; setDrag(null); setOver(null)
    if (!d) return
    if (!d.moved) { setPos(null); return }
    justDragged.current = true; setTimeout(() => { justDragged.current = false }, 0)
    const m = local(e)
    const x = Math.round(m.x - d.dx + lay.ox), y = Math.round(m.y - d.dy + lay.oy)
    if (d.kind === 'note') {
      const n = p.notes.find(z => z.id === d.id); const g = hitRect(lay.groups, m.x, m.y)
      if (n) p.onNoteDrop?.(n, x, y, g ? g.group : null)
    } else { const g = p.groups.find(z => z.id === d.id); if (g) p.onGroupDrop?.(g, x, y) }
    setTimeout(() => setPos(null), 50)
  }
  const dragNow = drag?.moved && pos ? { kind: drag.kind, id: drag.id, x: pos.x, y: pos.y } : null
  const geoms = p.links.map(l => {
    const { s, t: tt } = linkEnds(l)
    const a = cardRect(s, lay, dragNow), b = cardRect(tt, lay, dragNow)
    return a && b ? { l, g: linkGeom(a, b) } : null
  }).filter((x): x is { l: Link; g: ReturnType<typeof linkGeom> } => !!x)
  // au-delà de LABELS_MAX liens, seules les étiquettes utiles s'affichent (survol, saisie, carte choisie ou en cours de liaison) : les traits restent
  const crowded = geoms.length > LABELS_MAX
  const showLabel = (l: Link) => {
    if (hot === stableId(l.id) || editing === stableId(l.id)) return true
    const { s: a, t: b } = linkEnds(l)
    const on = (e: CardEnd) => (e.kind === 'note' && !!p.selected?.has(e.id)) || (!!pick?.from && sameEnd(pick.from, e)) || (!!draw && sameEnd(draw.from, e))
    return on(a) || on(b) || !l.label
  }
  const term = (id?: string) => (id ? p.glossary?.find(x => x.id === id) : undefined)
  const empty = !p.notes.length && !p.groups.length
  // écran projeté : tout le mur tient dans la zone (échelle unique, pas de défilement)
  const [fit, setFit] = useState(1)
  useEffect(() => {
    if (!p.projected || !ref.current) return
    const el = ref.current
    const ro = new ResizeObserver(() => setFit(Math.max(0.3, Math.min(1.6, el.clientWidth / lay.width, el.clientHeight / lay.height))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [p.projected, lay.width, lay.height])
  const canLink = !!ops && !p.projected
  const handle = (from: CardEnd, label: string) => canLink && (
    <button type="button" className={'wb-handle' + (pick?.from && sameEnd(pick.from, from) ? ' on' : '')} aria-label={t('wb.linkFrom', { name: label })} title={t('wb.linkFrom', { name: label })}
      onPointerDown={handleDown(from)} onPointerMove={handleMove} onPointerUp={handleUp} onPointerCancel={() => setDraw(null)} onClick={handleClick(from)}
      onContextMenu={e => { e.preventDefault(); setPick({ from }) }} data-testid="wb-handle"><Icon name="arrow-right-long" /></button>)
  const drawFrom = draw?.moved ? cardRect(draw.from, lay, null) : null
  return (
    <div className={'wb-board' + (pick ? ' linking' : '') + (p.projected ? ' projected' : '') + (p.canDragGroup ? ' can-group' : '')} ref={ref}
      onPointerMove={move} onPointerUp={end} onPointerCancel={() => { setDrag(null); setPos(null); setOver(null) }} data-testid="wb-board">
      {pick && <div className="wb-hintbar wb-pickbar" role="status" data-testid="wb-pickbar">{pick.from ? t('wb.linkPickTo') : t('wb.linkPickFrom')}
        <button type="button" className="btn sm ghost" onClick={() => setPick(null)}>{t('common.cancel')}</button></div>}
      <div className="wb-canvas" style={p.projected ? { width: lay.width, height: lay.height, transform: `scale(${fit})`, transformOrigin: '0 0' } : { width: lay.width, height: lay.height }}>
        <svg className="wb-links" width={lay.width} height={lay.height} aria-hidden="true">
          <defs>
            <marker id="wb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker>
            <marker id="wb-arrow-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path className="hot" d="M 0 0 L 10 5 L 0 10 z" /></marker>
          </defs>
          {geoms.map(({ l, g }) => { const h = hot === stableId(l.id) || editing === stableId(l.id)
            return <line key={stableId(l.id)} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} className={(l.label ? '' : 'noverb') + (h ? ' hot' : '')} markerEnd={h ? 'url(#wb-arrow-hot)' : 'url(#wb-arrow)'} /> })}
          {draw && drawFrom && (() => { const a = rectEdge(drawFrom, { x: draw.x, y: draw.y }); return <line className="drawing" x1={a.x} y1={a.y} x2={draw.x} y2={draw.y} markerEnd="url(#wb-arrow-hot)" /> })()}
        </svg>
        {lay.groups.map(lg => {
          const g = lg.group, tm = g.result?.kind === 'term' ? term(g.result.id) : undefined
          const dragging = drag?.kind === 'group' && drag.id === g.id && drag.moved && pos
          const end_: CardEnd = { kind: 'group', id: g.id }
          return (
            <section key={stableId(g.id)} className={'wb-grp' + (g.id === p.raised ? ' raised' : '') + (g.result ? ' term' : '') + (over === g.id ? ' drop' : '') + (pick?.from && sameEnd(pick.from, end_) ? ' picked' : '') + (pick ? ' pick' : '')}
              style={{ left: dragging ? pos!.x : lg.x, top: dragging ? pos!.y : lg.y, width: lg.w, height: lg.h }} aria-label={t('wb.groupLabel', { name: g.name, n: lg.count }) + (p.disputed?.has(g.id) ? ' · ' + t('ne.label') : '')} aria-busy={p.saving?.has('group:' + g.id) || undefined}
              data-testid="wb-group" data-group={g.id} onClick={pick ? e => { if (!(e.target as HTMLElement).closest('.wb-pi')) pickCard(end_) } : undefined}
              tabIndex={pick ? 0 : undefined} onKeyDown={pick ? e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); pickCard(end_) } } : undefined}>
              <div className="wb-grp-hd" onPointerDown={startGroup(g, lg)}>
                {p.disputed?.has(g.id) && <NeMark inline />}<h3 title={g.name}>{g.name}</h3><span className="n">{lg.count}</span><span className="grow" />
                {p.groupHead ? p.groupHead(g, lg.count) : tm ? <span className="wb-termchip"><Icon name="book" />{t('wb.inGlossary')}</span> : null}
                {handle(end_, g.name)}
              </div>
              {!lg.count && <div className="wb-grp-empty">{t('wb.dropHere')}</div>}
            </section>)
        })}
        {geoms.filter(({ l }) => !crowded || showLabel(l)).map(({ l, g }) => <LinkLabel key={stableId(l.id)} l={l} x={g.mx} y={g.my} ops={ops} editing={editing === stableId(l.id)} setEditing={v => setEditing(v ? stableId(l.id) : null)}
          hot={hot === stableId(l.id)} setHot={v => setHot(v ? stableId(l.id) : null)} />)}
        {lay.notes.map(ln => {
          const n = ln.note
          const dragging = drag?.kind === 'note' && drag.id === n.id && drag.moved && pos
          const gdrag = drag?.kind === 'group' && drag.moved && pos && n.group_id === drag.id ? lay.groups.find(x => x.group.id === drag.id) : null
          const left = dragging ? pos!.x : gdrag ? ln.x + (pos!.x - gdrag.x) : ln.x
          const top = dragging ? pos!.y : gdrag ? ln.y + (pos!.y - gdrag.y) : ln.y
          const end_: CardEnd = { kind: 'note', id: n.id }
          return <Sticky key={stableId(n.id)} note={n} dots={p.tallies[n.id] ?? 0} mine={p.myDots?.has(n.id)} showAuthor={p.showAuthors} disputed={p.disputed?.has(n.id)} selected={p.selected?.has(n.id) || (!!pick?.from && sameEnd(pick.from, end_))} saving={p.saving?.has('note:' + n.id)}
            className={'abs' + (dragging ? ' dragging' : '') + (p.canDrag?.(n) ? ' grab' : '') + (pick ? ' pick' : '')} style={{ left, top, width: NOTE_W, height: NOTE_H }}
            onPointerDown={startNote(n, ln)} onClick={e => {
              if (justDragged.current) return
              if (pickCard(end_)) { e.stopPropagation(); return }
              p.onNoteClick?.(n, e.ctrlKey || e.metaKey || e.shiftKey)
            }}
            onKeyDown={e => { if (pick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickCard(end_); return } p.onNoteKey?.(n, e) }}
            extra={handle(end_, n.text)} />
        })}
        {empty && <div className="wb-empty">{p.projected ? t('wb.emptyProjected') : t('wb.empty')}</div>}
      </div>
      {p.footer}
    </div>
  )
}

/** Étiquette d'un lien, au milieu du trait : nom (ou « à nommer »), clic = renommer en ligne (Entrée valide, Échap annule),
 *  Suppr = supprimer, sens inversable ; survol ou focus = trait mis en évidence. */
function LinkLabel({ l, x, y, ops, editing, setEditing, hot, setHot }: { l: Link; x: number; y: number; ops?: LinkOps; editing: boolean; setEditing: (v: boolean) => void; hot: boolean; setHot: (v: boolean) => void }) {
  const { t } = useI18n()
  const [v, setV] = useState(l.label)
  const [ask, setAsk] = useState(false)   // suppression confirmée (revue devfront M5)
  const skipBlur = useRef(false)          // Entrée ou Échap ont déjà traité la saisie : le blur qui suit ne réenregistre pas (M6)
  const can = !!ops && ops.canEdit(l)
  useEffect(() => { if (editing) { setV(l.label); skipBlur.current = false } }, [editing, l.label])
  const save = async () => { if (skipBlur.current) return; skipBlur.current = true; const n = v.trim(); setEditing(false); if (ops && n !== l.label) await ops.rename(l, n) }
  const confirmDel = ask && can && <span className="wb-lnk-ask" role="alertdialog" aria-label={t('wb.deleteLinkQ')}>
    <span>{t('wb.deleteLinkQ')}</span>
    <button type="button" className="btn sm danger" autoFocus onMouseDown={e => e.preventDefault()} onClick={() => { setAsk(false); setEditing(false); void ops!.remove(l) }} data-testid="wb-link-delete-yes">{t('common.delete')}</button>
    <button type="button" className="btn sm ghost" onMouseDown={e => e.preventDefault()} onClick={() => setAsk(false)}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setAsk(false) } }}>{t('common.cancel')}</button></span>
  if (editing && can) return (
    <div className="wb-lnk editing" style={{ left: x, top: y }} data-testid="wb-link" data-link={l.id}>
      <input autoFocus type="text" value={v} maxLength={LINK_LABEL_MAX} placeholder={t('wb.linkNamePh')} aria-label={t('wb.linkName')} data-testid="wb-link-input"
        onChange={e => setV(e.target.value)} onBlur={() => { if (!ask) void save() }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save() } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); skipBlur.current = true; setEditing(false) } }} />
      {ops?.reverse && <button type="button" className="btn ghost sm iconly" aria-label={t('wb.linkReverse')} title={t('wb.linkReverse')} onMouseDown={e => e.preventDefault()} onClick={() => { skipBlur.current = true; setEditing(false); void ops.reverse!(l) }} data-testid="wb-link-reverse"><Icon name="right-left" /></button>}
      <button type="button" className="btn ghost sm iconly" aria-label={t('wb.deleteLink')} title={t('wb.deleteLink')} onMouseDown={e => e.preventDefault()} onClick={() => { skipBlur.current = true; setAsk(true) }} data-testid="wb-link-delete"><Icon name="xmark" /></button>
      {ops?.extra?.(l)}{ops?.badge?.(l)}{confirmDel}
    </div>)
  return (
    <div className={'wb-lnk' + (l.label ? '' : ' noverb') + (l.result ? ' done' : '') + (hot ? ' hot' : '')} style={{ left: x, top: y }} data-testid="wb-link" data-link={l.id}
      onMouseEnter={() => setHot(true)} onMouseLeave={() => setHot(false)}>
      <button type="button" className="wb-lnk-lbl" disabled={!can} onClick={() => setEditing(true)} onFocus={() => setHot(true)} onBlur={() => setHot(false)}
        onKeyDown={e => { if (can && e.key === 'Delete') { e.preventDefault(); setAsk(true) } }}
        aria-label={(l.label ? t('wb.linkNamed', { name: l.label }) : t('wb.linkToName')) + (can ? ' · ' + t('wb.linkEditHint') : '')} data-testid="wb-link-label">
        <em>{l.label || t('wb.linkToName')}</em></button>
      {ops?.badge?.(l)}{confirmDel}
    </div>)
}

// ---- écrire un post-it (participant et BA) ---------------------------------------------------------------------------------
export function Composer({ pid, session, board, reload, write, compact = false }: { pid: string; session: Session; board: BoardView | null; reload: () => Promise<void>; write?: BoardWrite; compact?: boolean }) {
  const { t } = useI18n()
  const toast = useToast()
  const { user } = useAuth()
  const [nature, setNature] = useState<Nature>('thing')
  const [text, setText] = useState('')
  const [name, setName] = useState(() => { try { return localStorage.getItem('of.ws.name') ?? '' } catch { return '' } })
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const v = text.trim(); if (!v || busy) return
    const lay = layoutBoard(board?.notes ?? [], board?.groups ?? [])
    const taken: Rect[] = [...lay.groups, ...lay.notes]
    const spot = freeSpot(taken, NOTE_W, NOTE_H, Math.max(900, lay.width))
    const body = { session_id: session.id, nature, text: v, x: Math.round(spot.x + lay.ox), y: Math.round(spot.y + lay.oy), ...(name.trim() ? { name: name.trim() } : {}) }
    const remember = () => { if (name.trim()) try { localStorage.setItem('of.ws.name', name.trim()) } catch { /* indisponible */ } }
    if (write) {
      // L62 : le post-it apparaît au mur et le champ se vide aussitôt ; en cas de refus, le texte revient dans le champ (rien n'est perdu)
      const id = tmpId('n'), now = new Date().toISOString()
      const note: Note = { id, session_id: session.id, phase: board?.phase ?? session.phase, nature, text: v, x: body.x, y: body.y, group_id: null, status: 'wall',
        author: { kind: 'human', login: user ?? null, name: name.trim() }, result: null, created_at: now, updated_at: now }
      setText(''); remember()
      const r = await write('note:' + id, bp.upsertNote(note), async () => { const r = await wapi.addNote(pid, body); bindId(id, r.id); return r }, false, n => bp.upsertNote(n))
      if (r) toast(t('wb.posted')); else setText(cur => cur || v)
      return
    }
    setBusy(true)
    try {
      await wapi.addNote(pid, body)
      remember()
      setText(''); toast(t('wb.posted')); await reload()
    } catch (err) { toast(errText(err), { ms: 6000 }) } finally { setBusy(false) }
  }
  return (
    <form className={'wb-compose' + (compact ? ' compact' : '')} onSubmit={submit} data-testid="wb-compose">
      <div className="wb-natpick" role="radiogroup" aria-label={t('wb.natureLabel')}>
        {NATURES.map(n => <button key={n} type="button" role="radio" aria-checked={nature === n} className={'n-' + n} onClick={() => setNature(n)} data-testid={'wb-nat-' + n}>
          <Icon name={NATURE_ICON[n]} /><span>{t('wb.nature.' + n)}</span></button>)}
      </div>
      <label className="f"><span className="sr">{t('wb.textLabel')}</span>
        <textarea value={text} onChange={e => setText(e.target.value.slice(0, NOTE_MAX))} maxLength={NOTE_MAX} rows={compact ? 2 : 3} placeholder={t('wb.ph.' + nature)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(e as unknown as FormEvent) }} data-testid="wb-text" /></label>
      <div className="row wb-cnt"><span className="muted">{t('wb.hint.' + nature)}</span><span className="grow" /><span aria-live="polite">{text.length} / {NOTE_MAX}</span></div>
      {!compact && <label className="f"><span>{t('ws.p.firstName')}</span><input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={60} autoComplete="given-name" data-testid="wb-name" /></label>}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn primary" type="submit" disabled={busy || !text.trim()} data-testid="wb-post"><Icon name="note-sticky" />{t('wb.post')}</button>
        <small className="muted">{t('wb.postHint')}</small>
      </div>
    </form>
  )
}

/** Le mur en liste (L58, téléphone) : un groupe = une carte, ses post-it en tuiles ; toucher un post-it pose ou retire une gommette. */
function WallList({ notes, groups, tallies, myDots, onDot, disputed, saving }: { notes: Note[]; groups: Group[]; tallies: Record<string, number>; myDots: Set<string>; onDot: (n: Note) => void; disputed?: Set<string>; saving?: Set<string> }) {
  const { t } = useI18n()
  const loose = notes.filter(n => !n.group_id || !groups.some(g => g.id === n.group_id))
  const tiles = (ns: Note[]) => <div className="wb-ltiles">{ns.map(n => <Sticky key={n.id} note={n} dots={tallies[n.id] ?? 0} mine={myDots.has(n.id)} disputed={disputed?.has(n.id)} saving={saving?.has('note:' + n.id)} className="tile"
    onClick={() => onDot(n)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDot(n) } }} />)}</div>
  return (
    <div className="wb-list" data-testid="wb-list">
      {groups.map(g => { const ns = notes.filter(n => n.group_id === g.id); return (
        <section key={g.id} className={'wb-lgrp' + (g.result ? ' term' : '')} aria-label={t('wb.groupLabel', { name: g.name, n: ns.length }) + (disputed?.has(g.id) ? ' · ' + t('ne.label') : '')}>
          <h3>{disputed?.has(g.id) && <NeMark inline />}{g.name}<span className="n">{ns.length}</span>{g.result?.kind === 'term' && <span className="wb-termchip"><Icon name="book" />{t('wb.inGlossary')}</span>}</h3>
          {ns.length ? tiles(ns) : <p className="muted">{t('wb.dropHere')}</p>}
        </section>) })}
      {loose.length > 0 && <section className="wb-lgrp loose" aria-label={t('wb.loose')}><h3>{t('wb.loose')}<span className="n">{loose.length}</span></h3>{tiles(loose)}</section>}
      {!notes.length && <div className="wb-empty">{t('wb.empty')}</div>}
    </div>
  )
}

// ---- mur du BA (maquette 1) ----------------------------------------------------------------------------------------------
export function BaBoard({ pid, view, session, rev, scribe, act, aside }: {
  pid: string; view: WorkshopView; session: Session; rev: number; scribe: boolean; act: Act; aside: ReactNode
}) {
  const { t } = useI18n()
  const fail = useCallback((e: unknown) => act(() => Promise.reject(e)), [act])   // toast traduit, main perdue → siège, relecture (act)
  const { board, err: boardErr, load: reloadBoard, write, saving } = useBoard(pid, session.id, rev, fail)
  const [sel, setSel] = useState<Set<string>>(() => new Set())
  const [pick, setPick] = useState<{ from: CardEnd | null } | null>(null)   // « Relier à… » (L58 : liens entre cartes)
  // trait → relation refusé : cartes à transformer d'abord en termes (409 link_ends_not_terms, `pending`)
  const [toTerms, setToTerms] = useState<{ link: string; cards: { kind: CardKind; id: string; text: string }[] } | null>(null)
  const { user } = useAuth()
  const [prov, setProv] = useState<string | null>(null)
  const [filter, setFilter] = useState<Nature | null>(null)
  const [multi, setMulti] = useState(false)   // L58 : sélection multiple au doigt (sans Ctrl ni Maj)
  const [askNode, ask] = useAsk()
  if (!board) return <div className="ws-work-board"><FetchNote err={boardErr} has={false} retry={() => void reloadBoard()} />{aside}</div>
  const notes = filter ? board.notes.filter(n => n.nature === filter) : board.notes
  const counts = Object.fromEntries(NATURES.map(n => [n, board.notes.filter(x => x.nature === n).length])) as Record<Nature, number>
  const one = sel.size === 1 ? board.notes.find(n => sel.has(n.id)) ?? null : null
  const toggleSel = (n: Note, multi: boolean) => setSel(s => { const x = new Set(multi ? s : []); if (s.has(n.id) && (multi || s.size === 1)) x.delete(n.id); else x.add(n.id); return x })
  const moveBy = (n: Note, dx: number, dy: number) => { if (!n.group_id && !isTmp(n.id)) { const x = Math.round(n.x + dx), y = Math.round(n.y + dy); void write('note:' + n.id, bp.moveNote(n.id, x, y), () => wapi.updateNote(pid, n.id, { x, y })) } }
  const onKey = (n: Note, e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 96 : 24
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSel(n, e.ctrlKey || e.metaKey || e.shiftKey) }
    else if (scribe && e.key.startsWith('Arrow')) { e.preventDefault(); moveBy(n, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0) }
    else if (e.key === 'Escape') setSel(new Set())
  }
  const drop = (n: Note, x: number, y: number, into: Group | null) => {
    if (into && into.id !== n.group_id) return void write('note:' + n.id, bp.setNoteGroup(n.id, into.id), () => wapi.updateNote(pid, n.id, { group_id: into.id }))
    if (into && into.id === n.group_id) return
    void write('note:' + n.id, bp.moveNote(n.id, x, y, n.group_id ? null : undefined), () => wapi.updateNote(pid, n.id, n.group_id ? { group_id: null, x, y } : { x, y }))
  }
  const newGroup = async () => {
    const name = (await ask({ message: t('wb.groupNameQ'), input: true, max: view.limits.text?.group_name ?? 120 }))?.trim(); if (!name) return
    const lay = layoutBoard(board.notes, board.groups)
    const ids = [...sel]
    const s = groupSize(ids.length)
    const spot = freeSpot([...lay.groups, ...lay.notes.filter(l => !sel.has(l.note.id))], s.w, s.h, Math.max(900, lay.width), 24, 48)   // de la place pour les traits
    const gx = Math.round(spot.x + lay.ox), gy = Math.round(spot.y + lay.oy), gid = tmpId('g')
    const tmp: Group = { id: gid, session_id: session.id, phase: board.phase, name, x: gx, y: gy, result: null }
    setSel(new Set())
    void write('group:' + gid, bp.upsertGroup(tmp, ids), async () => { const r = await wapi.addGroup(pid, { session_id: session.id, name, x: gx, y: gy, ...(ids.length ? { note_ids: ids } : {}) }); bindId(gid, r.id); return r }, false, g => bp.upsertGroup(g, ids))
  }
  const termOf = (g: Group) => (g.result?.kind === 'term' ? view.glossary.find(x => x.id === g.result!.id) : undefined)
  const groupHead = (g: Group, count: number) => {
    const tm = termOf(g)
    return <>
      {tm ? <button type="button" className="wb-termchip" onClick={() => setProv(prov === g.id ? null : g.id)} aria-expanded={prov === g.id} title={t('ws.statusHelp.' + tm.status)} data-testid="wb-term-chip">
        <Icon name="book" />{t('wb.term')} · {t('ws.status.' + tm.status)}</button>
        : <button type="button" className="btn sm" disabled={!scribe || !count} onClick={() => void groupToTermNow(g)} data-testid="wb-to-term"><Icon name="book" />{t('wb.toTerm')}</button>}
      {(board.dots.tallies[g.id] ?? 0) > 0 && <span className="wb-gdots" title={t('wb.nDots', { n: board.dots.tallies[g.id] })}><i />{board.dots.tallies[g.id]}</span>}
      <button type="button" className="btn ghost sm iconly" disabled={!scribe} aria-label={t('wb.renameGroup', { name: g.name })} title={t('wb.renameGroup', { name: g.name })}
        onClick={() => void ask({ message: t('wb.groupNameQ'), input: true, value: g.name, max: view.limits.text?.group_name ?? 120 }).then(v => { const n = v?.trim(); if (n && n !== g.name) void write('group:' + g.id, bp.renameGroup(g.id, n), () => wapi.updateGroup(pid, g.id, { name: n })) })}><Icon name="pen" /></button>
      <button type="button" className="btn ghost sm iconly" disabled={!scribe} aria-label={t('wb.deleteGroup', { name: g.name })} title={t('wb.deleteGroup', { name: g.name })}
        onClick={() => void ask({ message: t('wb.deleteGroupQ', { name: g.name }), ok: t('common.delete'), danger: true }).then(v => { if (v) void write('group:' + g.id, bp.removeGroup(g.id), () => wapi.deleteGroup(pid, g.id), false) })}><Icon name="xmark" /></button>
      {prov === g.id && tm && <Provenance term={tm} close={() => setProv(null)} />}
    </>
  }
  /** L63 : promotion d'un groupe en terme, vue tout de suite (puce « dans le glossaire » + terme au glossaire) ; refus : tout revient, message traduit. */
  const groupToTermNow = async (g: Group): Promise<boolean> => {
    const tmp = vp.newTmpId('t'), at = new Date().toISOString()
    const tmpTerm = vp.tmpTerm(tmp, g.name, session.id, { sources: [{ kind: 'group', id: g.id, text: g.name, author: '' }] })
    let failed = false
    const ok = await act(async () => {
      const r = await write('group:' + g.id, bp.setGroupResult(g.id, { kind: 'term', id: tmp, at }), () => wapi.groupToTerm(pid, g.id), false, (x: { term: Term; group: Group }) => bp.setGroupResult(g.id, x.group.result))
      if (r === null) { failed = true; throw new Superseded() }   // refus déjà annoncé par `write` ; le correctif du glossaire part aussi
      return r
    }, t('wb.termMade', { name: g.name }), { patch: vp.upsertTerm(tmpTerm), key: 'term:' + tmp, last: false, reconcile: (x: { term: Term }) => vp.upsertTerm(x.term) })
    return ok && !failed
  }
  /** L63 : un trait entre deux termes devient une relation candidate tout de suite ; si une extrémité n'est pas encore un terme, le serveur répond 409 et la liste « à transformer d'abord » s'ouvre (parcours d'avant). */
  const toRelation = async (l: Link) => {
    const end = (id: string) => board.notes.find(n => n.id === id)?.result ?? board.groups.find(g => g.id === id)?.result
    const ra = end(l.source), rb = end(l.target)
    if (ra?.kind === 'term' && rb?.kind === 'term' && !isTmp(ra.id) && !isTmp(rb.id) && !isTmp(l.id)) {
      const tmp = vp.newTmpId('t'), at = new Date().toISOString()
      const tmpTerm = vp.tmpTerm(tmp, l.label, session.id, { candidate: { kind: 'relation', domain_term: ra.id, range_term: rb.id }, sources: [{ kind: 'link', id: l.id, text: l.label, author: '' }] })
      await act(async () => {
        const r = await write('link:' + l.id, bp.setLinkResult(l.id, { kind: 'term', id: tmp, at }), () => wapi.linkToRelation(pid, rid(l.id)), false, (x: { link: Link }) => bp.setLinkResult(l.id, x.link.result))
        if (r === null) throw new Superseded()
        setToTerms(null); return r
      }, t('wb.candidateMade'), { patch: vp.upsertTerm(tmpTerm), key: 'term:' + tmp, last: false, reconcile: (x: { term: Term }) => vp.upsertTerm(x.term) })
      return
    }
    try { await wapi.linkToRelation(pid, l.id); setToTerms(null); await act(async () => {}, t('wb.candidateMade')) }
    catch (e) {
      const body = (e instanceof WorkshopError ? e.body : null) as { pending?: { kind: CardKind; id: string; text: string }[] } | null
      if (e instanceof WorkshopError && e.code === 'link_ends_not_terms' && body?.pending?.length) setToTerms({ link: l.id, cards: body.pending })
      else await act(() => Promise.reject(e))
    }
  }
  const cardToTerm = async (c: { kind: CardKind; id: string; text: string }) => {
    const grp = c.kind === 'group' ? board.groups.find(g => g.id === c.id) : undefined
    const ok = grp ? await groupToTermNow(grp) : await act(() => (c.kind === 'group' ? wapi.groupToTerm(pid, c.id) : wapi.noteToItem(pid, c.id, 'term')), t('wb.termMade', { name: c.text }))
    if (!ok || !toTerms) return
    const cards = toTerms.cards.filter(x => x.id !== c.id)
    if (cards.length) { setToTerms({ ...toTerms, cards }); return }
    setToTerms(null)
    const l = board.links.find(x => x.id === toTerms.link)
    if (l) await toRelation(l)   // les deux extrémités sont des termes : la relation candidate se crée aussitôt
  }
  const linkOps: LinkOps = {
    create: makeCreateLink(write, pid, session.id, user ?? null),
    rename: async (l, label) => { await write('link:' + l.id, bp.labelLink(l.id, label), () => wapi.updateLink(pid, rid(l.id), { label })) },
    remove: async l => { await write('link:' + l.id, bp.removeLink(l.id), () => wapi.deleteLink(pid, rid(l.id)), false) },
    reverse: async l => { await write('link:' + l.id, bp.setLinkEnds(l.id, l.target, l.source, l.target_kind, l.source_kind), () => wapi.updateLink(pid, rid(l.id), { reverse: true }), false) },
    canEdit: l => scribe || (!!user && l.created_by === user),
    badge: l => { const tm = l.result?.kind === 'term' ? view.glossary.find(x => x.id === l.result!.id) : undefined
      return tm ? <span className="wb-cand" title={t('wb.candidateTitle')}><Icon name="arrow-right-long" />{tm.promoted && tm.promotion_state === 'active' ? t('wb.inModel') : t('wb.candidate')}</span> : null },
    extra: l => {
      const tm = l.result?.kind === 'term' ? view.glossary.find(x => x.id === l.result!.id) : undefined
      return <>
        {!tm && <button type="button" className="btn sm" disabled={!scribe || !l.label} onMouseDown={e => e.preventDefault()} onClick={() => void toRelation(l)} data-testid="wb-to-relation">{t('wb.toRelation')}</button>}
        {tm?.candidate && !(tm.promoted && tm.promotion_state === 'active') && <button type="button" className="btn sm" disabled={!scribe} onMouseDown={e => e.preventDefault()} onClick={() => void act(() => wapi.promoteCandidate(pid, tm.id), t('wb.promotedRel'), { patch: vp.setTermFields(tm.id, { promoted: { kind: 'relation', iri: '', at: new Date().toISOString() }, promotion_state: 'active' }), key: 'term:' + tm.id + ':promote', last: false })}>{t('wb.promoteRel')}</button>}
      </>
    },
  }
  return (
    <div className="ws-work-board">
      {askNode}
      <section className="card wb-wall" aria-labelledby="wb-h" data-testid="wb-wall">
        <FetchNote err={boardErr} has retry={() => void reloadBoard()} />
        <div className="wb-tools">
          <h2 id="wb-h">{t('wb.wall')}</h2>
          <div className="wb-nats" role="group" aria-label={t('wb.filterLabel')}>
            {NATURES.map(n => <button key={n} type="button" className={'wb-nat n-' + n} aria-pressed={filter === n} onClick={() => setFilter(filter === n ? null : n)}>
              <span className="sw"><Icon name={NATURE_ICON[n]} /></span>{t('wb.nature.' + n)} <b>{counts[n]}</b></button>)}
          </div>
          <span className="sepv" />
          <button type="button" className="btn sm" aria-pressed={multi} onClick={() => setMulti(m => !m)} title={t('wb.multiTitle')} data-testid="wb-multi"><Icon name="object-ungroup" />{t('wb.multi')}</button>
          <button type="button" className="btn sm" disabled={!scribe} onClick={() => void newGroup()} data-testid="wb-new-group"><Icon name="object-group" />{sel.size ? t('wb.groupSel', { n: sel.size }) : t('wb.newGroup')}</button>
          <button type="button" className="btn sm" aria-pressed={!!pick} disabled={board.notes.length + board.groups.length < 2} onClick={() => setPick(pick ? null : { from: one ? { kind: 'note', id: one.id } : null })} data-testid="wb-link-mode"><Icon name="link" />{t('wb.drawLink')}</button>
          <span className="grow" />
          <span className="muted wb-dotsinfo">{t('wb.dotsInfo', { n: board.dots.per_person, used: Object.values(board.dots.tallies).reduce((a, b) => a + b, 0) })}</span>
        </div>
        {toTerms && <div className="wb-hintbar wb-toterms" role="status" data-testid="wb-to-terms">
          <span>{t('wb.toTermsFirst')}</span>
          {toTerms.cards.map(c => <button key={c.id} type="button" className="btn sm" disabled={!scribe} onClick={() => void cardToTerm(c)} data-testid="wb-card-to-term"><Icon name="book" />{t('wb.cardToTerm', { name: c.text })}</button>)}
          <button type="button" className="btn sm ghost" onClick={() => setToTerms(null)}>{t('common.close')}</button>
        </div>}
        <Wall notes={notes} groups={board.groups} links={board.links} tallies={board.dots.tallies} glossary={view.glossary} showAuthors
          selected={sel} canDrag={n => scribe && !isTmp(n.id)} canDragGroup={scribe} onNoteDrop={drop} saving={saving}
          onGroupDrop={(g, x, y) => { if (!isTmp(g.id)) void write('group:' + g.id, bp.moveGroup(g.id, x, y), () => wapi.updateGroup(pid, g.id, { x, y })) }}
          onNoteClick={(n, m) => toggleSel(n, m || multi)} onNoteKey={onKey} groupHead={groupHead} links_={linkOps}
          pick={pick} setPick={setPick} raised={prov}
          footer={<PendingBin pid={pid} board={board} scribe={scribe} act={act} write={write} />} />
      </section>
      <div className="ws-col wb-side">
        {one && <NoteActions pid={pid} note={one} board={board} scribe={scribe} act={act} write={write} session={session} clear={() => setSel(new Set())} linkFrom={() => { setPick({ from: { kind: 'note', id: one.id } }); setSel(new Set()) }} />}
        <Room session={session} notes={board.notes} />
        {aside}
        <details className="card wb-bacompose" data-testid="wb-ba-compose">
          <summary><Icon name="note-sticky" />{t('wb.write')}</summary>
          <div className="bd"><Composer pid={pid} session={session} board={board} reload={async () => { await act(async () => {}) }} write={write} compact /></div>
        </details>
      </div>
    </div>
  )
}

/** Bac des arrivées : post-it de Krakie en attente de l'accord du scribe (D-L58-01), au poste du BA seulement. */
function PendingBin({ pid, board, scribe, act, write }: { pid: string; board: BoardView; scribe: boolean; act: Act; write: BoardWrite }) {
  const { t } = useI18n()
  const toast = useToast()
  if (!board.pending.length) return null
  return (
    <div className="wb-tray" data-testid="wb-pending" aria-label={t('wb.trayLabel')}>
      <b><Icon name="inbox" />{t('wb.tray')}</b>
      <div className="wb-tray-notes">
        {board.pending.map(n => (
          <div key={n.id} className="wb-tray-item">
            <Sticky note={n} pending style={{ width: NOTE_W, height: NOTE_H }} />
            <div className="acts">
              <button type="button" className="btn sm ok" disabled={!scribe} onClick={() => {
                // au mur, à la première place libre (le serveur garde la position proposée sinon)
                const lay = layoutBoard(board.notes, board.groups)
                const spot = freeSpot([...lay.groups, ...lay.notes], NOTE_W, NOTE_H, Math.max(900, lay.width))
                const x = Math.round(spot.x + lay.ox), y = Math.round(spot.y + lay.oy)
                void write('note:' + n.id, bp.acceptPending(n, x, y), () => wapi.acceptNote(pid, n.id, { x, y }), false).then(r => { if (r) toast(t('wb.accepted')) })
              }} data-testid="wb-accept"><Icon name="check" />{t('wb.toWall')}</button>
              <button type="button" className="btn sm no" disabled={!scribe} onClick={() => void write('note:' + n.id, bp.dropPending(n.id), () => wapi.rejectNote(pid, n.id), false)} data-testid="wb-reject"><Icon name="xmark" />{t('ws.reject')}</button>
            </div>
          </div>))}
      </div>
    </div>
  )
}

/** Actions sur le post-it choisi (équivalent clavier du glisser-déposer) : groupe, passage à l'atelier, gommette, suppression. */
function NoteActions({ pid, note, board, scribe, act, write, session, clear, linkFrom }: { pid: string; note: Note; board: BoardView; scribe: boolean; act: Act; write: BoardWrite; session: Session; clear: () => void; linkFrom: () => void }) {
  const { t } = useI18n()
  const [askNode, ask] = useAsk()
  const mine = myDotOn(board.dots.mine, note.id, board.phase)
  return (
    <section className="card wb-sel" aria-labelledby="wb-sel-h" data-testid="wb-note-actions">
      <div className="hd"><h2 id="wb-sel-h">{t('wb.selected')}</h2><span className="grow" /><button type="button" className="btn ghost sm iconly" aria-label={t('common.close')} onClick={clear}><Icon name="xmark" /></button></div>
      <div className="bd">
        <p className="wb-sel-tx"><span className={'sw n-' + note.nature}><Icon name={NATURE_ICON[note.nature]} /></span>{note.text}</p>
        <small className="muted">{note.author.kind === 'krakie' ? (note.ai_role ? t('kk.aiSigned') : t('wb.byKrakie')) : note.author.name ? t('wb.by', { who: note.author.name }) : t('wb.byAnon')}{note.result ? ' · ' + t('wb.became.' + note.result.kind) : ''}</small>
        <label className="f"><span>{t('wb.putInGroup')}</span>
          <select value={note.group_id ?? ''} disabled={!scribe} onChange={e => { const g = e.target.value || null; void write('note:' + note.id, bp.setNoteGroup(note.id, g), () => wapi.updateNote(pid, note.id, { group_id: g })) }} data-testid="wb-put-group">
            <option value="">{t('wb.noGroup')}</option>{board.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <label className="f"><span>{t('wb.natureLabel')}</span>
          <select value={note.nature} disabled={!scribe} onChange={e => { const nat = e.target.value as Nature; void write('note:' + note.id, bp.setNoteNature(note.id, nat), () => wapi.updateNote(pid, note.id, { nature: nat })) }}>
            {NATURES.map(n => <option key={n} value={n}>{t('wb.nature.' + n)}</option>)}</select></label>
        {!note.result && <div className="wb-toitem" role="group" aria-label={t('wb.toItemLabel')}>
          <span>{t('wb.toItemLabel')}</span>
          {(['term', 'question', 'open_point', 'rule'] as const).map(k => <button key={k} type="button" className="btn sm" disabled={!scribe} onClick={() => void act(() => wapi.noteToItem(pid, note.id, k), t('wb.madeItem.' + k))} data-testid={'wb-to-' + k}>{t('wb.as.' + k)}</button>)}
        </div>}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {mine ? <button type="button" className="btn sm" onClick={() => void toggleDot(write, pid, session.id, board, { kind: 'note', id: note.id })}><Icon name="circle-minus" />{t('wb.undot')}</button>
            : <button type="button" className="btn sm" disabled={board.dots.remaining <= 0} onClick={() => void toggleDot(write, pid, session.id, board, { kind: 'note', id: note.id })}><Icon name="circle" />{t('wb.dot')}</button>}
          <span className="grow" />
          <button type="button" className="btn sm" onClick={linkFrom} data-testid="wb-link-from"><Icon name="arrow-right-long" />{t('wb.linkTo')}</button>
          <button type="button" className="btn sm ghost danger" disabled={!scribe} onClick={() => void ask({ message: t('wb.deleteNoteQ'), ok: t('common.delete'), danger: true }).then(v => { if (v) { void write('note:' + note.id, bp.removeNote(note.id), () => wapi.deleteNote(pid, note.id), false); clear() } })}><Icon name="trash" />{t('common.delete')}</button>
        </div>
        <small className="muted">{t('wb.keysHint')}</small>
      </div>
      {askNode}
    </section>
  )
}

/** « D'où vient ce terme ? » : post-it, groupes et traits d'origine, avec leur auteur (« Krakie, accepté par… »). */
function Provenance({ term, close }: { term: Term; close: () => void }) {
  const { t } = useI18n()
  const src = term.sources ?? []
  const ref = useRef<HTMLDivElement>(null)
  useDialog(ref, close)   // focus, piège à focus, Échap, retour du focus au bouton « Terme » (revue devfront M7)
  return (
    <div className="wb-prov" role="dialog" aria-modal="true" aria-label={t('wb.provTitle', { term: term.term })} data-testid="wb-prov" ref={ref}>
      <div className="hd"><Icon name="diagram-project" /><b>{t('wb.provTitle', { term: term.term })}</b><span className="grow" /><button type="button" className="btn ghost sm iconly" aria-label={t('common.close')} onClick={close}><Icon name="xmark" /></button></div>
      <ul>{src.map((s, i) => <li key={i}><span>« {s.text} »<small>{s.author || t('wb.byAnon')}{s.accepted_by ? ' · ' + t('wb.acceptedBy', { who: s.accepted_by }) : ''} · {t('wb.src.' + s.kind)}</small></span></li>)}
        {!src.length && <li className="muted">{t('wb.provNone')}</li>}</ul>
      <div className="ft"><Icon name="clock-rotate-left" />{t('wb.provFoot', { who: term.origin.author || '—' })}</div>
    </div>
  )
}

// ---- mur du participant (maquette 2) --------------------------------------------------------------------------------------
export function ParticipantBoard({ pid, session, rev, reload, frozen = null, krakie = null }: { pid: string; session: Session; rev: number; reload: () => Promise<void>; frozen?: string | null; krakie?: ReactNode }) {
  const { t } = useI18n()
  const toast = useToast()
  const fail = useCallback(async (e: unknown) => { const m = errText(e); toast(m, { ms: 6000 }); alertSink.fn?.(m); await reload() }, [toast, reload])
  const { board, err: boardErr, load: reloadBoard, write, saving } = useBoard(pid, session.id, rev, fail)
  const { user } = useAuth()
  const phone = useMobile()
  const [asList, setAsList] = useState<boolean | null>(null)   // téléphone : la liste par défaut (L58)
  const list = asList ?? phone
  if (!board) return <div className="ws-work-board"><FetchNote err={boardErr} has={false} retry={() => void reloadBoard()} /></div>
  const isMine = (n: Note) => n.author.kind === 'human' && (user ? n.author.login === user : true)
  const mineDots = new Set(board.dots.mine.filter(d => d.phase === board.phase).map(d => d.target.id))
  const disputed = markerIds(board.disagreement_markers).card
  const dot = async (target: { kind: 'note' | 'group'; id: string }) => {
    if (frozen) { toast(frozen, { ms: 5000 }); return }   // L60 : séance en pause ou close, rien ne s'écrit
    const m = myDotOn(board.dots.mine, target.id, board.phase)
    if (!m && board.dots.remaining <= 0) { toast(t('wb.noDotsLeft', { n: board.dots.per_person }), { ms: 5000 }); return }
    await toggleDot(write, pid, session.id, board, target)   // L62 : la gommette apparaît tout de suite, retour arrière si le serveur refuse
  }
  const myNotes = board.notes.filter(isMine)
  const linkOps: LinkOps = {   // L58 : tout membre relie deux cartes et nomme son lien ; il ne modifie que les siens
    create: makeCreateLink(write, pid, session.id, user ?? null),
    rename: async (l, label) => { await write('link:' + l.id, bp.labelLink(l.id, label), () => wapi.updateLink(pid, rid(l.id), { label })) },
    remove: async l => { await write('link:' + l.id, bp.removeLink(l.id), () => wapi.deleteLink(pid, rid(l.id)), false) },
    reverse: async l => { await write('link:' + l.id, bp.setLinkEnds(l.id, l.target, l.source, l.target_kind, l.source_kind), () => wapi.updateLink(pid, rid(l.id), { reverse: true }), false) },
    canEdit: l => !!user && l.created_by === user,
  }
  const drop = async (n: Note, x: number, y: number) => {
    if (n.group_id || isTmp(n.id)) return   // regrouper reste au scribe
    await write('note:' + n.id, bp.moveNote(n.id, x, y), () => wapi.updateNote(pid, n.id, { x, y }))
  }
  return (
    <div className="ws-work-board wb-pboard" data-testid="wb-participant">
      <section className="card wb-wall" aria-labelledby="wb-ph">
        <FetchNote err={boardErr} has retry={() => void reloadBoard()} />
        <div className="wb-tools">
          <h2 id="wb-ph">{t('wb.wall')}</h2>
          <div className="wb-nats" aria-hidden="true">{NATURES.map(n => <span key={n} className={'wb-nat n-' + n}><span className="sw"><Icon name={NATURE_ICON[n]} /></span>{t('wb.nature.' + n)} <b>{board.notes.filter(x => x.nature === n).length}</b></span>)}</div>
          <span className="grow" /><span className="muted wb-dotsinfo"><Icon name="hand-pointer" /> {t('wb.clickToDot')}</span>
          <div className="seg wb-asw" role="group" aria-label={t('wb.display')}>
            <button type="button" aria-pressed={list} onClick={() => setAsList(true)} data-testid="wb-as-list"><Icon name="list" />{t('wb.asList')}</button>
            <button type="button" aria-pressed={!list} onClick={() => setAsList(false)} data-testid="wb-as-wall"><Icon name="note-sticky" />{t('wb.asWall')}</button>
          </div>
        </div>
        {krakie}
        {disputed.size > 0 && <div className="wb-nebar"><NeLegend /></div>}
        {list ? <WallList notes={board.notes} groups={board.groups} tallies={board.dots.tallies} myDots={mineDots} disputed={disputed} saving={saving} onDot={n => void dot({ kind: 'note', id: n.id })} />
          : <Wall notes={board.notes} groups={board.groups} links={board.links} tallies={board.dots.tallies} showAuthors myDots={mineDots} links_={frozen ? undefined : linkOps} disputed={disputed} saving={saving}
          canDrag={n => !frozen && isMine(n) && !n.group_id && !isTmp(n.id)} onNoteDrop={(n, x, y) => void drop(n, x, y)}
          onNoteClick={n => void dot({ kind: 'note', id: n.id })}
          onNoteKey={(n, e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void dot({ kind: 'note', id: n.id }) } }} />}
      </section>
      <div className="ws-col wb-side">
        <section className="card" aria-labelledby="wb-w-h">
          <div className="hd"><h2 id="wb-w-h">{t('wb.write')}</h2><span className="grow" /><span className="muted" style={{ fontSize: 12 }}>{t('wb.writeSub')}</span></div>
          <div className="bd">{frozen && <p className="notice soon ws-frozen" role="status" data-testid="ws-frozen-compose"><Icon name="circle-pause" />{frozen}</p>}
            <fieldset className="ws-fs" disabled={!!frozen}><Composer pid={pid} session={session} board={board} reload={reload} write={write} /></fieldset></div>
        </section>
        <section className="card" aria-labelledby="wb-d-h" data-testid="wb-mydots">
          <div className="hd"><h2 id="wb-d-h">{t('wb.myDots')}</h2><span className="grow" /><span className="muted" style={{ fontSize: 12 }}>{t('wb.anonOnScreen')}</span></div>
          <div className="bd wb-mydots">
            <span className="wb-dotrow" aria-label={t('wb.dotsLeft', { n: board.dots.remaining, of: board.dots.per_person })}>
              {Array.from({ length: board.dots.per_person }, (_, i) => <i key={i} className={i < board.dots.used ? 'u' : ''} />)}</span>
            <span>{board.dots.remaining ? t('wb.dotsLeft', { n: board.dots.remaining, of: board.dots.per_person }) : t('wb.dotsAllUsed')}</span>
          </div>
        </section>
        <section className="card fill" aria-labelledby="wb-m-h" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div className="hd"><h2 id="wb-m-h">{t('wb.myNotes')}</h2><span className="ws-count">{myNotes.length}</span></div>
          <div className="bd" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 6 }}>
            <ul className="wb-mine" data-testid="wb-mine">
              {myNotes.map(n => <li key={n.id}><span className={'sw n-' + n.nature} aria-hidden="true" /><span className="grow">{n.text}</span>
                <span className="st">{n.result ? <><Icon name="circle-check" />{t('wb.became.' + n.result.kind)}</> : n.group_id ? <><Icon name="object-group" />{board.groups.find(g => g.id === n.group_id)?.name}</> : <><Icon name="check" />{t('wb.onWall')}</>}</span>
                {!n.group_id && !n.result && <button type="button" disabled={!!frozen || isTmp(n.id)} className="btn ghost sm iconly" aria-label={t('wb.deleteMine', { text: n.text })} onClick={() => void write('note:' + n.id, bp.removeNote(n.id), () => wapi.deleteNote(pid, n.id), false)}><Icon name="trash" /></button>}</li>)}
              {!myNotes.length && <li className="muted">{t('wb.myNotesEmpty')}</li>}
            </ul>
          </div>
        </section>
      </div>
    </div>
  )
}
