import { Fragment, createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useOpenObject } from './ObjectPanel'
import { Button, EmptyState, Icon, IconButton } from '../../kit'
import { useT } from '../../i18n'
import { ClassChip } from './ClassChip'
import { fold, rank } from '../../lib/vocabComplete'
import { qapi, type InlineOrLocal, type OptionValue, type ClassSuggest, type DataSuggest, type FilterKind, type ObjSuggest, type RootClass, type Target } from './qapi'
import { allNodes, entityFilter, isEntityFilter, localName, colId, defaultFilter, effectiveCols, isActive, mapNode, uid, varFor, walk, type QFilter, type QNode, type QState } from './model'
import { rememberValueLabels, useValueLabelsVersion, valueLabel, checklistLabel } from './valueLabels'
import { colsDefaultOpen, readColsPref, writeColsPref } from './colsPref'
import { MAX_CONDS, MAX_DEPTH, MAX_HOPS, addTo, groupWithNext, isGroup, isRel, mapBox, mapCond, moveAt, newGroup, newRel, opAt, removeAt, stateCount, stateText, toggleOp, ungroupAt, type Box, type QCond, type QGroup, type QLeaf, type QRel, type SentenceWords } from './logic'

/** L69 : annonces lues par les lecteurs d'écran (ajout, retrait, bascule ET / OU, déplacement). */
const Announce = createContext<(m: string) => void>(() => {})
/** Classe sujet des critères : celle du nœud, ou la fin du chemin d'une condition liée. */
type Subj = Pick<QNode, 'classIri' | 'label'>

export type SugMap = Record<string, ClassSuggest | 'loading' | 'error'>
export interface Ctx {
  /** L67 : une phrase tapée dans le choix de classe part dans la recherche libre (point d'entrée unique). */
  toSearch?: (q: string) => void
  pid: string; lang: string; endpointId: string | null; inline: InlineOrLocal | null; sug: SugMap; roots: RootClass[]
  set: (f: (s: QState) => QState) => void; state: QState
  openAdd: string | null; setOpenAdd: (id: string | null) => void
  seed: string; setSeed: (s: string) => void
}

export function useSuggestions(pid: string, lang: string, classes: string[]) {
  const [sug, setSug] = useState<SugMap>({})
  const seen = useRef(new Set<string>())
  useEffect(() => { seen.current = new Set(); setSug({}) }, [pid, lang])
  useEffect(() => {
    for (const c of classes) {
      if (!c || seen.current.has(c)) continue
      seen.current.add(c); setSug(s => ({ ...s, [c]: 'loading' }))
      qapi.suggest(pid, c, lang).then(r => setSug(s => ({ ...s, [c]: r }))).catch(() => setSug(s => ({ ...s, [c]: 'error' })))
    }
  }, [pid, lang, classes.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  return sug
}
const ready = (x: SugMap[string] | undefined): ClassSuggest | null => (x && x !== 'loading' && x !== 'error' ? x : null)

const AUTO_LIST = 40  // une classe énumérée ou peu peuplée propose d'emblée « est l'un de »
const KIND_KEYS: Record<FilterKind, string> = { text_contains: 'q.kind.text_contains', equals: 'q.kind.equals', regex: 'q.kind.regex', lang: 'q.kind.lang', number_range: 'q.kind.number_range', date_range: 'q.kind.date_range', in_values: 'q.kind.in_values' }

export function Builder({ ctx }: { ctx: Ctx }) {
  const { state } = ctx
  const [msg, setMsg] = useState('')
  const announce = useCallback((m: string) => { setMsg(''); window.setTimeout(() => setMsg(m), 30) }, [])
  if (!state.root) return <RootPicker ctx={ctx} />
  return (
    <Announce.Provider value={announce}>
      <div className="qb">
        <Sentence state={state} sug={ctx.sug} />
        <NodeView node={state.root} ctx={ctx} />
        <ColumnsBar ctx={ctx} />
        <div className="sr" aria-live="polite" role="status" data-testid="q-live">{msg}</div>
      </div>
    </Announce.Provider>
  )
}

/* ---------- L69 : phrase lisible (ET prioritaire sur OU, parenthèses explicites) ---------- */
export function useWords(): SentenceWords {
  const t = useT()
  return useMemo(() => ({
    and: t('q.lg.and').toLowerCase(), or: t('q.lg.or').toLowerCase(), not: t('q.lg.notw'), whose: t('q.f.where'), contains: t('q.lg.contains'), equals: '=', matches: t('q.lg.matches'),
    lang: t('q.lg.lang'), between: t('q.lg.between'), to: t('q.f.to'), atLeast: '≥', atMost: '≤', oneOf: t('q.lg.oneof'), is: t('q.lg.is'), yes: t('q.f.true'), no: t('q.f.false'),
    noneOf: t('q.lg.noneof'), then: '→', quote: [t('q.lg.qo'), t('q.lg.qc')] as [string, string], lead: t('q.root.lead'), who: t('q.edge.who'), maybe: t('q.edge.maybe'), without: t('q.edge.not'),
  }), [t])
}
function Sentence({ state, sug }: { state: QState; sug: SugMap }) {
  const t = useT(); const w0 = useWords(); const lv = useValueLabelsVersion()
  const w = useMemo(() => ({ ...w0, valueLabel, label: (iri: string) => {
    for (const x of Object.values(sug)) {
      const r = ready(x); if (!r) continue
      const hit = [...r.outgoing, ...r.incoming, ...r.data_properties].find(o => o.iri === iri)
      if (hit) return hit.label
    }
    return undefined
  } }), [w0, sug, lv])   // eslint-disable-line react-hooks/exhaustive-deps
  const text = stateText(state, w)
  const [copied, setCopied] = useState(false)
  if (!text) return null
  return (
    <div className="qlg-sentence" data-testid="q-sentence">
      <Icon name="quote-left" /><span>{text}</span>
      <IconButton icon={copied ? 'check' : 'copy'} label={t('q.lg.copy')} onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500) }).catch(() => {}) }} />
    </div>
  )
}

