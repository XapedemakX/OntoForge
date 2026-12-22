/**
 * Recherche guidée : classe racine, critères reliés par ET / OU à chaque jointure (racine comprise), NON par critère, conditions
 * sur une classe liée (chemin de 1 à 3 relations, critères sur la classe d'arrivée), colonnes repliables, tri, limite.
 * Édition : `guided.ts` (pur) ; navigation : `Vocabulary.forClass` ; validation et SPARQL : `validateTree`, `toSparql` du cœur.
 */
import { createContext, Fragment, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { MAX_PATH_HOPS, suggest, toSparql, validateTree, type ClassView, type VocabItem } from '@qgi/core'
import { detail } from '../events.js'
import {
  LIMITS, addFilter, addGroup, addRelated, canAdd, canNest, extendPath, filterKinds, groupWithNext, isActive, linkedClasses, locate, move, moveColumn, newDraft,
  patch, popHop, remove, toTree, toggleColumn, toggleOp, ungroup, type Box, type Draft, type FilterNode, type GroupNode, type Hop, type Node, type Op,
  type RelatedNode,
} from '../guided.js'
import { useQgi } from './context.js'
import { Icon } from './icons.js'
import { CodeOut } from './CodeOut.js'
import { HostOutputs } from './HostOutputs.js'
import { ProposedValues } from './ProposedValues.js'
import { Results } from './Results.js'
import { useRun } from './useRun.js'

const COLS_KEY = 'qgi.cols.open.v1'
const readPref = (): boolean | null => { try { const v = globalThis.localStorage?.getItem(COLS_KEY); return v === '1' ? true : v === '0' ? false : null } catch { return null } }
const writePref = (b: boolean) => { try { globalThis.localStorage?.setItem(COLS_KEY, b ? '1' : '0') } catch { /* stockage indisponible */ } }

/* ---------- focus après une action (I2, revue mobile) : jamais sur <body> quand l'élément actif disparaît ---------- */
type FocusPick = (root: HTMLElement) => HTMLElement | null | undefined
const FocusAfter = createContext<(f: FocusPick) => void>(() => {})
const FOCUSABLE = 'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])'
const boxEl = (root: HTMLElement, box: Box): HTMLElement | null => root.querySelector<HTMLElement>(`[data-box="${box ?? 'top'}"]`)
const nodesOf = (b: HTMLElement | null): HTMLElement[] => (b ? [...b.querySelectorAll<HTMLElement>(':scope > [data-node]')] : [])
const firstIn = (el: Element | null | undefined): HTMLElement | null => el?.querySelector<HTMLElement>(FOCUSABLE) ?? null
const addBtn = (b: Element | null | undefined): HTMLElement | null => b?.querySelector<HTMLElement>(':scope > .qgi-add-ops button:not([disabled])') ?? null
const nodeEl = (root: HTMLElement, id: string): HTMLElement | null => root.querySelector<HTMLElement>(`[data-node="${id}"]`)

function useView() {
  const { vocab, labelsLang } = useQgi()
  const sg = useMemo(() => vocab.withLang(labelsLang), [vocab, labelsLang])
  const view = (c: string): ClassView | null => { try { return sg.forClass(c) } catch { return null } }
  return { sg, view }
}

export function GuidedMode({ draft, setDraft, onToFree, dropped = 0, onDismiss }: {
  draft: Draft | null; setDraft: (d: Draft | null) => void; onToFree?: (s: string) => void; dropped?: number; onDismiss?: () => void
}) {
  const { t, vocab, emit, cfg } = useQgi()
  const runner = useRun()
  const rootRef = useRef<HTMLDivElement>(null)
  const pending = useRef<FocusPick | null>(null)
  const focusAfter = useCallback((f: FocusPick) => { pending.current = f }, [])
  useEffect(() => {
    const f = pending.current
    if (!f || !rootRef.current) return
    pending.current = null
    f(rootRef.current)?.focus()
  })
  const [msg, setMsg] = useState('')
  const announce = (m: string) => { setMsg(''); window.setTimeout(() => setMsg(m), 30) }
  const out = useMemo(() => {
    if (!draft) return { tree: null, sparql: null, error: false }
    try {
      const tree = validateTree(toTree(draft))
      return { tree, sparql: toSparql(tree, vocab), error: false }
    } catch {
      return { tree: null, sparql: null, error: true }
    }
  }, [draft, vocab])
  useEffect(() => {
    if (draft) emit('qgi-query-change', detail.queryChange({ mode: 'guided', tree: out.tree as object | null, sparql: out.sparql }))
  }, [out]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!draft) {
    return (
      <div ref={rootRef}>
        <RootPicker onPick={(c) => { focusAfter((r) => r.querySelector<HTMLElement>('[data-testid=qgi-add-and]')); setDraft(newDraft(vocab, c, Math.min(cfg.limits.rows, 100))) }} />
      </div>
    )
  }
  const set = (f: (d: Draft) => Draft) => setDraft(f(draft))
  return (
    <FocusAfter.Provider value={focusAfter}>
    <div className="qgi-guided" data-testid="qgi-guided" ref={rootRef}>
      {dropped > 0 && (
        <p className="qgi-notice qgi-warn" role="status" data-testid="qgi-guided-dropped"><Icon name="info" /> <span>{t('qgi.toGuided.dropped', { n: dropped })}</span>
          {onDismiss && <button type="button" className="qgi-icon-btn" aria-label={t('qgi.close')} title={t('qgi.close')} onClick={onDismiss}><Icon name="close" /></button>}</p>
      )}
      <RootLine draft={draft} onChange={(c) => { focusAfter((r) => r.querySelector<HTMLElement>('[data-testid=qgi-root]')); setDraft(newDraft(vocab, c, draft.limit)) }} />
      <CondBox box={null} ops={draft.ops} items={draft.items} draft={draft} set={set} announce={announce} />
      <Columns draft={draft} set={set} />
      <div className="qgi-actions">
        <button type="button" className="qgi-btn qgi-primary" disabled={!out.sparql || runner.busy} onClick={() => void runner.run(out.sparql, false)} data-testid="qgi-guided-run">
          <Icon name="play" /><span>{t('qgi.run')}</span></button>
        <button type="button" className="qgi-btn qgi-ghost" onClick={() => { focusAfter((r) => r.querySelector<HTMLElement>('.qgi-root-pick input')); setDraft(null); runner.reset() }}><Icon name="close" /><span>{t('qgi.guided.reset')}</span></button>
        {out.error && <span className="qgi-notice qgi-warn" role="status" data-testid="qgi-guided-invalid"><Icon name="alert" /> {t('qgi.guided.invalid')}</span>}
      </div>
      <div className="qgi-sr" aria-live="polite" role="status">{msg}</div>
      <Results state={runner} tree={out.tree} />
      <HostOutputs tree={out.tree} sparql={out.sparql} />
      <CodeOut sparql={out.sparql} tree={out.tree} onToFree={onToFree} />
    </div>
    </FocusAfter.Provider>
  )
}

/* ---------- classe racine ---------- */
function RootPicker({ onPick, onCancel }: { onPick: (iri: string) => void; onCancel?: () => void }) {
  const { t, uid } = useQgi()
  const { sg } = useView()
  const [q, setQ] = useState('')
  const classes: VocabItem[] = useMemo(() => [...sg.classes.keys()].map((iri) => ({ kind: 'class' as const, iri, label: sg.label(iri), terms: [sg.label(iri), iri.replace(/^.*[#/]/, '')] }))
    .sort((a, b) => a.label.localeCompare(b.label)), [sg])
  // assez de classes pour s'y perdre : les plus utilisées d'abord (individus connus, puis nombre de relations)
  const top = useMemo(() => {
    if (classes.length <= 12) return []
    const use = (iri: string) => sg.classes.get(iri)?.known_individuals ?? 0
    const links = (iri: string) => { const n = sg.navigation.get(iri); return n ? (n.outgoing?.length ?? 0) + (n.incoming?.length ?? 0) : 0 }
    return [...classes].sort((a, b) => use(b.iri!) - use(a.iri!) || links(b.iri!) - links(a.iri!)).slice(0, 8)
  }, [classes, sg])
  const shown = q.trim() ? suggest(classes, q.trim(), { max: 200 }).map((s) => s.item) : classes
  const id = `${uid}-root-q`
  const chip = (c: VocabItem) => <button type="button" key={c.iri!} className="qgi-chip qgi-k-class" onClick={() => onPick(c.iri!)}><Icon name="square" />{c.label}</button>
  return (
    <div className="qgi-root-pick" role="group" aria-labelledby={id + '-l'} data-testid="qgi-root-picker">
      <p id={id + '-l'} className="qgi-lead">{t('qgi.guided.pick')}</p>
      <div className="qgi-combo"><Icon name="search" />
        <input id={id} type="text" className="qgi-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('qgi.guided.filterClasses')} aria-label={t('qgi.guided.filterClasses')} /></div>
      <div data-testid="qgi-classes">
        {!q.trim() && top.length > 0 ? (
          <>
            <h4>{t('qgi.guided.top')}</h4>
            <div className="qgi-chips" data-testid="qgi-classes-top">{top.map(chip)}</div>
            <h4>{t('qgi.guided.others')}</h4>
            <div className="qgi-chips">{classes.filter((c) => !top.includes(c)).map(chip)}</div>
          </>
        ) : <div className="qgi-chips">{shown.map(chip)}{shown.length === 0 && <span className="qgi-muted">{t('qgi.guided.noClass')}</span>}</div>}
      </div>
      {onCancel && <button type="button" className="qgi-btn qgi-ghost" onClick={onCancel}><Icon name="close" /><span>{t('qgi.cancel')}</span></button>}
    </div>
  )
}

function RootLine({ draft, onChange }: { draft: Draft; onChange: (c: string) => void }) {
  const { t } = useQgi()
  const { sg } = useView()
  const [swap, setSwap] = useState(false)
  return (
    <div className="qgi-rootline">
      <span className="qgi-word">{t('qgi.guided.lead')}</span>
      <button type="button" className="qgi-chip qgi-k-class qgi-strong" aria-expanded={swap} onClick={() => setSwap((s) => !s)} title={t('qgi.guided.change')} data-testid="qgi-root">
        <Icon name="square" />{sg.label(draft.rootClass)}<Icon name="chevronDown" /></button>
      {swap && <RootPicker onPick={(c) => { setSwap(false); onChange(c) }} onCancel={() => setSwap(false)} />}
    </div>
  )
}

/* ---------- critères (ET / OU à chaque jointure, groupes, conditions liées) ---------- */
type SetFn = (f: (d: Draft) => Draft) => void

function CondBox({ box, ops, items, draft, set, announce }: { box: Box; ops: Op[]; items: Node[]; draft: Draft; set: SetFn; announce: (m: string) => void }) {
  const { t } = useQgi()
  const focusAfter = useContext(FocusAfter)
  const [adding, setAdding] = useState<Op | null>(null)
  // après un ajout : premier champ du nouvel élément (le dernier de la boîte) ; groupe vide : son bouton d'ajout
  const focusLast = (group = false) => focusAfter((r) => {
    const ns = nodesOf(boxEl(r, box))
    const last = ns[ns.length - 1]
    return group ? addBtn(last?.querySelector('[data-box]')) ?? firstIn(last) : firstIn(last)
  })
  const opName = (o: Op) => t(o === 'and' ? 'qgi.and' : 'qgi.or')
  const here = locate(draft, box)
  const subj = here?.subject ?? null
  const nest = canNest(draft, box)
  const full = !canAdd(draft)
  const top = box === null
  return (
    <div className={'qgi-box' + (top ? ' qgi-top' : '')} role="group" aria-label={t(top ? 'qgi.guided.criteria' : 'qgi.guided.inner')} data-testid={top ? 'qgi-criteria' : 'qgi-inner'} data-depth={here?.depth ?? 1} data-box={box ?? 'top'}>
      {items.map((it, i) => (
        <Fragment key={it.id}>
          {i > 0 && (() => {
            const op = ops[i - 1] ?? 'and'
            const next: Op = op === 'and' ? 'or' : 'and'
            return <button type="button" className={'qgi-op qgi-op-' + op} data-testid="qgi-op" aria-label={t('qgi.op.aria', { op: opName(op), next: opName(next) })}
              onClick={() => { set((d) => toggleOp(d, box, i)); announce(t('qgi.op.done', { op: opName(next) })) }}>{opName(op)}</button>
          })()}
          {it.kind === 'filter' ? <FilterRow f={it} box={box} subj={subj} i={i} n={items.length} nest={nest} set={set} announce={announce} />
            : it.kind === 'related' ? <RelatedView r={it} box={box} i={i} n={items.length} nest={nest} draft={draft} set={set} announce={announce} />
              : <GroupView g={it} box={box} i={i} n={items.length} nest={nest} draft={draft} set={set} announce={announce} />}
        </Fragment>
      ))}
      {items.length === 0 && <p className="qgi-muted qgi-small">{t(top ? 'qgi.guided.none' : 'qgi.guided.innerNone')}</p>}
      <div className="qgi-add-ops" role="group" aria-label={t('qgi.guided.add')}>
        {(items.length ? (['and', 'or'] as Op[]) : (['and'] as Op[])).map((o) => (
          <button key={o} type="button" className={'qgi-btn qgi-add qgi-add-' + o + (adding === o ? ' qgi-on' : '')} aria-expanded={adding === o} disabled={full}
            data-testid={`qgi-add-${o}${top ? '' : '-inner'}`} onClick={() => setAdding((a) => (a === o ? null : o))}>
            <Icon name="plus" /><span>{items.length ? t(o === 'and' ? 'qgi.add.and' : 'qgi.add.or') : t('qgi.add.first')}</span></button>
        ))}
        {full && <span className="qgi-muted qgi-small">{t('qgi.guided.full')}</span>}
      </div>
      {adding && <AddPanel subj={subj} nest={nest} onClose={() => { focusAfter((r) => addBtn(boxEl(r, box))); setAdding(null) }}
        onAttr={(prop, vk, label) => { focusLast(); set((d) => addFilter(d, box, prop, vk, adding)); setAdding(null); announce(t('qgi.guided.added', { p: label })) }}
        onRel={(hop, label) => { focusLast(); set((d) => addRelated(d, box, hop, adding)); setAdding(null); announce(t('qgi.guided.relAdded', { p: label })) }}
        onGroup={() => { focusLast(true); set((d) => addGroup(d, box, adding)); setAdding(null); announce(t('qgi.guided.groupAdded')) }} />}
    </div>
  )
}

/** Choix d'un attribut (critère), de l'entité elle-même (« est l'un de »), d'une relation puis de sa classe d'arrivée (condition
 * liée), ou d'un groupe (parenthèses). */
function AddPanel({ subj, nest, onAttr, onRel, onGroup, onClose }: {
  subj: string | null; nest: boolean; onAttr: (prop: string | null, valueKind: string, label: string) => void; onRel: (hop: Hop, label: string) => void
  onGroup: () => void; onClose: () => void
}) {
  const { t } = useQgi()
  const { sg, view } = useView()
  const v = subj ? view(subj) : null
  const [pick, setPick] = useState<{ iri: string; label: string; inverse: boolean; targets: string[] } | null>(null)
  const edges = v ? [...v.outgoing, ...v.incoming] : []
  return (
    <div className="qgi-addpanel" role="region" aria-label={t('qgi.guided.add')} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }} data-testid="qgi-addpanel">
      {pick ? (
        <div>
          <p className="qgi-muted">{t('qgi.guided.target', { p: pick.label })}</p>
          <div className="qgi-chips">{pick.targets.map((c) => (
            <button type="button" key={c} className="qgi-chip qgi-k-class" onClick={() => onRel({ property_iri: pick.iri, inverse: pick.inverse, to_class_iri: c }, pick.label)}><Icon name="square" />{sg.label(c)}</button>))}</div>
          <button type="button" className="qgi-btn qgi-ghost" onClick={() => setPick(null)}><Icon name="arrowLeft" /><span>{t('qgi.back')}</span></button>
        </div>
      ) : (
        <div className="qgi-add-cols">
          <div>
            <h4>{t('qgi.guided.attrs')}</h4>
            {!v && <p className="qgi-muted">{t('qgi.guided.noNav')}</p>}
            {v && <button type="button" className="qgi-item" onClick={() => onAttr(null, 'other', t('qgi.guided.oneOf'))} data-testid="qgi-add-entity">
              <Icon name="dot" /><span className="qgi-item-l">{t('qgi.guided.oneOf')}</span><span className="qgi-muted qgi-small">{t('qgi.guided.oneOf.hint')}</span></button>}
            {v?.data_properties.map((d) => (
              <button type="button" key={d.iri} className="qgi-item" onClick={() => onAttr(d.iri, d.value_kind, d.label)}>
                <Icon name="tag" /><span className="qgi-item-l">{d.label}</span><span className="qgi-muted qgi-small">{t('qgi.vk.' + d.value_kind)}</span></button>
            ))}
          </div>
          {nest && (
            <div>
              <h4>{t('qgi.guided.rels')}</h4>
              {v && edges.length === 0 && <p className="qgi-muted">{t('qgi.guided.noRel')}</p>}
              {edges.map((e) => {
                const targets = e.targets.map((x) => x.iri)
                return (
                  <button type="button" key={(e.inverse ? 'in' : 'out') + e.iri} className="qgi-item"
                    onClick={() => (targets.length === 1 ? onRel({ property_iri: e.iri, inverse: e.inverse, to_class_iri: targets[0] }, e.label) : setPick({ iri: e.iri, label: e.label, inverse: e.inverse, targets }))}>
                    <Icon name={e.inverse ? 'arrowLeft' : 'arrowRight'} /><span className="qgi-item-l">{e.label}</span>
                    <span className="qgi-muted qgi-small">{targets.slice(0, 3).map((x) => sg.label(x)).join(', ')}{targets.length > 3 ? '…' : ''}</span></button>
                )
              })}
              <h4>{t('qgi.guided.groupH')}</h4>
              <button type="button" className="qgi-item" onClick={onGroup} data-testid="qgi-add-group"><Icon name="list" /><span className="qgi-item-l">{t('qgi.guided.group')}</span>
                <span className="qgi-muted qgi-small">{t('qgi.guided.group.hint')}</span></button>
            </div>
          )}
        </div>
      )}
      <button type="button" className="qgi-btn qgi-ghost" onClick={onClose}><Icon name="close" /><span>{t('qgi.close')}</span></button>
    </div>
  )
}

function ItemTools({ id, box, i, n, nest, set, announce, negate, onNegate }: {
  id: string; box: Box; i: number; n: number; nest: boolean; set: SetFn; announce: (m: string) => void; negate: boolean; onNegate: () => void
}) {
  const { t } = useQgi()
  const focusAfter = useContext(FocusAfter)
  // après un retrait : le critère précédent (le suivant s'il n'y en a pas), sinon le bouton d'ajout de la boîte
  const focusAt = (k: number) => focusAfter((r) => { const b = boxEl(r, box); return firstIn(nodesOf(b)[Math.max(0, k)]) ?? addBtn(b) })
  return (
    <span className="qgi-tools">
      <button type="button" className={'qgi-btn qgi-toggle' + (negate ? ' qgi-on qgi-neg' : '')} aria-pressed={negate} onClick={onNegate} title={t('qgi.not.tip')} data-testid="qgi-not"><Icon name="ban" /><span>{t('qgi.not')}</span></button>
      <button type="button" className="qgi-icon-btn" aria-label={t('qgi.up')} title={t('qgi.up')} disabled={i === 0} onClick={() => { focusAfter((r) => { const b = nodeEl(r, id)?.querySelector<HTMLElement>('[data-move=up]'); return b && !b.hasAttribute('disabled') ? b : nodeEl(r, id)?.querySelector<HTMLElement>('[data-move=down]') }); set((d) => move(d, box, id, -1)); announce(t('qgi.moved', { n: i, of: n })) }} data-move="up"><Icon name="arrowUp" /></button>
      <button type="button" className="qgi-icon-btn" aria-label={t('qgi.down')} title={t('qgi.down')} disabled={i === n - 1} onClick={() => { focusAfter((r) => { const b = nodeEl(r, id)?.querySelector<HTMLElement>('[data-move=down]'); return b && !b.hasAttribute('disabled') ? b : nodeEl(r, id)?.querySelector<HTMLElement>('[data-move=up]') }); set((d) => move(d, box, id, 1)); announce(t('qgi.moved', { n: i + 2, of: n })) }} data-move="down"><Icon name="arrowDown" /></button>
      {nest && i < n - 1 && <button type="button" className="qgi-icon-btn" aria-label={t('qgi.groupNext')} title={t('qgi.groupNext')} onClick={() => { focusAt(i); set((d) => groupWithNext(d, box, i)); announce(t('qgi.grouped')) }} data-testid="qgi-group-next"><Icon name="link" /></button>}
      <button type="button" className="qgi-icon-btn" aria-label={t('qgi.remove')} title={t('qgi.remove')} onClick={() => { focusAt(i - 1); set((d) => remove(d, box, id)); announce(t('qgi.removed')) }} data-testid="qgi-remove"><Icon name="close" /></button>
    </span>
  )
}

/* ---------- un critère ---------- */
function FilterRow({ f, box, subj, i, n, nest, set, announce }: { f: FilterNode; box: Box; subj: string | null; i: number; n: number; nest: boolean; set: SetFn; announce: (m: string) => void }) {
  const { t } = useQgi()
  const { sg, view } = useView()
  const label = f.prop === null ? t('qgi.guided.oneOf') : (subj ? view(subj)?.data_properties.find((d) => d.iri === f.prop)?.label : null) ?? sg.label(f.prop)
  const up = (p: Partial<FilterNode>) => set((d) => patch(d, f.id, p))
  const kinds = f.prop === null ? (['in_values'] as FilterNode['fkind'][]) : filterKinds(f.valueKind)
  const range = f.fkind === 'number_range' || f.fkind === 'date_range'
  const inputType = f.valueKind === 'number' ? 'number' : f.valueKind === 'date' ? 'date' : 'text'
  const known = f.prop === null && subj ? [...sg.individuals.values()].filter((x) => (x.types ?? []).some((ty) => sg.up(ty).has(subj))).slice(0, 200) : []
  return (
    <div className={'qgi-filter' + (isActive(f) ? '' : ' qgi-idle') + (f.negate ? ' qgi-negated' : '')} data-testid="qgi-filter" data-node={f.id}>
      <span className="qgi-word">{f.negate ? t('qgi.guided.whoseNot') : t('qgi.guided.whose')}</span>
      <span className="qgi-attr">{label}</span>
      {kinds.length > 1 && <select aria-label={t('qgi.f.kind')} value={f.fkind} onChange={(e) => up({ fkind: e.target.value as FilterNode['fkind'], value: '', value2: '' })}>
        {kinds.map((k) => <option key={k} value={k}>{t('qgi.fk.' + k)}</option>)}
      </select>}
      {range ? (
        <>
          <input type={f.fkind === 'date_range' ? 'date' : 'number'} aria-label={t('qgi.f.from')} value={f.value} onChange={(e) => up({ value: e.target.value })} />
          <span className="qgi-word">{t('qgi.f.to')}</span>
          <input type={f.fkind === 'date_range' ? 'date' : 'number'} aria-label={t('qgi.f.upto')} value={f.value2} onChange={(e) => up({ value2: e.target.value })} />
        </>
      ) : f.fkind === 'in_values' && known.length ? (
        <CheckList items={known.map((x) => ({ iri: x.iri, text: sg.label(x.iri) }))} value={f.value} name={t('qgi.f.list')} onChange={(value) => up({ value })} />
      ) : f.fkind === 'in_values' ? (
        <textarea rows={2} aria-label={t('qgi.f.list')} placeholder={t(f.isIri ? 'qgi.f.list.iri' : 'qgi.f.list.ph')} value={f.value} onChange={(e) => up({ value: e.target.value })} maxLength={20000} />
      ) : f.valueKind === 'boolean' ? (
        <select aria-label={t('qgi.f.value')} value={f.value} onChange={(e) => up({ value: e.target.value })}>
          <option value="">…</option><option value="true">{t('qgi.f.true')}</option><option value="false">{t('qgi.f.false')}</option></select>
      ) : (
        <input type={f.fkind === 'lang' || f.fkind === 'regex' ? 'text' : inputType} aria-label={t('qgi.f.value')} maxLength={200}
          placeholder={f.fkind === 'lang' ? 'fr' : t('qgi.f.value')} value={f.value} onChange={(e) => up({ value: e.target.value })} data-testid="qgi-filter-value" />
      )}
      {f.prop !== null && subj && (f.fkind === 'text_contains' || f.fkind === 'equals' || f.fkind === 'in_values') && (
        <ProposedValues classIri={subj} propertyIri={f.prop} q={f.fkind === 'in_values' ? '' : f.value}
          onPick={(v) => up({ value: f.fkind === 'in_values' ? [...f.value.split('\n').map((x) => x.trim()).filter((x) => x && x !== v), v].join('\n') : v })} />
      )}
      <ItemTools id={f.id} box={box} i={i} n={n} nest={nest} set={set} announce={announce} negate={f.negate}
        onNegate={() => { up({ negate: !f.negate }); announce(t(!f.negate ? 'qgi.not.on' : 'qgi.not.off')) }} />
    </div>
  )
}

/* ---------- groupe (parenthèses) ---------- */
function GroupView({ g, box, i, n, nest, draft, set, announce }: { g: GroupNode; box: Box; i: number; n: number; nest: boolean; draft: Draft; set: SetFn; announce: (m: string) => void }) {
  const { t } = useQgi()
  const focusAfter = useContext(FocusAfter)
  return (
    <div className={'qgi-group' + (g.negate ? ' qgi-negated' : '')} data-testid="qgi-group" data-node={g.id}>
      <div className="qgi-related-hd">
        <span className="qgi-word">{g.negate ? t('qgi.guided.notGroup') : t('qgi.guided.group')}</span>
        <button type="button" className="qgi-btn qgi-ghost" onClick={() => { focusAfter((r) => { const b = boxEl(r, box); return firstIn(nodesOf(b)[i]) ?? addBtn(b) }); set((d) => ungroup(d, box, g.id)); announce(t('qgi.ungrouped')) }} data-testid="qgi-ungroup"><Icon name="close" /><span>{t('qgi.ungroup')}</span></button>
        <ItemTools id={g.id} box={box} i={i} n={n} nest={nest} set={set} announce={announce} negate={g.negate}
          onNegate={() => { set((d) => patch(d, g.id, { negate: !g.negate })); announce(t(!g.negate ? 'qgi.not.on' : 'qgi.not.off')) }} />
      </div>
      <CondBox box={g.id} ops={g.ops} items={g.items} draft={draft} set={set} announce={announce} />
    </div>
  )
}

/* ---------- condition sur une classe liée ---------- */
function RelatedView({ r, box, i, n, nest, draft, set, announce }: { r: RelatedNode; box: Box; i: number; n: number; nest: boolean; draft: Draft; set: SetFn; announce: (m: string) => void }) {
  const { t } = useQgi()
  const { sg, view } = useView()
  const focusAfter = useContext(FocusAfter)
  const focusNode = () => focusAfter((root) => firstIn(nodeEl(root, r.id)))
  const [hop, setHop] = useState(false)
  const end = r.path[r.path.length - 1].to_class_iri
  const endView = end ? view(end) : null
  return (
    <div className={'qgi-related' + (r.negate ? ' qgi-negated' : '')} data-testid="qgi-related" data-node={r.id}>
      <div className="qgi-related-hd">
        <span className="qgi-word">{r.negate ? t('qgi.guided.noneLinked') : t('qgi.guided.linked')}</span>
        <span className="qgi-path" role="group" aria-label={t('qgi.guided.path')}>
          {r.path.map((h, k) => (
            <Fragment key={k}>
              <span className="qgi-edge">{h.inverse && <Icon name="arrowLeft" />}<span>{sg.label(h.property_iri)}</span>{!h.inverse && <Icon name="arrowRight" />}</span>
              {h.to_class_iri && <span className="qgi-chip qgi-k-class qgi-static"><Icon name="square" />{sg.label(h.to_class_iri)}</span>}
            </Fragment>
          ))}
        </span>
        {r.path.length < MAX_PATH_HOPS && endView && <button type="button" className={'qgi-btn qgi-ghost' + (hop ? ' qgi-on' : '')} aria-expanded={hop} onClick={() => setHop((x) => !x)}><Icon name="plus" /><span>{t('qgi.guided.addHop')}</span></button>}
        {r.path.length > 1 && <button type="button" className="qgi-btn qgi-ghost" onClick={() => { focusNode(); set((d) => popHop(d, r.id)); announce(t('qgi.guided.hopRemoved')) }}><Icon name="arrowLeft" /><span>{t('qgi.guided.popHop')}</span></button>}
        <ItemTools id={r.id} box={box} i={i} n={n} nest={nest} set={set} announce={announce} negate={r.negate}
          onNegate={() => { set((d) => patch(d, r.id, { negate: !r.negate })); announce(t(!r.negate ? 'qgi.not.on' : 'qgi.not.off')) }} />
      </div>
      {hop && endView && (
        <div className="qgi-addpanel" role="region" aria-label={t('qgi.guided.addHop')}>
          {[...endView.outgoing, ...endView.incoming].flatMap((e) => e.targets.map((x) => (
            <button type="button" key={(e.inverse ? 'in' : 'out') + e.iri + x.iri} className="qgi-item"
              onClick={() => { focusNode(); set((d) => extendPath(d, r.id, { property_iri: e.iri, inverse: e.inverse, to_class_iri: x.iri })); setHop(false); announce(t('qgi.guided.hopAdded', { p: e.label })) }}>
              <Icon name={e.inverse ? 'arrowLeft' : 'arrowRight'} /><span className="qgi-item-l">{e.label}</span><span className="qgi-muted qgi-small">{sg.label(x.iri)}</span></button>)))}
        </div>
      )}
      <CondBox box={r.id} ops={r.ops} items={r.items} draft={draft} set={set} announce={announce} />
    </div>
  )
}

/* ---------- colonnes, tri, limite (zone repliable mémorisée) ---------- */
function Columns({ draft, set }: { draft: Draft; set: (f: (d: Draft) => Draft) => void }) {
  const { t, cfg } = useQgi()
  const { sg, view } = useView()
  const focusAfter = useContext(FocusAfter)
  // une colonne déplacée au bout désactive son bouton : le focus passe à l'autre flèche de la même colonne
  const focusMove = (key: string, dir: 'left' | 'right') => focusAfter((r) => {
    const li = [...r.querySelectorAll<HTMLElement>('.qgi-shown > li[data-col]')].find((x) => x.dataset.col === key)
    const same = li?.querySelector<HTMLElement>(`[data-move=${dir}]`)
    return same && !same.hasAttribute('disabled') ? same : li?.querySelector<HTMLElement>(`[data-move=${dir === 'left' ? 'right' : 'left'}]`)
  })
  const bodyId = useId()
  const limits = [...new Set([...LIMITS.filter((n) => n <= cfg.limits.rows), cfg.limits.rows, draft.limit])].sort((a, b) => a - b)
  const [pref, setPref] = useState<boolean | null>(readPref)
  const open = pref ?? draft.columns.length === 0
  const linked = linkedClasses(draft)
  const sources = [{ var: draft.rootVar, class_iri: draft.rootClass }, ...linked]
  const attrsOf = (c: string) => (view(c)?.data_properties ?? []).filter((d) => !d.synthetic)
  const from = (v: string) => sources.find((x) => x.var === v)
  const title = (c: { var: string; property_iri: string | null; label: boolean }) => {
    const src = from(c.var)
    const cls = src ? sg.label(src.class_iri) : c.var
    const own = c.label ? t('qgi.cols.label') : c.property_iri ? sg.label(c.property_iri) : null
    return own === null ? cls : c.var === draft.rootVar ? own : `${cls} · ${own}`
  }
  const has = (v: string, p: string | null, label: boolean) => draft.columns.some((c) => c.var === v && c.property_iri === p && c.label === label)
  const col = (v: string, p: string | null, label: boolean) => ({ var: v, property_iri: p, label })
  const keyOf = (c: { var: string; property_iri: string | null; label?: boolean }) => `${c.var}|${c.property_iri}|${c.label ?? false}`
  const orderOf = (d: Draft, k: string): Draft['order'] => { const c = d.columns.find((x) => keyOf(x) === k); return c ? { var: c.var, property_iri: c.property_iri, desc: d.order?.desc ?? false } : null }
  const orderKey = draft.order ? keyOf(draft.order) : '-'
  return (
    <section className="qgi-cols" aria-label={t('qgi.cols')} data-testid="qgi-cols">
      <h3 className="qgi-cols-hd">
        <button type="button" className="qgi-cols-toggle" aria-expanded={open} aria-controls={bodyId} data-testid="qgi-cols-toggle"
          onClick={() => { setPref(!open); writePref(!open) }}>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} /><Icon name="table" /><span>{t('qgi.cols')}</span>
          <span className="qgi-muted qgi-small" data-testid="qgi-cols-count">{t('qgi.cols.count', { n: draft.columns.length })}</span>
        </button>
      </h3>
      <div id={bodyId} hidden={!open} className="qgi-cols-bd" data-testid="qgi-cols-body">
        <ol className="qgi-shown" aria-label={t('qgi.cols.shown')}>
          {draft.columns.map((c, i) => (
            <li key={keyOf(c)} data-col={keyOf(c)} className={from(c.var) ? undefined : 'qgi-muted'}>
              <span>{title(c)}{!from(c.var) && ` (${t('qgi.cols.off')})`}</span>
              <button type="button" className="qgi-icon-btn" aria-label={t('qgi.cols.left')} disabled={i === 0} data-move="left" onClick={() => { focusMove(keyOf(c), 'left'); set((d) => moveColumn(d, i, -1)) }}><Icon name="arrowLeft" /></button>
              <button type="button" className="qgi-icon-btn" aria-label={t('qgi.cols.right')} disabled={i === draft.columns.length - 1} data-move="right" onClick={() => { focusMove(keyOf(c), 'right'); set((d) => moveColumn(d, i, 1)) }}><Icon name="arrowRight" /></button>
              <button type="button" className="qgi-icon-btn" aria-label={t('qgi.remove')} onClick={() => {
                focusAfter((r) => r.querySelectorAll<HTMLElement>('.qgi-shown li button[aria-label]')[Math.max(0, i - 1) * 3 + 2] ?? r.querySelector<HTMLElement>('.qgi-col-pick input'))
                set((d) => toggleColumn(d, c))
              }}><Icon name="close" /></button>
            </li>
          ))}
          {draft.columns.length === 0 && <li className="qgi-muted">{t('qgi.cols.empty')}</li>}
        </ol>
        {sources.map((s) => (
          <fieldset key={s.var} className="qgi-col-pick" data-testid="qgi-col-pick">
            <legend>{sg.label(s.class_iri)}</legend>
            <label className="qgi-check"><input type="checkbox" checked={has(s.var, null, false)} onChange={() => set((d) => toggleColumn(d, col(s.var, null, false)))} /><span>{t('qgi.cols.entity')}</span></label>
            <label className="qgi-check"><input type="checkbox" checked={has(s.var, null, true)} onChange={() => set((d) => toggleColumn(d, col(s.var, null, true)))} /><span>{t('qgi.cols.label')}</span></label>
            {attrsOf(s.class_iri).map((a) => <label key={a.iri} className="qgi-check"><input type="checkbox" checked={has(s.var, a.iri, false)} onChange={() => set((d) => toggleColumn(d, col(s.var, a.iri, false)))} /><span>{a.label}</span></label>)}
          </fieldset>
        ))}
        <div className="qgi-cols-opts">
          <label className="qgi-field"><span>{t('qgi.order')}</span>
            <select value={orderKey} onChange={(e) => set((d) => ({ ...d, order: orderOf(d, e.target.value) }))}>
              <option value="-">{t('qgi.order.none')}</option>
              {draft.columns.filter((c) => !c.label && from(c.var)).map((c) => <option key={keyOf(c)} value={keyOf(c)}>{title(c)}</option>)}
            </select></label>
          {draft.order && <button type="button" className="qgi-btn qgi-toggle qgi-on" aria-pressed={draft.order.desc} onClick={() => set((d) => ({ ...d, order: d.order ? { ...d.order, desc: !d.order.desc } : null }))}>
            <Icon name={draft.order.desc ? 'arrowDown' : 'arrowUp'} /><span>{draft.order.desc ? t('qgi.order.desc') : t('qgi.order.asc')}</span></button>}
          <label className="qgi-field"><span>{t('qgi.limit')}</span>
            <select value={draft.limit} onChange={(e) => set((d) => ({ ...d, limit: Number(e.target.value) }))}>{limits.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          <label className="qgi-check" title={t('qgi.sub.tip')}><input type="checkbox" checked={draft.subclasses} onChange={(e) => set((d) => ({ ...d, subclasses: e.target.checked }))} /><span>{t('qgi.sub')}</span></label>
        </div>
      </div>
    </section>
  )
}

/** Known values to tick. Those already ticked when it opens come first (the list scrolls); the order then stays put. */
function CheckList({ items, value, name, onChange }: { items: { iri: string; text: string }[]; value: string; name: string; onChange: (value: string) => void }) {
  const sel = value.split('\n').map((s) => s.trim()).filter(Boolean)
  const [first] = useState(() => new Set(sel))
  const ordered = [...items.filter((x) => first.has(x.iri)), ...items.filter((x) => !first.has(x.iri))]
  return <span className="qgi-checklist" role="group" aria-label={name}>
    {ordered.map((x) => {
      const on = sel.includes(x.iri)
      return <label key={x.iri} className="qgi-check"><input type="checkbox" checked={on}
        onChange={() => onChange((on ? sel.filter((s) => s !== x.iri) : [...sel, x.iri]).join('\n'))} /><span>{x.text}</span></label>
    })}
  </span>
}
