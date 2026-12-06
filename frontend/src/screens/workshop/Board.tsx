// Tableau blanc Data Therapy (L58, maquettes 1, 2 et 5) : post-it par nature, groupes, traits, gommettes, bac « en attente »
// des post-it de Krakie (poste du BA seulement). Tout texte saisi passe par React (texte échappé), jamais de HTML injecté.
// Positions : coordonnées du serveur ; la mise en page (taille des cadres, places dans un groupe) est calculée par `layoutBoard`
// (logic.ts) et identique pour tous. Glisser-déposer aux pointer events ; équivalent clavier : flèches pour déplacer, menu du post-it.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { useI18n } from '../../i18n'
import { Icon, useToast } from '../../kit'
import { useAuth } from '../../auth/AuthGate'
import { errText } from './common'
import { freeSpot, groupSize, hitRect, layoutBoard, myDotOn, NOTE_H, NOTE_MAX, NOTE_W, type LaidGroup, type LaidNote, type Rect } from './logic'
import { NATURES, wapi, type BoardView, type Group, type Link, type Nature, type Note, type Session, type Term, type WorkshopView } from './wapi'
import { Room } from './Krakie'
import './board.css'

export type Act = (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>
export const NATURE_ICON: Record<Nature, string> = { thing: 'cube', event: 'bolt', rule: 'scale-balanced', question: 'circle-question', irritant: 'fire' }

/** Chargement du tableau de la séance ; `rev` change à chaque rechargement de l'atelier (événement du direct, écriture). */
export function useBoard(pid: string, sid: string, rev: number) {
  const [board, setBoard] = useState<BoardView | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    try { setBoard(await wapi.board(pid, sid)); setErr(null) } catch (e) { setErr(errText(e)) }
  }, [pid, sid])
  useEffect(() => { void load() }, [load, rev])
  return { board, err, load }
}

// ---- un post-it ------------------------------------------------------------------------------------------------------------
export function Sticky({ note, dots = 0, mine = false, pending = false, showAuthor = true, selected = false, className = '', onKeyDown, onPointerDown, onClick, style, extra }: {
  note: Pick<Note, 'id' | 'nature' | 'text' | 'author' | 'result'>; dots?: number; mine?: boolean; pending?: boolean; showAuthor?: boolean; selected?: boolean; className?: string
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void; onPointerDown?: (e: RPointerEvent<HTMLDivElement>) => void; onClick?: (e: React.MouseEvent<HTMLDivElement>) => void
  style?: React.CSSProperties; extra?: ReactNode
}) {
  const { t } = useI18n()
  const kk = note.author.kind === 'krakie'
  const who = kk ? t('ws.krakie') : showAuthor ? note.author.name : ''
  const label = t('wb.nature.' + note.nature) + ' : ' + note.text + (who ? ' · ' + who : '') + (dots ? ' · ' + t('wb.nDots', { n: dots }) : '') + (pending ? ' · ' + t('wb.waiting') : '')
  return (
    <div className={'wb-pi n-' + note.nature + (kk ? ' kk' : '') + (pending ? ' pending' : '') + (selected ? ' sel' : '') + (note.result ? ' done' : '') + ' ' + className}
      role="button" tabIndex={0} aria-label={label} aria-pressed={selected || undefined} data-testid="wb-note" data-note={note.id}
      onKeyDown={onKeyDown} onPointerDown={onPointerDown} onClick={onClick} style={style}>
      {pending && <span className="waiting">{t('wb.waiting')}</span>}
      <span className="nt"><Icon name={NATURE_ICON[note.nature]} />{t('wb.nature.' + note.nature)}{kk && <> · <span className="kkb">{t('wb.calc')}</span></>}</span>
      <span className="tx">{note.text}</span>
      <span className="ft">
        {who && <span className="by">{kk && <img src="/krakie/accueil.svg" alt="" />}{who}</span>}
        {note.result && <span className="res" title={t('wb.became.' + note.result.kind)}><Icon name="circle-check" /></span>}
        {dots > 0 && <span className="dots" aria-hidden="true">{Array.from({ length: Math.min(dots, 4) }, (_, i) => <i key={i} className={mine && i === 0 ? 'me' : undefined} />)}{dots}</span>}
      </span>
      {extra}
    </div>
  )
}