/* ---------- classe racine ---------- */
function RootPicker({ ctx, onPick }: { ctx: Ctx; onPick?: () => void }) {
  const t = useT()
  const [q, setQ] = useState(ctx.seed)
  const list = useMemo(() => {
    const n = fold(q.trim())   // L67 : accents ignorés, pluriel et petite faute tolérés (même règle que la recherche libre)
    const items = ctx.roots.map(c => ({ kind: 'class' as const, iri: c.iri, label: c.label, terms: [c.label, localName(c.iri)] }))
    const hit = n ? new Set(rank(items, n, 200).map(s => s.item.iri)) : null
    return ctx.roots.filter(c => !hit || hit.has(c.iri) || fold(c.label).includes(n)).sort((a, b) => a.label.localeCompare(b.label))
  }, [ctx.roots, q])
  const pick = (c: RootClass) => {
    ctx.set(s => ({ ...s, cols: null, order: null, root: { id: uid(), varName: varFor(c.label, new Set()), classIri: c.iri, label: c.label, filters: [], children: [] } }))
    onPick?.()
  }
  return (
    <div className="qroot">
      {!onPick && <EmptyState pose="loupe" title={t('q.empty.title')}>{t('q.empty.body')}</EmptyState>}
      <div className="qpick">
        <div className="qsearch"><Icon name="magnifying-glass" /><input type="text" autoFocus={!!onPick} value={q} onChange={e => setQ(e.target.value)} placeholder={t('q.root.search')} aria-label={t('q.root.search')} /></div>
        <div className="qpick-list">
          {list.map(c => <ClassChip key={c.iri} iri={c.iri} label={c.label} meta={c.known ? t('q.known', { n: c.known }) : undefined} onClick={() => pick(c)} />)}
          {list.length === 0 && <span className="muted">{t('q.root.none')}</span>}
        </div>
        {ctx.toSearch && q.trim().split(/\s+/).length > 1 && (
          <div className="qroot-hint" role="status"><Icon name="circle-info" /><span>{t('q.root.sentence')}</span>
            <Button size="sm" icon="magnifying-glass" data-testid="q-root-tosearch" onClick={() => ctx.toSearch!(q.trim())}>{t('q.root.tosearch')}</Button></div>)}
      </div>
    </div>
  )
}

/* ---------- nœud (une ligne de la phrase) ---------- */
function NodeView({ node, ctx }: { node: QNode; ctx: Ctx }) {
  const t = useT()
  const { state, set } = ctx
  const parent = useMemo(() => { let p: QNode | null = null; if (state.root) walk(state.root, (n, par) => { if (n.id === node.id) p = par }); return p as QNode | null }, [state.root, node.id])
  const own = ready(ctx.sug[node.classIri])
  const pSug = parent ? ready(ctx.sug[parent.classIri]) : null
  const edgeLabel = node.edge ? (pSug ? [...pSug.outgoing, ...pSug.incoming].find(o => o.iri === node.edge!.prop && o.inverse === node.edge!.inverse)?.label : undefined) ?? node.edge.propLabel : ''
  const isRoot = !node.edge
  const [swap, setSwap] = useState(false)
  const upd = (f: (n: QNode) => QNode | null) => set(s => ({ ...s, root: s.root ? mapNode(s.root, node.id, f) : s.root }))
  const adding = ctx.openAdd === node.id
  const negated = !!node.edge?.negated
  const known = ctx.roots.find(c => c.iri === node.classIri)?.known ?? 0
  return (
    <div className={`qn ${isRoot ? 'root' : ''} ${negated ? 'neg' : ''}`}>
      <div className="qn-line">
        {isRoot ? <span className="qw">{t('q.root.lead')}</span> : (
          <>
            <span className="qw">{negated ? t('q.edge.not') : node.edge!.optional ? t('q.edge.maybe') : t('q.edge.who')}</span>
            <span className={`qe ${node.edge!.inverse ? 'inv' : ''}`} title={node.edge!.inverse ? t('q.edge.inverse', { p: edgeLabel }) : edgeLabel}>
              {node.edge!.inverse && <Icon name="arrow-left-long" />}<span>{edgeLabel}</span>{!node.edge!.inverse && <Icon name="arrow-right-long" />}
            </span>
          </>
        )}
        <ClassChip iri={node.classIri} label={node.label} onClick={isRoot ? () => setSwap(s => !s) : undefined} active={swap} caret={isRoot} title={isRoot ? t('q.root.change') : undefined} />
        <span className="qn-opts">
          {!isRoot && <>
            <button type="button" className={`qo ${node.edge!.optional ? 'on' : ''}`} aria-pressed={node.edge!.optional} disabled={negated} onClick={() => upd(n => ({ ...n, edge: { ...n.edge!, optional: !n.edge!.optional } }))} title={t('q.opt.optional.tip')}><Icon name="circle-half-stroke" />{t('q.opt.optional')}</button>
            <button type="button" className={`qo ${negated ? 'on neg' : ''}`} aria-pressed={negated} onClick={() => upd(n => ({ ...n, edge: { ...n.edge!, negated: !n.edge!.negated, optional: false } }))} title={t('q.opt.not.tip')}><Icon name="ban" />{t('q.opt.not')}</button>
          </>}
          {known > 0 && !node.filters.some(isEntityFilter) && <button type="button" className="qo" data-tour="q-oneof" onClick={() => ctx.set(s => mapBox(s, node.id, b => addTo(b, entityFilter())))} title={t('q.f.oneof.tip')}><Icon name="list-check" />{t('q.f.oneof')}</button>}
          <button type="button" className={`qo add ${adding ? 'on' : ''}`} aria-expanded={adding} onClick={() => ctx.setOpenAdd(adding ? null : node.id)}><Icon name="plus" />{t('q.add')}</button>
          {!isRoot && <IconButton icon="xmark" label={t('q.remove')} onClick={() => upd(() => null)} />}
        </span>
      </div>
      {isRoot && swap && <RootPicker ctx={ctx} onPick={() => setSwap(false)} />}
      {(isRoot || node.filters.length > 0) && <CondBox boxId={node.id} box={{ ops: node.ops ?? [], items: node.filters }} subj={node} depth={1} ctx={ctx} top />}
      {adding && <AddPanel node={node} sug={own} ctx={ctx} />}
      {node.children.length > 0 && <div className="qn-kids">{node.children.map(c => <NodeView key={c.id} node={c} ctx={ctx} />)}</div>}
    </div>
  )
}