// ---- le mur (rendu commun : BA, participant, écran projeté) --------------------------------------------------------------
interface WallProps {
  notes: Note[]; groups: Group[]; links: Link[]; tallies: Record<string, number>
  glossary?: Term[]; showAuthors: boolean; projected?: boolean
  selected?: Set<string>; myDots?: Set<string>
  canDrag?: (n: Note) => boolean; canDragGroup?: boolean
  onNoteDrop?: (n: Note, x: number, y: number, into: Group | null) => void; onGroupDrop?: (g: Group, x: number, y: number) => void
  onNoteClick?: (n: Note, multi: boolean) => void; onNoteKey?: (n: Note, e: KeyboardEvent<HTMLDivElement>) => void
  groupHead?: (g: Group, count: number) => ReactNode; linkPill?: (l: Link) => ReactNode
  linking?: string | null; onGroupPick?: (g: Group) => void; raised?: string | null
  footer?: ReactNode
}
export function Wall(p: WallProps) {
  const { t } = useI18n()
  const lay = useMemo(() => layoutBoard(p.notes, p.groups), [p.notes, p.groups])
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ kind: 'note' | 'group'; id: string; dx: number; dy: number; x0: number; y0: number; moved: boolean } | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const dragRef = useRef(drag); dragRef.current = drag
  const linkOn = p.linking !== undefined   // null : choisir le départ ; identifiant : choisir l'arrivée
  const justDragged = useRef(false)   // le clic qui suit un glisser ne sélectionne rien
  const local = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect()
    return { x: e.clientX - r.left + ref.current!.scrollLeft, y: e.clientY - r.top + ref.current!.scrollTop }
  }
  const startNote = (n: Note, l: LaidNote<Note>) => (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !p.canDrag?.(n) || linkOn) return
    const m = local(e)
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    setDrag({ kind: 'note', id: n.id, dx: m.x - l.x, dy: m.y - l.y, x0: m.x, y0: m.y, moved: false })
  }
  const startGroup = (g: Group, l: LaidGroup<Group>) => (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !p.canDragGroup || (e.target as HTMLElement).closest('button, a, input')) return
    if (linkOn) return
    const m = local(e)
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    setDrag({ kind: 'group', id: g.id, dx: m.x - l.x, dy: m.y - l.y, x0: m.x, y0: m.y, moved: false })
  }
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current; if (!d) return
    const m = local(e)
    if (!d.moved && Math.hypot(m.x - d.x0, m.y - d.y0) < 5) return
    if (!d.moved) setDrag({ ...d, moved: true })
    setPos({ x: m.x - d.dx, y: m.y - d.dy })
    if (d.kind === 'note') { const g = hitRect(lay.groups.filter(x => x.group.id !== d.id), m.x, m.y); setOver(g ? g.group.id : null) }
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
  const center = (gid: string) => { const g = lay.groups.find(x => x.group.id === gid); return g ? { x: g.x + g.w / 2, y: g.y + g.h / 2, g } : null }
  const edge = (a: { x: number; y: number; g: LaidGroup<Group> }, b: { x: number; y: number }) => {
    // point de sortie du cadre a vers b (bord du rectangle)
    const dx = b.x - a.x, dy = b.y - a.y; const sx = a.g.w / 2 / (Math.abs(dx) || 1e-6), sy = a.g.h / 2 / (Math.abs(dy) || 1e-6); const s = Math.min(sx, sy, 1)
    return { x: a.x + dx * s, y: a.y + dy * s }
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
  return (
    <div className={'wb-board' + (linkOn ? ' linking' : '') + (p.projected ? ' projected' : '')} ref={ref}
      onPointerMove={move} onPointerUp={end} onPointerCancel={() => { setDrag(null); setPos(null); setOver(null) }} data-testid="wb-board">
      <div className="wb-canvas" style={p.projected ? { width: lay.width, height: lay.height, transform: `scale(${fit})`, transformOrigin: '0 0' } : { width: lay.width, height: lay.height }}>
        <svg className="wb-links" width={lay.width} height={lay.height} aria-hidden="true">
          <defs><marker id="wb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker></defs>
          {p.links.map(l => { const a = center(l.source), b = center(l.target); if (!a || !b) return null; const s = edge(a, b), e = edge(b, a)
            return <line key={l.id} x1={s.x} y1={s.y} x2={e.x} y2={e.y} className={l.label ? '' : 'noverb'} markerEnd="url(#wb-arrow)" /> })}
        </svg>
        {lay.groups.map(lg => {
          const g = lg.group, tm = g.result?.kind === 'term' ? term(g.result.id) : undefined
          const dragging = drag?.kind === 'group' && drag.id === g.id && drag.moved && pos
          return (
            <section key={g.id} className={'wb-grp' + (g.id === p.raised ? ' raised' : '') + (g.result ? ' term' : '') + (over === g.id ? ' drop' : '') + (p.linking === g.id ? ' picked' : '') + (linkOn ? ' pick' : '')}
              style={{ left: dragging ? pos!.x : lg.x, top: dragging ? pos!.y : lg.y, width: lg.w, height: lg.h }} aria-label={t('wb.groupLabel', { name: g.name, n: lg.count })}
              data-testid="wb-group" data-group={g.id} onClick={p.onGroupPick && linkOn ? () => p.onGroupPick!(g) : undefined}
              tabIndex={linkOn ? 0 : undefined} onKeyDown={linkOn && p.onGroupPick ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onGroupPick!(g) } } : undefined}>
              <div className="wb-grp-hd" onPointerDown={startGroup(g, lg)}>
                <h3 title={g.name}>{g.name}</h3><span className="n">{lg.count}</span><span className="grow" />
                {p.groupHead ? p.groupHead(g, lg.count) : tm ? <span className="wb-termchip"><Icon name="book" />{t('wb.inGlossary')}</span> : null}
              </div>
              {!lg.count && <div className="wb-grp-empty">{t('wb.dropHere')}</div>}
            </section>)
        })}
        {p.links.map(l => { const a = center(l.source), b = center(l.target); if (!a || !b) return null
          const s1 = edge(a, b), e1 = edge(b, a)   // milieu de l'espace entre les deux cadres
          return <div key={l.id} className={'wb-lnk' + (l.label ? '' : ' noverb') + (l.result ? ' done' : '')} style={{ left: (s1.x + e1.x) / 2, top: (s1.y + e1.y) / 2 }} data-testid="wb-link">
            {p.linkPill ? p.linkPill(l) : <em>{l.label || '?'}</em>}</div> })}
        {lay.notes.map(ln => {
          const n = ln.note
          const dragging = drag?.kind === 'note' && drag.id === n.id && drag.moved && pos
          const gdrag = drag?.kind === 'group' && drag.moved && pos && n.group_id === drag.id ? lay.groups.find(x => x.group.id === drag.id) : null
          const left = dragging ? pos!.x : gdrag ? ln.x + (pos!.x - gdrag.x) : ln.x
          const top = dragging ? pos!.y : gdrag ? ln.y + (pos!.y - gdrag.y) : ln.y
          return <Sticky key={n.id} note={n} dots={p.tallies[n.id] ?? 0} mine={p.myDots?.has(n.id)} showAuthor={p.showAuthors} selected={p.selected?.has(n.id)}
            className={'abs' + (dragging ? ' dragging' : '') + (p.canDrag?.(n) ? ' grab' : '')} style={{ left, top, width: NOTE_W, height: NOTE_H }}
            onPointerDown={startNote(n, ln)} onClick={e => {
              if (justDragged.current) return
              const g = n.group_id ? p.groups.find(x => x.id === n.group_id) : undefined
              if (linkOn && g && p.onGroupPick) p.onGroupPick(g)
              else p.onNoteClick?.(n, e.ctrlKey || e.metaKey || e.shiftKey)
            }}
            onKeyDown={e => p.onNoteKey?.(n, e)} />
        })}
        {empty && <div className="wb-empty">{p.projected ? t('wb.emptyProjected') : t('wb.empty')}</div>}
      </div>
      {p.footer}
    </div>
  )
}

// ---- écrire un post-it (participant et BA) ---------------------------------------------------------------------------------
export function Composer({ pid, session, board, reload, compact = false }: { pid: string; session: Session; board: BoardView | null; reload: () => Promise<void>; compact?: boolean }) {
  const { t } = useI18n()
  const toast = useToast()
  const [nature, setNature] = useState<Nature>('thing')
  const [text, setText] = useState('')
  const [name, setName] = useState(() => { try { return localStorage.getItem('of.ws.name') ?? '' } catch { return '' } })
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const v = text.trim(); if (!v || busy) return
    setBusy(true)
    try {
      const lay = layoutBoard(board?.notes ?? [], board?.groups ?? [])
      const taken: Rect[] = [...lay.groups, ...lay.notes]
      const spot = freeSpot(taken, NOTE_W, NOTE_H, Math.max(900, lay.width))
      await wapi.addNote(pid, { session_id: session.id, nature, text: v, x: Math.round(spot.x + lay.ox), y: Math.round(spot.y + lay.oy), ...(name.trim() ? { name: name.trim() } : {}) })
      if (name.trim()) try { localStorage.setItem('of.ws.name', name.trim()) } catch { /* indisponible */ }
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

// ---- mur du BA (maquette 1) ----------------------------------------------------------------------------------------------
export function BaBoard({ pid, view, session, rev, scribe, act, aside }: {
  pid: string; view: WorkshopView; session: Session; rev: number; scribe: boolean; act: Act; aside: ReactNode
}) {
  const { t } = useI18n()
  const { board } = useBoard(pid, session.id, rev)
  const [sel, setSel] = useState<Set<string>>(() => new Set())
  const [linking, setLinking] = useState<string | null | undefined>(undefined)   // undefined : mode éteint ; null : choisir le départ
  const [prov, setProv] = useState<string | null>(null)
  const [openLink, setOpenLink] = useState<string | null>(null)
  const [filter, setFilter] = useState<Nature | null>(null)
  if (!board) return <div className="ws-work-board"><div className="card muted" style={{ padding: 16 }} role="status">{t('common.loading')}</div>{aside}</div>
  const notes = filter ? board.notes.filter(n => n.nature === filter) : board.notes
  const counts = Object.fromEntries(NATURES.map(n => [n, board.notes.filter(x => x.nature === n).length])) as Record<Nature, number>
  const one = sel.size === 1 ? board.notes.find(n => sel.has(n.id)) ?? null : null
  const toggleSel = (n: Note, multi: boolean) => setSel(s => { const x = new Set(multi ? s : []); if (s.has(n.id) && (multi || s.size === 1)) x.delete(n.id); else x.add(n.id); return x })
  const moveBy = (n: Note, dx: number, dy: number) => { if (!n.group_id) void act(() => wapi.updateNote(pid, n.id, { x: Math.round(n.x + dx), y: Math.round(n.y + dy) })) }
  const onKey = (n: Note, e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 96 : 24
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSel(n, e.ctrlKey || e.metaKey || e.shiftKey) }
    else if (scribe && e.key.startsWith('Arrow')) { e.preventDefault(); moveBy(n, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0) }
    else if (e.key === 'Escape') setSel(new Set())
  }
  const drop = (n: Note, x: number, y: number, into: Group | null) => {
    if (into && into.id !== n.group_id) return void act(() => wapi.updateNote(pid, n.id, { group_id: into.id }))
    if (into && into.id === n.group_id) return
    void act(() => wapi.updateNote(pid, n.id, n.group_id ? { group_id: null, x, y } : { x, y }))
  }
  const newGroup = async () => {
    const name = prompt(t('wb.groupNameQ'))?.trim(); if (!name) return
    const lay = layoutBoard(board.notes, board.groups)
    const ids = [...sel]
    const s = groupSize(ids.length)
    const spot = freeSpot([...lay.groups, ...lay.notes.filter(l => !sel.has(l.note.id))], s.w, s.h, Math.max(900, lay.width), 24, 48)   // de la place pour les traits
    if (await act(() => wapi.addGroup(pid, { session_id: session.id, name, x: Math.round(spot.x + lay.ox), y: Math.round(spot.y + lay.oy), ...(ids.length ? { note_ids: ids } : {}) }))) setSel(new Set())
  }
  const pick = (g: Group) => {
    if (linking === null) { setLinking(g.id); return }
    if (!linking || linking === g.id) { setLinking(null); return }
    const label = prompt(t('wb.linkVerbQ'))
    if (label === null) { setLinking(undefined); return }
    void act(() => wapi.addLink(pid, { session_id: session.id, source: linking, target: g.id, label: label.trim() }))
    setLinking(undefined)
  }
  const termOf = (g: Group) => (g.result?.kind === 'term' ? view.glossary.find(x => x.id === g.result!.id) : undefined)
  const groupHead = (g: Group, count: number) => {
    const tm = termOf(g)
    return <>
      {tm ? <button type="button" className="wb-termchip" onClick={() => setProv(prov === g.id ? null : g.id)} aria-expanded={prov === g.id} data-testid="wb-term-chip">
        <Icon name="book" />{t('wb.term')} · {t('ws.status.' + tm.status)}</button>
        : <button type="button" className="btn sm" disabled={!scribe || !count} onClick={() => void act(() => wapi.groupToTerm(pid, g.id), t('wb.termMade', { name: g.name }))} data-testid="wb-to-term"><Icon name="book" />{t('wb.toTerm')}</button>}
      {(board.dots.tallies[g.id] ?? 0) > 0 && <span className="wb-gdots" title={t('wb.nDots', { n: board.dots.tallies[g.id] })}><i />{board.dots.tallies[g.id]}</span>}
      <button type="button" className="btn ghost sm iconly" disabled={!scribe} aria-label={t('wb.renameGroup', { name: g.name })} title={t('wb.renameGroup', { name: g.name })}
        onClick={() => { const v = prompt(t('wb.groupNameQ'), g.name)?.trim(); if (v && v !== g.name) void act(() => wapi.updateGroup(pid, g.id, { name: v })) }}><Icon name="pen" /></button>
      <button type="button" className="btn ghost sm iconly" disabled={!scribe} aria-label={t('wb.deleteGroup', { name: g.name })} title={t('wb.deleteGroup', { name: g.name })}
        onClick={() => { if (confirm(t('wb.deleteGroupQ', { name: g.name }))) void act(() => wapi.deleteGroup(pid, g.id)) }}><Icon name="xmark" /></button>
      {prov === g.id && tm && <Provenance term={tm} close={() => setProv(null)} />}
    </>
  }
  const linkPill = (l: Link) => {
    const tm = l.result?.kind === 'term' ? view.glossary.find(x => x.id === l.result!.id) : undefined
    const open = openLink === l.id
    return <>
      <button type="button" className="wb-lnk-lbl" aria-expanded={open} onClick={() => setOpenLink(open ? null : l.id)} data-testid="wb-link-label"><em>{l.label || '?'}</em>
        {tm && <span className="wb-cand" title={t('wb.candidateTitle')}><Icon name="arrow-right-long" />{tm.promoted && tm.promotion_state === 'active' ? t('wb.inModel') : t('wb.candidate')}</span>}</button>
      {open && <span className="wb-lnk-acts">{linkActs(l, tm)}</span>}
    </>
  }
  const linkActs = (l: Link, tm: Term | undefined) => {
    return <>
      {!l.label && <small className="wb-noverb" title={t('wb.noVerbTitle')}>{t('wb.noVerb')}</small>}
      {!tm && <button type="button" className="btn sm" disabled={!scribe} onClick={() => void act(() => wapi.linkToRelation(pid, l.id), t('wb.candidateMade'))} data-testid="wb-to-relation">{t('wb.toRelation')}</button>}
      {tm?.candidate && !(tm.promoted && tm.promotion_state === 'active') && <button type="button" className="btn sm" disabled={!scribe} onClick={() => void act(() => wapi.promoteCandidate(pid, tm.id), t('wb.promotedRel'))}>{t('wb.promoteRel')}</button>}
      <button type="button" className="btn ghost sm iconly" disabled={!scribe} aria-label={t('wb.renameLink')} title={t('wb.renameLink')}
        onClick={() => { const v = prompt(t('wb.linkVerbQ'), l.label); if (v !== null && v.trim() !== l.label) void act(() => wapi.updateLink(pid, l.id, { label: v.trim() })) }}><Icon name="pen" /></button>
      <button type="button" className="btn ghost sm iconly" disabled={!scribe} aria-label={t('wb.deleteLink')} title={t('wb.deleteLink')} onClick={() => void act(() => wapi.deleteLink(pid, l.id))}><Icon name="xmark" /></button>
    </>
  }
  return (
    <div className="ws-work-board">
      <section className="card wb-wall" aria-labelledby="wb-h" data-testid="wb-wall">
        <div className="wb-tools">
          <h2 id="wb-h">{t('wb.wall')}</h2>
          <div className="wb-nats" role="group" aria-label={t('wb.filterLabel')}>
            {NATURES.map(n => <button key={n} type="button" className={'wb-nat n-' + n} aria-pressed={filter === n} onClick={() => setFilter(filter === n ? null : n)}>
              <span className="sw"><Icon name={NATURE_ICON[n]} /></span>{t('wb.nature.' + n)} <b>{counts[n]}</b></button>)}
          </div>
          <span className="sepv" />
          <button type="button" className="btn sm" disabled={!scribe} onClick={() => void newGroup()} data-testid="wb-new-group"><Icon name="object-group" />{sel.size ? t('wb.groupSel', { n: sel.size }) : t('wb.newGroup')}</button>
          <button type="button" className="btn sm" aria-pressed={linking !== undefined} disabled={!scribe || board.groups.length < 2} onClick={() => setLinking(linking === undefined ? null : undefined)} data-testid="wb-link-mode"><Icon name="link" />{t('wb.drawLink')}</button>
          <span className="grow" />
          <span className="muted wb-dotsinfo">{t('wb.dotsInfo', { n: board.dots.per_person, used: Object.values(board.dots.tallies).reduce((a, b) => a + b, 0) })}</span>
        </div>
        {linking !== undefined && <div className="wb-hintbar" role="status">{linking === null ? t('wb.linkPickA') : t('wb.linkPickB')}<button type="button" className="btn sm ghost" onClick={() => setLinking(undefined)}>{t('common.cancel')}</button></div>}
        <Wall notes={notes} groups={board.groups} links={board.links} tallies={board.dots.tallies} glossary={view.glossary} showAuthors
          selected={sel} canDrag={() => scribe} canDragGroup={scribe} onNoteDrop={drop}
          onGroupDrop={(g, x, y) => void act(() => wapi.updateGroup(pid, g.id, { x, y }))}
          onNoteClick={(n, multi) => toggleSel(n, multi)} onNoteKey={onKey} groupHead={groupHead} linkPill={linkPill}
          linking={linking} onGroupPick={pick} raised={prov}
          footer={<PendingBin pid={pid} board={board} scribe={scribe} act={act} />} />
      </section>
      <div className="ws-col wb-side">
        {one && <NoteActions pid={pid} note={one} board={board} scribe={scribe} act={act} session={session} clear={() => setSel(new Set())} />}
        <Room session={session} notes={board.notes} />
        {aside}
        <details className="card wb-bacompose" data-testid="wb-ba-compose">
          <summary><Icon name="note-sticky" />{t('wb.write')}</summary>
          <div className="bd"><Composer pid={pid} session={session} board={board} reload={async () => { await act(async () => {}) }} compact /></div>
        </details>
      </div>
    </div>
  )
}

/** Bac des arrivées : post-it de Krakie en attente de l'accord du scribe (D-L58-01), au poste du BA seulement. */
function PendingBin({ pid, board, scribe, act }: { pid: string; board: BoardView; scribe: boolean; act: Act }) {
  const { t } = useI18n()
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
                void act(() => wapi.acceptNote(pid, n.id, { x: Math.round(spot.x + lay.ox), y: Math.round(spot.y + lay.oy) }), t('wb.accepted'))
              }} data-testid="wb-accept"><Icon name="check" />{t('wb.toWall')}</button>
              <button type="button" className="btn sm no" disabled={!scribe} onClick={() => void act(() => wapi.rejectNote(pid, n.id))} data-testid="wb-reject"><Icon name="xmark" />{t('ws.reject')}</button>
            </div>
          </div>))}
      </div>
    </div>
  )
}