/* ---------- ajouter : relation ou filtre ---------- */
function AddPanel({ node, sug, ctx }: { node: QNode; sug: ClassSuggest | null; ctx: Ctx }) {
  const t = useT(); const announce = useContext(Announce)
  const [q, setQ] = useState(ctx.seed); const [pick, setPick] = useState<ObjSuggest | null>(null)
  const needle = q.trim().toLowerCase()
  const match = (s: string) => !needle || s.toLowerCase().includes(needle)
  const addStep = (o: ObjSuggest, tg: Target) => {
    ctx.set(s => {
      if (!s.root) return s
      const taken = new Set(allNodes(s.root).map(n => n.varName))
      const child: QNode = { id: uid(), varName: varFor(tg.label, taken), classIri: tg.iri, label: tg.label, edge: { prop: o.iri, propLabel: o.label, inverse: o.inverse, optional: false, negated: false }, filters: tg.known && tg.known <= AUTO_LIST ? [entityFilter()] : [], children: [] }
      return { ...s, cols: s.cols ? [...s.cols, { id: colId(child.varName, null, false), varName: child.varName, prop: null, label: false, title: child.label }] : null, root: mapNode(s.root, node.id, n => ({ ...n, children: [...n.children, child] })) }
    })
    ctx.setOpenAdd(null)
  }
  const addFilter = (d: DataSuggest) => {
    ctx.set(s => mapBox(s, node.id, b => addTo(b, defaultFilter(d))))
    ctx.setOpenAdd(null); announce(t('q.lg.added', { p: d.label }))
  }
  if (!sug) return <div className="qadd muted">{t('q.loading')}</div>
  const rels = [...sug.outgoing, ...sug.incoming].filter(o => match(o.label) || o.targets.some(x => match(x.label)))
  const datas = sug.data_properties.filter(d => match(d.label))
  return (
    <div className="qadd" role="region" aria-label={t('q.add')}>
      <div className="qsearch"><Icon name="magnifying-glass" /><input type="text" autoFocus value={q} onChange={e => { setQ(e.target.value); setPick(null) }} placeholder={t('q.add.search', { c: node.label })} aria-label={t('q.add.search', { c: node.label })} /></div>
      {pick ? (
        <div className="qadd-targets">
          <div className="muted">{t('q.add.target', { p: pick.label })}</div>
          <div className="qpick-list">{pick.targets.map(tg => <ClassChip key={tg.iri} iri={tg.iri} label={tg.label} meta={tg.known ? t('q.known', { n: tg.known }) : undefined} onClick={() => addStep(pick, tg)} title={tg.direct ? undefined : t('q.add.subclass')} />)}</div>
          <Button size="sm" variant="ghost" icon="arrow-left" onClick={() => setPick(null)}>{t('q.back')}</Button>
        </div>
      ) : (
        <div className="qadd-cols">
          <div>
            <h4>{t('q.add.relations')}</h4>
            {rels.length === 0 && <p className="muted">{t('q.add.norel')}</p>}
            {rels.map(o => (
              <button type="button" key={o.direction + o.iri} className="qadd-item" onClick={() => (o.targets.length === 1 ? addStep(o, o.targets[0]) : setPick(o))}>
                <Icon name={o.inverse ? 'arrow-left-long' : 'arrow-right-long'} className="dir" />
                <span className="lab">{o.label}</span>
                <span className="tg">{o.targets.slice(0, 3).map(x => x.label).join(', ')}{o.targets.length > 3 ? '…' : ''}</span>
                {o.inherited_from && <span className="muted tiny">{t('q.add.inherited')}</span>}
              </button>
            ))}
          </div>
          <div>
            <h4>{t('q.add.data')}</h4>
            {datas.length === 0 && <p className="muted">{t('q.add.nodata')}</p>}
            {datas.map(d => (
              <button type="button" key={d.iri} className="qadd-item" onClick={() => addFilter(d)}>
                <Icon name={d.value_kind === 'number' ? 'hashtag' : d.value_kind === 'date' ? 'calendar-days' : d.value_kind === 'boolean' ? 'toggle-on' : 'font'} className="dir" />
                <span className="lab">{d.label}</span><span className="tg">{t('q.vk.' + d.value_kind)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------- filtre ---------- */
function FilterRow({ f, node, own, ctx, onChange, onRemove, tools }: { f: QFilter; node: Subj; own: ClassSuggest | null; ctx: Ctx; onChange: (f: QFilter) => void; onRemove: () => void; tools?: React.ReactNode }) {
  const t = useT()
  const datas = own?.data_properties ?? []
  const d = datas.find(x => x.iri === f.prop) ?? null
  const kinds = d?.filter_kinds ?? [f.kind]
  const propLabel = d?.label ?? f.propLabel
  const [opts, setOpts] = useState<OptionValue[]>([])
  const timer = useRef<number>()
  const id = useMemo(() => `dl-${f.id}`, [f.id])
  const isTextual = f.kind === 'equals' || f.kind === 'text_contains' || f.kind === 'regex'
  const suggest = useCallback((text: string) => {
    if (!f.prop || (!isTextual && f.kind !== 'in_values') || f.valueKind === 'date') return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      // 1. valeurs connues de l'ontologie (sans endpoint)  2. complétées par l'endpoint s'il y en a un
      const known: OptionValue[] = await qapi.options(ctx.pid, node.classIri, f.prop!, text, ctx.lang).then(r => r.values).catch(() => [])
      const live = ctx.endpointId || ctx.inline ? await qapi.values(ctx.pid, node.classIri, f.prop!, text, ctx.endpointId ?? undefined, ctx.inline).then(r => r.values.map(v => ({ value: v.value, label: v.label, is_iri: v.is_iri }))).catch(() => []) : []
      const seen = new Set<string>(); const all: OptionValue[] = []
      for (const v of [...known, ...live]) if (!seen.has(v.value)) { seen.add(v.value); all.push(v) }
      setOpts(all)
    }, 250)
  }, [f.prop, f.kind, isTextual, f.valueKind, ctx.pid, ctx.lang, ctx.endpointId, ctx.inline, node.classIri])
  useEffect(() => { if (f.kind === 'in_values') suggest('') }, [f.kind, f.prop, suggest])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const change = (p: Partial<QFilter>) => onChange({ ...f, ...p })
  const setProp = (iri: string) => {
    const nd = datas.find(x => x.iri === iri); if (!nd) return
    change({ prop: iri, propLabel: nd.label, valueKind: nd.value_kind, kind: nd.filter_kinds.includes(f.kind) ? f.kind : nd.filter_kinds[0], value: '', value2: '' })
  }
  const numeric = f.valueKind === 'number'
  const dated = f.valueKind === 'date'
  const inputType = (numeric ? 'number' : dated ? 'date' : 'text')
  return (
    <div className={`qf ${isActive(f) ? '' : 'idle'}`}>
      <span className="qw">{f.negate ? t('q.f.butnot') : t('q.f.where')}</span>
      <select aria-label={t('q.f.prop')} value={f.prop ?? ''} onChange={e => setProp(e.target.value)}>
        {!d && <option value={f.prop ?? ''}>{propLabel || f.prop}</option>}
        {datas.map(x => <option key={x.iri} value={x.iri}>{x.label}</option>)}
      </select>
      <select aria-label={t('q.f.kind')} value={f.kind} onChange={e => change({ kind: e.target.value as FilterKind, value: '', value2: '' })}>
        {kinds.map(k => <option key={k} value={k}>{t(KIND_KEYS[k])}</option>)}
      </select>
      {f.kind === 'number_range' || f.kind === 'date_range' ? (
        <>
          <input type={f.kind === 'date_range' ? 'date' : 'number'} aria-label={t('q.f.from')} value={f.value} onChange={e => change({ value: e.target.value })} />
          <span className="qw">{t('q.f.to')}</span>
          <input type={f.kind === 'date_range' ? 'date' : 'number'} aria-label={t('q.f.upto')} value={f.value2} onChange={e => change({ value2: e.target.value })} />
        </>
      ) : f.kind === 'in_values' ? (
        opts.length > 0
          ? <ValueChecklist items={opts.map(o => ({ value: o.value, label: o.label }))} value={f.value} onChange={v => change({ value: v })} />
          : <textarea rows={2} aria-label={t('q.f.list')} placeholder={t('q.f.list.ph')} value={f.value} onChange={e => change({ value: e.target.value })} />
      ) : f.kind === 'lang' ? (
        <input type="text" className="short" aria-label={t('q.f.lang')} placeholder="fr" maxLength={8} value={f.value} onChange={e => change({ value: e.target.value })} />
      ) : f.valueKind === 'boolean' ? (
        <select aria-label={t('q.f.value')} value={f.value} onChange={e => change({ value: e.target.value })}><option value="">…</option><option value="true">{t('q.f.true')}</option><option value="false">{t('q.f.false')}</option></select>
      ) : (
        <>
          <input type={inputType} list={isTextual && !numeric && !dated ? id : undefined} aria-label={t('q.f.value')} placeholder={f.kind === 'regex' ? '^VF1' : t('q.f.value')} value={f.value}
            onFocus={() => suggest(f.value)} onChange={e => { change({ value: e.target.value }); suggest(e.target.value) }} />
          {isTextual && <datalist id={id}>{opts.map(o => <option key={o.value} value={o.value} />)}</datalist>}
        </>
      )}
      {f.fold && f.valueKind === 'text' && (f.kind === 'text_contains' || f.kind === 'equals') && <span className="muted tiny" title={t('q.lg.fold.tip')}>{t('q.lg.fold')}</span>}
      {tools}
      <button type="button" className={`qo ${f.negate ? 'on neg' : ''}`} aria-pressed={f.negate} onClick={() => change({ negate: !f.negate })} title={t('q.opt.not.tip')}><Icon name="ban" />{t('q.opt.not')}</button>
      <IconButton icon="xmark" label={t('q.remove')} onClick={onRemove} />
    </div>
  )
}

/* ---------- L69 : critères combinés (ET / OU à chaque jointure, groupes, NON, condition sur une classe liée) ---------- */
function CondBox({ boxId, box, subj, depth, ctx, top }: { boxId: string; box: Box; subj: Subj; depth: number; ctx: Ctx; top?: boolean }) {
  const t = useT(); const announce = useContext(Announce)
  const [adding, setAdding] = useState<null | 'leaf' | 'rel'>(null)
  const [joinOp, setJoinOp] = useState<'and' | 'or'>('and')   // L76 : connecteur du critère ajouté par les boutons « ET » / « OU » du plus haut niveau
  const own = ready(ctx.sug[subj.classIri])
  const upd = (f: (b: Box) => Box) => ctx.set(s => mapBox(s, boxId, f))
  const full = stateCount(ctx.state) >= MAX_CONDS
  const canNest = depth < MAX_DEPTH
  const n = box.items.length
  const opName = (o: 'and' | 'or') => t(o === 'and' ? 'q.lg.and' : 'q.lg.or')
  return (
    <div className={`qlg ${top ? 'top' : ''}`} role="group" aria-label={top ? t('q.lg.box', { c: subj.label }) : t('q.lg.inner', { c: subj.label })} data-depth={depth}>
      {box.items.map((c, i) => (
        <Fragment key={c.id}>
          {i > 0 && (() => {
            const op = opAt(box.ops, i); const next = op === 'and' ? 'or' : 'and'
            return <button type="button" className={`qop ${op}`} data-testid="q-op" aria-label={t('q.lg.op.aria', { op: opName(op), next: opName(next) })} title={t('q.lg.op.tip')}
              onClick={() => { upd(b => toggleOp(b, i)); announce(t('q.lg.op.done', { op: opName(next) })) }}>{opName(op)}</button>
          })()}
          <CondItem c={c} i={i} n={n} boxId={boxId} subj={subj} own={own} depth={depth} ctx={ctx} />
        </Fragment>
      ))}
      {n === 0 && !top && <span className="muted tiny">{t('q.lg.empty')}</span>}
      {top && n > 0 && !full && (
        <div className={`qand ${adding === 'leaf' ? 'open' : ''}`} role="group" aria-label={t('q.and.group')} data-testid="q-and">
          {(['and', 'or'] as const).map(o => (
            <button key={o} type="button" className={`qand-b ${o} ${adding === 'leaf' && joinOp === o ? 'on' : ''}`} data-testid={`q-and-${o}`} aria-expanded={adding === 'leaf' && joinOp === o}
              aria-label={t(o === 'and' ? 'q.and.add.and' : 'q.and.add.or')} title={t(o === 'and' ? 'q.and.add.and' : 'q.and.add.or')}
              onClick={() => { if (adding === 'leaf' && joinOp === o) setAdding(null); else { setJoinOp(o); setAdding('leaf') } }}><Icon name="plus" />{opName(o)}</button>
          ))}
        </div>
      )}
      <div className="qlg-tools">
        {!top && <button type="button" className={`qo add ${adding === 'leaf' ? 'on' : ''}`} aria-expanded={adding === 'leaf'} disabled={full} onClick={() => setAdding(a => (a === 'leaf' ? null : 'leaf'))}><Icon name="plus" />{t('q.lg.addCrit')}</button>}
        {canNest && <button type="button" className="qo" data-testid="q-add-group" disabled={full} onClick={() => { upd(b => addTo(b, newGroup())); announce(t('q.lg.groupAdded')) }} title={t('q.lg.addGroup.tip')}><Icon name="layer-group" />{t('q.lg.addGroup')}</button>}
        {canNest && <button type="button" className={`qo ${adding === 'rel' ? 'on' : ''}`} data-testid="q-add-rel" aria-expanded={adding === 'rel'} disabled={full} onClick={() => setAdding(a => (a === 'rel' ? null : 'rel'))} title={t('q.lg.addRel.tip')}><Icon name="link" />{t('q.lg.addRel')}</button>}
        {full && <span className="muted tiny">{t('q.lg.full', { n: MAX_CONDS })}</span>}
      </div>
      {adding && <CondAdd mode={adding} sug={own} subj={subj} onClose={() => setAdding(null)}
        onLeaf={d => {
          const via = top && adding === 'leaf' ? joinOp : 'and'
          upd(b => { const nb = addTo(b, defaultFilter(d)); return via === 'or' ? toggleOp(nb, nb.items.length - 1) : nb })
          setAdding(null); setJoinOp('and'); announce(t('q.lg.added', { p: d.label }) + (via === 'or' ? ' ' + t('q.and.joined', { op: opName('or') }) : ''))
        }}
        onRel={(o, tg) => {
          const r = newRel({ prop: o.iri, propLabel: o.label, inverse: o.inverse, classIri: tg.iri, label: tg.label })
          if (tg.known && tg.known <= AUTO_LIST) r.where = newGroup([entityFilter()])
          upd(b => addTo(b, r)); setAdding(null); announce(t('q.lg.relAdded', { p: o.label, c: tg.label }))
        }} />}
    </div>
  )
}

function CondItem({ c, i, n, boxId, subj, own, depth, ctx }: { c: QCond; i: number; n: number; boxId: string; subj: Subj; own: ClassSuggest | null; depth: number; ctx: Ctx }) {
  const t = useT(); const announce = useContext(Announce)
  const upd = (f: (b: Box) => Box) => ctx.set(s => mapBox(s, boxId, f))
  const remove = () => { upd(b => removeAt(b, i)); announce(t('q.lg.removed')) }
  const tools = (
    <span className="qlg-move">
      <IconButton icon="arrow-up" label={t('q.lg.up')} disabled={i === 0} onClick={() => { upd(b => moveAt(b, i, -1)); announce(t('q.lg.moved', { n: i, of: n })) }} />
      <IconButton icon="arrow-down" label={t('q.lg.down')} disabled={i === n - 1} onClick={() => { upd(b => moveAt(b, i, 1)); announce(t('q.lg.moved', { n: i + 2, of: n })) }} />
      {depth < MAX_DEPTH && i < n - 1 && <IconButton icon="object-group" label={t('q.lg.groupNext')} onClick={() => { upd(b => groupWithNext(b, i)); announce(t('q.lg.grouped')) }} />}
    </span>
  )
  if (isGroup(c)) return <GroupView g={c} subj={subj} depth={depth} ctx={ctx} tools={tools} onRemove={remove} onUngroup={() => { upd(b => ungroupAt(b, i)); announce(t('q.lg.ungrouped')) }} />
  if (isRel(c)) return <RelView r={c} depth={depth} ctx={ctx} tools={tools} onRemove={remove} />
  const leaf = c as QLeaf
  const onChange = (nf: QFilter) => { if (nf.negate !== leaf.negate) announce(nf.negate ? t('q.lg.negOn') : t('q.lg.negOff')); ctx.set(s => mapCond(s, leaf.id, () => nf)) }
  return isEntityFilter(leaf) ? <EntityFilter f={leaf} node={subj} ctx={ctx} onChange={onChange} onRemove={remove} tools={tools} />
    : <FilterRow f={leaf} node={subj} own={own} ctx={ctx} onChange={onChange} onRemove={remove} tools={tools} />
}

function GroupView({ g, subj, depth, ctx, tools, onRemove, onUngroup }: { g: QGroup; subj: Subj; depth: number; ctx: Ctx; tools: React.ReactNode; onRemove: () => void; onUngroup: () => void }) {
  const t = useT(); const announce = useContext(Announce)
  const neg = () => { ctx.set(s => mapCond(s, g.id, c => ({ ...(c as QGroup), negate: !g.negate }))); announce(!g.negate ? t('q.lg.negOn') : t('q.lg.negOff')) }
  return (
    <div className={`qlg-group ${g.negate ? 'neg' : ''}`} data-testid="q-group">
      <div className="qlg-hd">
        <span className="qw">{g.negate ? t('q.lg.notGroup') : t('q.lg.group')}</span>
        {tools}
        <button type="button" className={`qo ${g.negate ? 'on neg' : ''}`} aria-pressed={g.negate} onClick={neg} title={t('q.lg.notGroup.tip')}><Icon name="ban" />{t('q.opt.not')}</button>
        {!g.negate && <IconButton icon="object-ungroup" label={t('q.lg.ungroup')} onClick={onUngroup} />}
        <IconButton icon="xmark" label={t('q.lg.removeGroup')} onClick={onRemove} />
      </div>
      <CondBox boxId={g.id} box={g} subj={subj} depth={depth + 1} ctx={ctx} />
    </div>
  )
}

function RelView({ r, depth, ctx, tools, onRemove }: { r: QRel; depth: number; ctx: Ctx; tools: React.ReactNode; onRemove: () => void }) {
  const t = useT(); const announce = useContext(Announce)
  const [hop, setHop] = useState(false)
  const end: Subj = { classIri: r.path[r.path.length - 1]?.classIri ?? '', label: r.path[r.path.length - 1]?.label ?? '' }
  const set = (f: (x: QRel) => QRel) => ctx.set(s => mapCond(s, r.id, c => f(c as QRel)))
  return (
    <div className={`qlg-rel ${r.negate ? 'neg' : ''}`} data-testid="q-rel">
      <div className="qlg-hd">
        <span className="qw">{r.negate ? t('q.lg.noneof') : t('q.f.where')}</span>
        <span className="qlg-path" role="group" aria-label={t('q.lg.path')}>
          {r.path.map((h, k) => (
            <Fragment key={k}>
              <span className={`qe ${h.inverse ? 'inv' : ''}`}>{h.inverse && <Icon name="arrow-left-long" />}<span>{h.propLabel}</span>{!h.inverse && <Icon name="arrow-right-long" />}</span>
              <ClassChip iri={h.classIri} label={h.label} />
            </Fragment>
          ))}
        </span>
        {r.path.length < MAX_HOPS && <button type="button" className={`qo ${hop ? 'on' : ''}`} aria-expanded={hop} onClick={() => setHop(x => !x)} title={t('q.lg.addHop.tip')}><Icon name="plus" />{t('q.lg.addHop')}</button>}
        {r.path.length > 1 && <IconButton icon="delete-left" label={t('q.lg.popHop')} onClick={() => { set(x => ({ ...x, path: x.path.slice(0, -1), where: newGroup() })); announce(t('q.lg.hopRemoved')) }} />}
        {tools}
        <button type="button" className={`qo ${r.negate ? 'on neg' : ''}`} aria-pressed={r.negate} onClick={() => { set(x => ({ ...x, negate: !x.negate })); announce(!r.negate ? t('q.lg.negOn') : t('q.lg.negOff')) }} title={t('q.lg.notRel.tip')}><Icon name="ban" />{t('q.opt.not')}</button>
        <IconButton icon="xmark" label={t('q.lg.removeRel')} onClick={onRemove} />
      </div>
      {hop && <CondAdd mode="rel" sug={ready(ctx.sug[end.classIri])} subj={end} onClose={() => setHop(false)} onLeaf={() => {}}
        onRel={(o, tg) => { set(x => ({ ...x, path: [...x.path, { prop: o.iri, propLabel: o.label, inverse: o.inverse, classIri: tg.iri, label: tg.label }], where: newGroup() })); setHop(false); announce(t('q.lg.hopAdded', { p: o.label, c: tg.label })) }} />}
      {r.where.items.length > 0 && r.path.length > 0 && <span className="muted tiny qlg-on">{t('q.lg.on', { c: end.label })}</span>}
      <CondBox boxId={r.id} box={r.where} subj={end} depth={depth + 1} ctx={ctx} />
    </div>
  )
}

/** Choix d'un attribut (nouveau critère) ou d'une relation puis de sa classe cible (condition liée, pas de chemin). */
function CondAdd({ mode, sug, subj, onLeaf, onRel, onClose }: { mode: 'leaf' | 'rel'; sug: ClassSuggest | null; subj: Subj; onLeaf: (d: DataSuggest) => void; onRel: (o: ObjSuggest, tg: Target) => void; onClose: () => void }) {
  const t = useT()
  const [q, setQ] = useState(''); const [pick, setPick] = useState<ObjSuggest | null>(null)
  const n = fold(q.trim())
  const match = (s: string) => !n || fold(s).includes(n)
  if (!sug) return <div className="qadd muted">{t('q.loading')}</div>
  const label = mode === 'leaf' ? t('q.add.search', { c: subj.label }) : t('q.lg.rel.search', { c: subj.label })
  return (
    <div className="qadd qlg-add" role="region" aria-label={label} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="qsearch"><Icon name="magnifying-glass" /><input type="text" autoFocus value={q} onChange={e => { setQ(e.target.value); setPick(null) }} placeholder={label} aria-label={label} /></div>
      {mode === 'leaf' ? (
        <div>{sug.data_properties.filter(d => match(d.label)).map(d => (
          <button type="button" key={d.iri} className="qadd-item" onClick={() => onLeaf(d)}>
            <Icon name={d.value_kind === 'number' ? 'hashtag' : d.value_kind === 'date' ? 'calendar-days' : d.value_kind === 'boolean' ? 'toggle-on' : 'font'} className="dir" />
            <span className="lab">{d.label}</span><span className="tg">{t('q.vk.' + d.value_kind)}</span>
          </button>))}</div>
      ) : pick ? (
        <div className="qadd-targets">
          <div className="muted">{t('q.add.target', { p: pick.label })}</div>
          <div className="qpick-list">{pick.targets.map(tg => <ClassChip key={tg.iri} iri={tg.iri} label={tg.label} meta={tg.known ? t('q.known', { n: tg.known }) : undefined} onClick={() => onRel(pick, tg)} />)}</div>
          <Button size="sm" variant="ghost" icon="arrow-left" onClick={() => setPick(null)}>{t('q.back')}</Button>
        </div>
      ) : (
        <div>{[...sug.outgoing, ...sug.incoming].filter(o => match(o.label) || o.targets.some(x => match(x.label))).map(o => (
          <button type="button" key={o.direction + o.iri} className="qadd-item" onClick={() => (o.targets.length === 1 ? onRel(o, o.targets[0]) : setPick(o))}>
            <Icon name={o.inverse ? 'arrow-left-long' : 'arrow-right-long'} className="dir" /><span className="lab">{o.label}</span>
            <span className="tg">{o.targets.slice(0, 3).map(x => x.label).join(', ')}{o.targets.length > 3 ? '…' : ''}</span>
          </button>))}</div>
      )}
      <Button size="sm" variant="ghost" icon="xmark" onClick={onClose}>{t('q.lg.close')}</Button>
    </div>
  )
}

/* ---------- colonnes, tri, limite ---------- */
function ColumnsBar({ ctx }: { ctx: Ctx }) {
  const t = useT()
  const { state, set } = ctx
  const cols = effectiveCols(state)
  const bodyId = useId()
  const [pref, setPref] = useState<boolean | null>(() => readColsPref())   // L76 : replié / déplié mémorisé (localStorage), sinon déplié tant qu'aucune colonne n'est choisie
  const open = colsDefaultOpen(state.cols?.length ?? 0, pref)
  const toggleOpen = () => { const next = !open; setPref(next); writeColsPref(next) }
  const has = (id: string) => cols.some(c => c.id === id)
  const nodes: QNode[] = []; if (state.root) walk(state.root, (n, _p, h) => { if (!h) nodes.push(n) })
  const propTitle = (c: { varName: string; prop: string | null }) => ready(ctx.sug[nodes.find(n => n.varName === c.varName)?.classIri ?? ''])?.data_properties.find(d => d.iri === c.prop)?.label ?? localName(c.prop ?? '')
  const move = (i: number, d: number) => set(s => { const a = [...effectiveCols(s)]; const j = i + d; if (j < 0 || j >= a.length) return s; [a[i], a[j]] = [a[j], a[i]]; return { ...s, cols: a } })
  const toggle = (n: QNode, prop: string | null, label: boolean, title: string) => {
    const id = colId(n.varName, prop, label)
    set(s => {
      const cur = effectiveCols(s)
      const next = cur.some(c => c.id === id) ? cur.filter(c => c.id !== id) : [...cur, { id, varName: n.varName, prop, label, title }]
      return { ...s, cols: next, order: s.order && !next.some(c => c.id === s.order!.colId) ? null : s.order }
    })
  }
  return (
    <section className={`qcols ${open ? 'open' : 'shut'}`} data-testid="q-cols" aria-label={t('q.cols')}>
      <h3 className="qcols-hd">
        <button type="button" className="qcols-toggle" data-testid="q-cols-toggle" aria-expanded={open} aria-controls={bodyId} onClick={toggleOpen} title={t(open ? 'q.cols.collapse' : 'q.cols.expand')}>
          <Icon name={open ? 'chevron-down' : 'chevron-right'} className="qcols-chev" /><Icon name="table-columns" /><b>{t('q.cols')}</b>
          <span className="qcols-count" data-testid="q-cols-count">{t('q.cols.count', { n: cols.length })}</span>
          {open && <span className="muted qcols-hint">{t('q.cols.hint')}</span>}
        </button>
      </h3>
      <div id={bodyId} className="qcols-bd" hidden={!open} data-testid="q-cols-body">
      <ol className="qshown" aria-label={t('q.cols.shown')}>
        {cols.map((c, i) => (
          <li key={c.id}>
            <span className="qshown-t"><b>{c.title}</b>{c.prop ? <span className="muted"> · {propTitle(c)}</span> : c.label ? <span className="muted"> · {t('q.cols.label')}</span> : null}</span>
            <IconButton icon="arrow-left" label={t('q.cols.left')} disabled={i === 0} onClick={() => move(i, -1)} />
            <IconButton icon="arrow-right" label={t('q.cols.right')} disabled={i === cols.length - 1} onClick={() => move(i, 1)} />
            <IconButton icon="xmark" label={t('q.remove')} onClick={() => set(s => ({ ...s, cols: effectiveCols(s).filter(x => x.id !== c.id), order: s.order?.colId === c.id ? null : s.order }))} />
          </li>
        ))}
        {cols.length === 0 && <li className="muted">{t('q.cols.empty')}</li>}
      </ol>
      <div className="qcols-grid">
        {nodes.map(n => {
          const s = ready(ctx.sug[n.classIri])
          return (
            <div key={n.id} className="qcol-group">
              <ClassChip iri={n.classIri} label={n.label} />
              <div className="qcol-toggles">
                <label className="qt"><input type="checkbox" checked={has(colId(n.varName, null, false))} onChange={() => toggle(n, null, false, n.label)} />{t('q.cols.entity')}</label>
                <label className="qt"><input type="checkbox" checked={has(colId(n.varName, null, true))} onChange={() => toggle(n, null, true, n.label)} />{t('q.cols.label')}</label>
                {(s?.data_properties ?? []).filter(d => d.iri !== 'http://www.w3.org/2000/01/rdf-schema#label').map(d => (
                  <label className="qt" key={d.iri}><input type="checkbox" checked={has(colId(n.varName, d.iri, false))} onChange={() => toggle(n, d.iri, false, d.label)} />{d.label}</label>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <div className="qcols-opts">
        <label className="f"><span>{t('q.order')}</span>
          <select value={state.order ? state.order.colId : ''} onChange={e => set(s => ({ ...s, order: e.target.value ? { colId: e.target.value, desc: s.order?.desc ?? false } : null }))}>
            <option value="">{t('q.order.none')}</option>
            {cols.map(c => <option key={c.id} value={c.id}>{c.title}{c.prop ? ` · ${(ready(ctx.sug[nodes.find(n => n.varName === c.varName)?.classIri ?? '']))?.data_properties.find(d => d.iri === c.prop)?.label ?? c.prop}` : c.label ? ` · ${t('q.cols.label')}` : ''} ({c.varName})</option>)}
          </select></label>
        {state.order && <button type="button" className="qo on" onClick={() => set(s => ({ ...s, order: s.order ? { ...s.order, desc: !s.order.desc } : null }))}><Icon name={state.order.desc ? 'arrow-down-wide-short' : 'arrow-up-short-wide'} />{state.order.desc ? t('q.order.desc') : t('q.order.asc')}</button>}
        <label className="f"><span>{t('q.limit')}</span>
          <select value={state.limit} onChange={e => set(s => ({ ...s, limit: Number(e.target.value) }))}>{[...new Set([10, 50, 100, 500, 1000, 5000, state.limit])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="qt sub" title={t('q.sub.tip')}><input type="checkbox" checked={state.subclasses} onChange={e => set(s => ({ ...s, subclasses: e.target.checked }))} />{t('q.sub')}</label>
      </div>
      </div>
    </section>
  )
}

/* ---------- liste à cocher (valeurs séparées par des retours à la ligne) ---------- */
export function ValueChecklist({ items, value, onChange, extra, objects }: { /** L100 : les valeurs sont des objets de la base, avec une fiche */ objects?: boolean; items: { value: string; label: string }[]; value: string; onChange: (v: string) => void; extra?: React.ReactNode }) {
  const t = useT(); useValueLabelsVersion()   // L88 : relit la liste quand un libellé d'individu arrive
  const obj = useOpenObject()
  const [q, setQ] = useState('')
  const sel = useMemo(() => new Set(value.split('\n').map(x => x.trim()).filter(Boolean)), [value])
  // déjà cochées à l'ouverture : en tête, sinon elles se cachent plus bas dans la liste ; cocher ensuite ne déplace rien
  const first = useRef(sel).current
  const ordered = useMemo(() => [...items.filter(i => first.has(i.value)), ...items.filter(i => !first.has(i.value))], [items, first])
  const shown = ordered.filter(i => !q.trim() || i.label.toLowerCase().includes(q.trim().toLowerCase()))
  const toggle = (v: string) => { const n = new Set(sel); if (n.has(v)) n.delete(v); else n.add(v); onChange([...n].join('\n')) }
  const orphan = [...sel].filter(v => !items.some(i => i.value === v))
  return (
    <div className="qchk">
      {items.length > 8 && <div className="qsearch sm"><Icon name="magnifying-glass" /><input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder={t('q.f.filterlist')} aria-label={t('q.f.filterlist')} /></div>}
      <div className="qchk-list" role="group" aria-label={t('q.f.list')}>
        {[...orphan.map(v => ({ value: v, label: checklistLabel(v, localName(v)) })), ...shown].map(i => (
          <span key={i.value} className="qchk-o"><label className={`qchk-i ${sel.has(i.value) ? 'on' : ''}`}><input type="checkbox" checked={sel.has(i.value)} onChange={() => toggle(i.value)} />{i.label}</label>
            {objects && obj && <button type="button" className={`qchk-d ${obj.current === i.value ? 'on' : ''}`} aria-label={t('q.obj.openL', { o: i.label })} title={t('q.obj.openL', { o: i.label })} onClick={() => obj.open(i.value, i.label)} data-testid="qchk-obj"><Icon name="circle-info" /></button>}</span>))}
        {shown.length === 0 && <span className="muted">{t('q.f.nomatch')}</span>}
      </div>
      {extra}
    </div>
  )
}

/* ---------- « est l'un de » sur l'entité : individus connus (ontologie) + valeurs de l'endpoint ---------- */
function EntityFilter({ f, node, ctx, onChange, onRemove, tools }: { f: QFilter; node: Subj; ctx: Ctx; onChange: (f: QFilter) => void; onRemove: () => void; tools?: React.ReactNode }) {
  const t = useT()
  const [items, setItems] = useState<{ value: string; label: string }[]>([])
  const [live, setLive] = useState<'idle' | 'ok' | 'err'>('idle')
  useEffect(() => {
    let ok = true
    ;(async () => {
      const known = await qapi.options(ctx.pid, node.classIri, null, '', ctx.lang).then(r => r.values).catch(() => [] as OptionValue[])
      let extra: { value: string; label: string }[] = []
      if (ctx.endpointId || ctx.inline) {
        try { extra = (await qapi.values(ctx.pid, node.classIri, null, '', ctx.endpointId ?? undefined, ctx.inline)).values.filter(v => v.is_iri).map(v => ({ value: v.value, label: v.label })); if (ok) setLive('ok') } catch { if (ok) setLive('err') }
      } else if (ok) setLive('idle')
      const seen = new Set<string>(); const all: { value: string; label: string }[] = []
      for (const v of [...known.filter(k => k.is_iri), ...extra]) if (!seen.has(v.value)) { seen.add(v.value); all.push({ value: v.value, label: v.label }) }
      if (ok) { setItems(all); rememberValueLabels(all.map(x => [x.value, x.label] as const)) }
    })()
    return () => { ok = false }
  }, [ctx.pid, ctx.lang, ctx.endpointId, ctx.inline, node.classIri])
  return (
    <div className={`qf qf-ent ${isActive(f) ? '' : 'idle'}`}>
      <span className="qw">{f.negate ? t('q.f.butnot') : t('q.f.where')}</span>
      <span className="qf-lead">{t('q.f.oneof.lead', { c: node.label })}</span>
      <ValueChecklist objects items={items} value={f.value} onChange={v => onChange({ ...f, value: v })}
        extra={<span className="muted tiny">{t('q.f.oneof.src', { n: items.length })}{live === 'ok' ? ' · ' + t('q.f.oneof.live') : live === 'err' ? ' · ' + t('q.f.oneof.liveErr') : ''}</span>} />
      {tools}
      <button type="button" className={`qo ${f.negate ? 'on neg' : ''}`} aria-pressed={f.negate} onClick={() => onChange({ ...f, negate: !f.negate })} title={t('q.opt.not.tip')}><Icon name="ban" />{t('q.opt.not')}</button>
      <IconButton icon="xmark" label={t('q.remove')} onClick={onRemove} />
    </div>
  )
}