/** Actions sur le post-it choisi (équivalent clavier du glisser-déposer) : groupe, passage à l'atelier, gommette, suppression. */
function NoteActions({ pid, note, board, scribe, act, session, clear }: { pid: string; note: Note; board: BoardView; scribe: boolean; act: Act; session: Session; clear: () => void }) {
  const { t } = useI18n()
  const mine = myDotOn(board.dots.mine, note.id, board.phase)
  return (
    <section className="card wb-sel" aria-labelledby="wb-sel-h" data-testid="wb-note-actions">
      <div className="hd"><h2 id="wb-sel-h">{t('wb.selected')}</h2><span className="grow" /><button type="button" className="btn ghost sm iconly" aria-label={t('common.close')} onClick={clear}><Icon name="xmark" /></button></div>
      <div className="bd">
        <p className="wb-sel-tx"><span className={'sw n-' + note.nature}><Icon name={NATURE_ICON[note.nature]} /></span>{note.text}</p>
        <small className="muted">{note.author.kind === 'krakie' ? t('wb.byKrakie') : note.author.name ? t('wb.by', { who: note.author.name }) : t('wb.byAnon')}{note.result ? ' · ' + t('wb.became.' + note.result.kind) : ''}</small>
        <label className="f"><span>{t('wb.putInGroup')}</span>
          <select value={note.group_id ?? ''} disabled={!scribe} onChange={e => void act(() => wapi.updateNote(pid, note.id, { group_id: e.target.value || null }))} data-testid="wb-put-group">
            <option value="">{t('wb.noGroup')}</option>{board.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <label className="f"><span>{t('wb.natureLabel')}</span>
          <select value={note.nature} disabled={!scribe} onChange={e => void act(() => wapi.updateNote(pid, note.id, { nature: e.target.value as Nature }))}>
            {NATURES.map(n => <option key={n} value={n}>{t('wb.nature.' + n)}</option>)}</select></label>
        {!note.result && <div className="wb-toitem" role="group" aria-label={t('wb.toItemLabel')}>
          <span>{t('wb.toItemLabel')}</span>
          {(['term', 'question', 'open_point', 'rule'] as const).map(k => <button key={k} type="button" className="btn sm" disabled={!scribe} onClick={() => void act(() => wapi.noteToItem(pid, note.id, k), t('wb.madeItem.' + k))} data-testid={'wb-to-' + k}>{t('wb.as.' + k)}</button>)}
        </div>}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {mine ? <button type="button" className="btn sm" onClick={() => void act(() => wapi.deleteDot(pid, mine.id))}><Icon name="circle-minus" />{t('wb.undot')}</button>
            : <button type="button" className="btn sm" disabled={board.dots.remaining <= 0} onClick={() => void act(() => wapi.addDot(pid, { session_id: session.id, target: { kind: 'note', id: note.id } }))}><Icon name="circle" />{t('wb.dot')}</button>}
          <span className="grow" />
          <button type="button" className="btn sm ghost danger" disabled={!scribe} onClick={() => { if (confirm(t('wb.deleteNoteQ'))) { void act(() => wapi.deleteNote(pid, note.id)); clear() } }}><Icon name="trash" />{t('common.delete')}</button>
        </div>
        <small className="muted">{t('wb.keysHint')}</small>
      </div>
    </section>
  )
}

/** « D'où vient ce terme ? » : post-it, groupes et traits d'origine, avec leur auteur (« Krakie, accepté par… »). */
function Provenance({ term, close }: { term: Term; close: () => void }) {
  const { t } = useI18n()
  const src = term.sources ?? []
  return (
    <div className="wb-prov" role="dialog" aria-label={t('wb.provTitle', { term: term.term })} data-testid="wb-prov" onKeyDown={e => { if (e.key === 'Escape') close() }}>
      <div className="hd"><Icon name="diagram-project" /><b>{t('wb.provTitle', { term: term.term })}</b><span className="grow" /><button type="button" className="btn ghost sm iconly" aria-label={t('common.close')} onClick={close} autoFocus><Icon name="xmark" /></button></div>
      <ul>{src.map((s, i) => <li key={i}><span>« {s.text} »<small>{s.author || t('wb.byAnon')}{s.accepted_by ? ' · ' + t('wb.acceptedBy', { who: s.accepted_by }) : ''} · {t('wb.src.' + s.kind)}</small></span></li>)}
        {!src.length && <li className="muted">{t('wb.provNone')}</li>}</ul>
      <div className="ft"><Icon name="clock-rotate-left" />{t('wb.provFoot', { who: term.origin.author || '—' })}</div>
    </div>
  )
}

// ---- mur du participant (maquette 2) --------------------------------------------------------------------------------------
export function ParticipantBoard({ pid, session, rev, reload }: { pid: string; session: Session; rev: number; reload: () => Promise<void> }) {
  const { t } = useI18n()
  const { board } = useBoard(pid, session.id, rev)
  const toast = useToast()
  const { user } = useAuth()
  if (!board) return <div className="muted" role="status" style={{ padding: 16 }}>{t('common.loading')}</div>
  const isMine = (n: Note) => n.author.kind === 'human' && (user ? n.author.login === user : true)
  const mineDots = new Set(board.dots.mine.filter(d => d.phase === board.phase).map(d => d.target.id))
  const dot = async (target: { kind: 'note' | 'group'; id: string }) => {
    const m = myDotOn(board.dots.mine, target.id, board.phase)
    try {
      if (m) await wapi.deleteDot(pid, m.id)
      else if (board.dots.remaining > 0) await wapi.addDot(pid, { session_id: session.id, target })
      else { toast(t('wb.noDotsLeft', { n: board.dots.per_person }), { ms: 5000 }); return }
      await reload()
    } catch (e) { toast(errText(e), { ms: 5000 }) }
  }
  const myNotes = board.notes.filter(isMine)
  const drop = async (n: Note, x: number, y: number) => {
    if (n.group_id) return   // regrouper reste au scribe
    try { await wapi.updateNote(pid, n.id, { x, y }); await reload() } catch (e) { toast(errText(e)) }
  }
  return (
    <div className="ws-work-board" data-testid="wb-participant">
      <section className="card wb-wall" aria-labelledby="wb-ph">
        <div className="wb-tools">
          <h2 id="wb-ph">{t('wb.wall')}</h2>
          <div className="wb-nats" aria-hidden="true">{NATURES.map(n => <span key={n} className={'wb-nat n-' + n}><span className="sw"><Icon name={NATURE_ICON[n]} /></span>{t('wb.nature.' + n)} <b>{board.notes.filter(x => x.nature === n).length}</b></span>)}</div>
          <span className="grow" /><span className="muted wb-dotsinfo"><Icon name="hand-pointer" /> {t('wb.clickToDot')}</span>
        </div>
        <Wall notes={board.notes} groups={board.groups} links={board.links} tallies={board.dots.tallies} showAuthors myDots={mineDots}
          canDrag={n => isMine(n) && !n.group_id} onNoteDrop={(n, x, y) => void drop(n, x, y)}
          onNoteClick={n => void dot({ kind: 'note', id: n.id })}
          onNoteKey={(n, e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void dot({ kind: 'note', id: n.id }) } }} />
      </section>
      <div className="ws-col wb-side">
        <section className="card" aria-labelledby="wb-w-h">
          <div className="hd"><h2 id="wb-w-h">{t('wb.write')}</h2><span className="grow" /><span className="muted" style={{ fontSize: 12 }}>{t('wb.writeSub')}</span></div>
          <div className="bd"><Composer pid={pid} session={session} board={board} reload={reload} /></div>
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
                {!n.group_id && !n.result && <button type="button" className="btn ghost sm iconly" aria-label={t('wb.deleteMine', { text: n.text })} onClick={() => void (async () => { try { await wapi.deleteNote(pid, n.id); await reload() } catch (e) { toast(errText(e)) } })()}><Icon name="trash" /></button>}</li>)}
              {!myNotes.length && <li className="muted">{t('wb.myNotesEmpty')}</li>}
            </ul>
          </div>
        </section>
      </div>
    </div>
  )
}
