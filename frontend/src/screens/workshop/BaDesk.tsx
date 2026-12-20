// Poste du BA (animateur et scribe), maquette 1 : glossaire, terme en discussion et promotion, questions / points ouverts /
// règles, propositions des participants, Krakie (si l'assistant est activé pour ce projet sur ce poste).
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { api, labelOf, type Project } from '../../api'
import { useI18n } from '../../i18n'
import { Icon, Krakie, useToast } from '../../kit'
import { authorName, Avatar, Bump, Cov, KIND_ICON, KindTag, Prio, StatusChip, useAsk } from './common'
import { bindId, isTmp } from './boardWrites'
import { glossaryHints, levelCounts, PROMO_KINDS, REACTIONS, statusCounts, type PromoKind, type TermStatus } from './logic'
import { KrakiePanel, krakieOf } from './Krakie'
import { LifecyclePanel, PhantomChip } from './Lifecycle'
import { isPhantom, passportView, phaseName } from './logic'
import { ParticipantsPanel } from './Participants'
import * as vp from './viewPatches'
import { wapi, type Contribution, type InboxView, type OpenPoint, type Question, type Rule, type Session, type Term, type WorkshopView } from './wapi'

const XSD = 'http://www.w3.org/2001/XMLSchema#'
const RANGES = ['string', 'integer', 'decimal', 'date', 'dateTime', 'boolean']
export type Act = import('./Board').Act

interface Props {
  pid: string; p: Project; view: WorkshopView; inbox: InboxView | null; session: Session; scribe: boolean; ai: boolean
  act: Act; reload: () => Promise<void>; refreshProject: () => Promise<void>; fresh: { has: (id: string) => boolean }
  selected: string | null; setSelected: (id: string | null) => void
}

export function BaDesk(props: Props) {
  const { view, inbox } = props
  return (
    <div className="ws-work">
      <Glossary {...props} />
      <div className="ws-col">
        {/* panneau adapté à la phase (revue scout it1) ; sinon la fiche du terme et sa promotion */}
        {props.session.phase === 'framing' ? <FramingPanel {...props} />
          : <TermCard {...props} />}
        <Lists {...props} key={props.session.phase} />
      </div>
      <div className="ws-col">
        <Inbox {...props} pending={inbox?.pending ?? []} decided={inbox?.decided ?? []} />
        {/* L58 : Krakie a sa place sur le poste du BA (volume, « ton avis ? ») ; ses remarques sur le glossaire se taisent en silencieux */}
        <KrakiePanel pid={props.pid} view={view} session={props.session} scribe={props.scribe} act={props.act} />
        {krakieOf(props.session).volume !== 'silent' && <KrakieHints {...props} terms={view.glossary} />}
      </div>
    </div>
  )
}

/** Colonne de droite du mur (L58) : propositions des participants et Krakie, comme sur le poste du BA. */
export function BaSide(props: Props) {
  const { inbox } = props
  return <>
    <KrakiePanel pid={props.pid} view={props.view} session={props.session} scribe={props.scribe} act={props.act} />
    <Inbox {...props} pending={inbox?.pending ?? []} decided={inbox?.decided ?? []} />
  </>
}

// ---- glossaire ----------------------------------------------------------------------------------------------------------
function Glossary({ pid, view, scribe, act, selected, setSelected, fresh, session }: Props) {
  const { t } = useI18n()
  const [filter, setFilter] = useState<'all' | TermStatus>('all')
  const [term, setTerm] = useState('')
  const counts = statusCounts(view.glossary)
  const n = view.glossary.length || 1
  const shown = view.glossary.filter(x => filter === 'all' || x.status === filter)
  const add = async (e: FormEvent) => {
    e.preventDefault()
    const v = term.trim(); if (!v) return
    const tmp = vp.newTmpId('t')
    setTerm('')   // L63 : le terme est dans la liste tout de suite (« en cours d'enregistrement ») ; le mot revient dans le champ si le serveur refuse
    setSelected(tmp)
    const ok = await act(async () => { const x = await wapi.create<Term>(pid, 'glossary', { term: v, status: 'heard', origin: { session_id: session.id } }); bindId(tmp, x.id); return x },
      undefined, { patch: vp.upsertTerm(vp.tmpTerm(tmp, v, session.id)), key: 'term:' + tmp, last: false, reconcile: (x: Term) => vp.upsertTerm(x) })
    if (!ok) { setTerm(c => c || v); setSelected(null) }
  }
  return (
    <section className="card fill" aria-labelledby="ws-g-h" data-testid="ws-glossary">
      <div className="hd"><h2 id="ws-g-h">{t('ws.glossary')}</h2><span className="ws-count">{view.glossary.length}</span></div>
      <form className="ws-add" onSubmit={add}>
        <input type="text" value={term} onChange={e => setTerm(e.target.value)} placeholder={t('ws.addTermPh')} aria-label={t('ws.addTerm')} disabled={!scribe} maxLength={view.limits.text?.term ?? 120} data-testid="ws-add-term" />
        <button className="btn" type="submit" disabled={!scribe || !term.trim()} aria-label={t('ws.addTerm')}><Icon name="plus" /></button>
      </form>
      <div className="ws-filt" role="group" aria-label={t('ws.filter')}>
        {(['all', 'heard', 'defined', 'validated'] as const).map(k => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{k === 'all' ? t('ws.filterAll', { n: view.glossary.length }) : t('ws.filter.' + k, { n: counts[k] })}</button>))}
      </div>
      <ul className="ws-terms" role="listbox" aria-label={t('ws.glossary')}>
        {shown.map(x => {
          const v = view.votes[x.id]?.votes ?? 0
          const promoted = x.promoted && x.promotion_state === 'active'
          return (
            <li key={x.id} role="option" aria-selected={selected === x.id} aria-busy={isTmp(x.id) || undefined} tabIndex={0} className={fresh.has(x.id) ? 'ws-fresh ws-arrive' : undefined}
              onClick={() => setSelected(x.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(x.id) } }}>
              <span className="t"><span>{x.term}</span><small>{x.definition || t('ws.noDef')}</small></span>
              {promoted ? <KindTag kind={x.promoted!.kind} /> : <StatusChip s={x.status} />}
              {session.lifecycle_enabled && isPhantom(x) && <PhantomChip />}
              <span className="ws-votes" title={t('ws.votesN', { n: v })}><Icon name="thumbs-up" />{v || '·'}</span>
            </li>)
        })}
        {!shown.length && <li className="muted" style={{ cursor: 'default' }}>{t('ws.glossaryEmpty')}</li>}
      </ul>
      <div className="ws-gfoot">
        <div className="ws-stack" aria-hidden="true"><span className="v" style={{ width: (100 * counts.validated / n) + '%' }} /><span className="d" style={{ width: (100 * counts.defined / n) + '%' }} /><span className="h" style={{ width: (100 * counts.heard / n) + '%' }} /></div>
        <div className="ws-legend"><span className="ws-st validated">{t('ws.nValidated', { n: counts.validated })}</span><span className="ws-st defined">{t('ws.nDefined', { n: counts.defined })}</span><span className="ws-st heard">{t('ws.nHeard', { n: counts.heard })}</span></div>
      </div>
    </section>
  )
}

// ---- terme en discussion et promotion -----------------------------------------------------------------------------------
function TermCard(props: Props) {
  const { pid, view, act, selected, setSelected, session } = props
  const { t } = useI18n()
  const x = view.glossary.find(g => g.id === selected) ?? null
  const scribe = props.scribe && !(x && isTmp(x.id))   // L63 : un terme encore en cours de création se modifie dès que son identifiant est arrivé
  const [askNode, ask] = useAsk()
  if (!x) return <section className="card ws-fiche"><div className="bd muted" style={{ padding: 16 }}>{t('ws.pickTerm')}</div></section>
  const onScreen = session.focus?.kind === 'term' && session.focus.id === x.id
  const save = (field: string, value: unknown) => act(() => wapi.update(pid, 'glossary', x.id, { [field]: value }), undefined, { patch: vp.setTermFields(x.id, { [field]: value } as Partial<Term>), key: 'term:' + x.id + ':' + field })
  const tl = view.votes[x.id]
  const names = tl?.names
  const who = (arr?: string[]) => (arr && arr.length ? arr.join(', ') : '')
  return (
    <>
      {askNode}
      <section className="card ws-fiche" aria-labelledby="ws-f-h" data-testid="ws-term-card" key={x.id}>
        <div className="top">
          <div className="grow" style={{ minWidth: 0 }}>
            <h1 id="ws-f-h">{x.term}</h1>
            <div className="origin">{x.origin.author ? t('ws.origin', { who: x.origin.author, phase: x.origin.phase ? phaseName(x.origin.phase, session.agenda, b => t('ws.phase.' + b), t('ws.phaseRemoved')) : '—' }) : t('ws.originNoAuthor', { phase: x.origin.phase ? phaseName(x.origin.phase, session.agenda, b => t('ws.phase.' + b), t('ws.phaseRemoved')) : '—' })}</div>
          </div>
          <div className="ws-stepper" role="group" aria-label={t('ws.statusLabel')}>
            {(['heard', 'defined', 'validated'] as const).map(s => (
              <button key={s} type="button" aria-pressed={x.status === s} disabled={!scribe} title={t('ws.statusHelp.' + s)} onClick={() => void save('status', s)}>{s === 'validated' && <Icon name="check" />} {t('ws.status.' + s)}</button>))}
          </div>
          <button type="button" className={'ws-onscreen' + (onScreen ? '' : ' off')} disabled={!scribe} aria-pressed={onScreen} data-testid="ws-focus"
            onClick={() => { const focus = onScreen ? null : { kind: 'term' as const, id: x.id }; void act(() => wapi.updateSession(pid, session.id, { focus }), undefined, { patch: vp.setFocus(session.id, focus), key: 'session:' + session.id + ':focus' }) }}>
            <Icon name="display" />{onScreen ? t('ws.onScreen') : t('ws.project')}</button>
        </div>
        <div className="ws-fields">
          <Txt label={t('ws.f.definition')} value={x.definition} multi disabled={!scribe} max={view.limits.text?.definition} onSave={v => save('definition', v)} />
          <Txt label={t('ws.f.synonyms')} value={x.synonyms.join(', ')} disabled={!scribe} hint={t('ws.f.synonymsHint')} onSave={v => save('synonyms', v.split(',').map(s => s.trim()).filter(Boolean))} />
          <Txt label={t('ws.f.notConfused')} value={x.not_confused_with} disabled={!scribe} onSave={v => save('not_confused_with', v)} />
          <Txt label={t('ws.f.example')} value={x.example} disabled={!scribe} onSave={v => save('example', v)} />
          <Txt label={t('ws.f.counterExample')} value={x.counter_example ?? ''} disabled={!scribe} onSave={v => save('counter_example', v)} />
        </div>
        <div className="ws-reacts" aria-label={t('ws.reactions')}>
          <span>{t('ws.reactions')} :</span>
          <span className="r" title={who(names?.votes)}><Icon name="thumbs-up" /><Bump v={tl?.votes ?? 0} /></span>
          {REACTIONS.map(r => <span key={r} className="r" title={who(names?.[r])}><Icon name={REACT_ICON[r]} />{t('ws.react.' + r)} <Bump v={tl?.reactions?.[r] ?? 0} /></span>)}
          {names && names.votes.length > 0 && <span className="names" data-testid="ws-voters">{t('ws.votedBy', { names: who(names.votes) })}</span>}
          <span className="grow" />
          <button className="btn sm" type="button" disabled={!scribe} onClick={() => { const text = t('ws.opFromTerm', { term: x.term }), id = vp.newTmpId('o'); void act(async () => { const o = await wapi.create<OpenPoint>(pid, 'open-points', { text, origin: { session_id: session.id } }); bindId(id, o.id); return o }, t('ws.opAdded'),
              { patch: vp.upsertOpenPoint({ id, text, owner: '', status: 'open', resolution: '', origin: { session_id: session.id, phase: null, author: '', at: null } }), key: 'open_point:' + id, last: false, reconcile: (o: OpenPoint) => vp.upsertOpenPoint(o) }) }}><Icon name="flag" />{t('ws.toOpenPoint')}</button>
          <button className="btn sm ghost danger" type="button" disabled={!scribe} aria-label={t('ws.deleteTerm')} title={t('ws.deleteTerm')}
            onClick={() => void ask({ message: t('ws.deleteTermQ', { term: x.term }), ok: t('common.delete'), danger: true }).then(v => { if (v) { setSelected(null); void act(async () => { await wapi.remove(pid, 'glossary', x.id) }, undefined, { patch: vp.removeTerm(x.id), key: 'term:' + x.id, last: false }) } })}><Icon name="trash" /></button>
        </div>
      </section>
      <Passport {...props} x={x} />
      {session.lifecycle_enabled && x.promoted && x.promotion_state === 'active' && <LifecyclePanel pid={pid} session={session} x={x} scribe={scribe} act={act} />}
      <Promote {...props} x={x} />
    </>
  )
}
/** « Passeport ou tampon ? » (L58, phase 1) : les deux questions d'or du framework, la suggestion, la décision du groupe.
 *  D-L60-06 : option cycle de vie éteinte, ni questions ni suggestion ; seule la décision concept ou attribut reste. */
function Passport({ pid, view, session, scribe, act, x }: Props & { x: Term }) {
  const { t } = useI18n()
  const lc = !!session.lifecycle_enabled
  const g = x.granularity ?? { lifecycle: null, independent_links: null, decision: null, attribute_of: null }
  const put = (patch: Partial<NonNullable<Term['granularity']>>) => act(() => wapi.update(pid, 'glossary', x.id, { granularity: patch }), undefined, { patch: vp.setTermFields(x.id, { granularity: { ...g, ...patch } }), key: 'term:' + x.id + ':granularity' })
  const { questions, suggestion: sugg } = passportView(g, lc)
  const yn = (k: 'lifecycle' | 'independent_links') => (
    <div className="ws-pp-q" key={k}><span>{t('ws.pp.q.' + k)}</span>
      <div className="seg" role="group" aria-label={t('ws.pp.q.' + k)}>
        {([true, false] as const).map(v => <button key={String(v)} type="button" aria-pressed={g[k] === v} disabled={!scribe} onClick={() => void put({ [k]: g[k] === v ? null : v })} data-testid={'ws-pp-' + k + '-' + (v ? 'yes' : 'no')}>{t(v ? 'ws.pp.yes' : 'ws.pp.no')}</button>)}
      </div></div>)
  return (
    <section className="card ws-pp" aria-labelledby="ws-pp-h" data-testid="ws-passport">
      <div className="hd"><h2 id="ws-pp-h">{t(lc ? 'ws.pp.title' : 'ws.pp.titleNoLc')}</h2><span className="grow" />{lc && <span className="muted" style={{ fontSize: 12 }}>{t('ws.pp.sub')}</span>}</div>
      <div className="bd">
        {questions.map(yn)}
        <div className="ws-pp-dec">
          {sugg && !g.decision && <span className="muted">{t('ws.pp.suggest', { what: t('ws.pp.' + sugg) })}</span>}
          <div className="seg" role="group" aria-label={t('ws.pp.decision')}>
            {(['concept', 'attribute'] as const).map(d => <button key={d} type="button" aria-pressed={g.decision === d} disabled={!scribe} onClick={() => void put({ decision: g.decision === d ? null : d })} data-testid={'ws-pp-' + d}>
              <Icon name={d === 'concept' ? 'passport' : 'stamp'} />{t('ws.pp.' + d)}</button>)}
          </div>
          {g.decision === 'attribute' && <label className="f"><span>{t('ws.pp.of')}</span>
            <select value={g.attribute_of ?? ''} disabled={!scribe} onChange={e => void put({ attribute_of: e.target.value || null })}>
              <option value="">{t('ws.choose')}</option>{view.glossary.filter(o => o.id !== x.id).map(o => <option key={o.id} value={o.id}>{o.term}</option>)}</select></label>}
        </div>
      </div>
    </section>
  )
}
export const REACT_ICON: Record<string, string> = { agree: 'check', disagree: 'xmark', unclear: 'circle-question', important: 'star' }

function Txt({ label, value, onSave, multi, disabled, hint, max }: { label: string; value: string; onSave: (v: string) => void; multi?: boolean; disabled?: boolean; hint?: string; max?: number }) {
  const [v, setV] = useState(value)
  const [base, setBase] = useState(value)
  if (value !== base) { setBase(value); setV(value) }   // valeur changée par le serveur
  const commit = () => { if (v !== value) onSave(v) }
  return (
    <>
      <span>{label}</span>
      {multi ? <textarea value={v} onChange={e => setV(e.target.value)} onBlur={commit} disabled={disabled} aria-label={label} maxLength={max} rows={2} />
        : <input type="text" value={v} onChange={e => setV(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} disabled={disabled} aria-label={label} title={hint} placeholder={hint} />}
    </>
  )
}

function Promote({ pid, p, x, scribe, act, reload, refreshProject }: Props & { x: Term }) {
  const { t, lang } = useI18n()
  const toast = useToast()
  const [kind, setKind] = useState<PromoKind>('class')
  const [f, setF] = useState<Record<string, string>>({})
  const onto = p.onto
  const classes = useMemo(() => Object.entries(onto.classes).map(([iri, e]) => ({ value: iri, label: labelOf(e, iri, lang) })).sort((a, b) => a.label.localeCompare(b.label)), [onto, lang])
  const dprops = useMemo(() => Object.entries(onto.datatype_properties).map(([iri, e]) => ({ value: iri, label: labelOf(e, iri, lang) })).sort((a, b) => a.label.localeCompare(b.label)), [onto, lang])
  const all = useMemo(() => [...classes, ...Object.entries(onto.object_properties).map(([iri, e]) => ({ value: iri, label: labelOf(e, iri, lang) })), ...dprops].sort((a, b) => a.label.localeCompare(b.label)), [classes, dprops, onto, lang])
  const lbl = (iri?: string) => all.find(o => o.value === iri)?.label ?? '…'
  const active = x.promoted && x.promotion_state === 'active'
  const set = (k: string, v: string) => setF(o => ({ ...o, [k]: v }))
  const need: Record<PromoKind, string[]> = { class: [], attribute: ['domain'], relation: ['domain', 'range'], enum_value: ['property'], link: ['iri'] }
  const ready = need[kind].every(k => f[k])
  const go = async () => {
    const body: Record<string, unknown> = { kind }
    for (const k of ['parent', 'domain', 'range', 'property', 'iri', 'value']) if (f[k]) body[k] = k === 'range' && kind === 'attribute' ? XSD + f[k] : f[k]
    await act(async () => {
      const r = await wapi.promote(pid, x.id, body)
      toast(t('ws.promoted', { term: x.term, kind: t('ws.kind.' + kind) }))
      for (const w of r.warnings) toast(w, { ms: 6000 })
      await Promise.all([reload(), refreshProject()])
    })
  }
  const phrase = (): ReactNode => {
    switch (kind) {
      case 'class': return <>{t('ws.ph.class1')} <b>{x.term}</b>{f.parent ? <> {t('ws.ph.sortOf')} <b>{lbl(f.parent)}</b></> : null}</>
      case 'attribute': return <><b>{x.term}</b> {t('ws.ph.attr')} <b>{lbl(f.domain)}</b></>
      case 'relation': return <>{t('ws.ph.a')} <b>{lbl(f.domain)}</b> <em>{x.term}</em> {t('ws.ph.a2')} <b>{lbl(f.range)}</b></>
      case 'enum_value': return <><b>{f.value || x.term}</b> {t('ws.ph.enum')} <b>{lbl(f.property)}</b></>
      case 'link': return <><b>{x.term}</b> {t('ws.ph.link')} <b>{lbl(f.iri)}</b></>
    }
  }
  return (
    <section className="card ws-promo" aria-labelledby="ws-p-h" data-testid="ws-promote">
      <div className="hd"><h2 id="ws-p-h">{t('ws.promoQ', { term: x.term })}</h2><span className="muted" style={{ fontSize: 12 }}>{t('ws.promoNote')}</span></div>
      <div className="bd">
        {active ? (
          <div className="row"><span className="ws-done"><Icon name="circle-check" />{t('ws.inModel', { kind: t('ws.kind.' + x.promoted!.kind) })}</span>
            <span className="muted" style={{ fontSize: 12 }}>· {t('ws.undoHint')}</span><span className="grow" />
            <a className="btn sm ghost" href={`#/projet/${encodeURIComponent(pid)}/carte-metier`}>{t('ws.seeMap')} <Icon name="arrow-up-right-from-square" /></a></div>
        ) : <>
          {x.promotion_state === 'undone' && <div className="notice warn"><Icon name="rotate-left" />{t('ws.undone')}</div>}
          <div className="ws-kinds" role="group" aria-label={t('ws.kindLabel')}>
            {PROMO_KINDS.map(k => (
              <button key={k} type="button" aria-pressed={kind === k} disabled={!scribe} onClick={() => { setKind(k); setF({}) }} data-testid={'ws-kind-' + k}>
                <b><Icon name={KIND_ICON[k]} />{t('ws.kindName.' + k)}</b><span>{t('ws.kindTech.' + k)}</span></button>))}
          </div>
          <div className="ws-promo-form">
            {kind === 'class' && <Pick label={t('ws.pf.parent')} value={f.parent} onChange={v => set('parent', v)} options={classes} optional />}
            {(kind === 'attribute' || kind === 'relation') && <Pick label={t('ws.pf.domain')} value={f.domain} onChange={v => set('domain', v)} options={classes} testid="ws-pf-domain" />}
            {kind === 'attribute' && <Pick label={t('ws.pf.valueType')} value={f.range} onChange={v => set('range', v)} options={RANGES.map(r => ({ value: r, label: t('ws.xsd.' + r) }))} optional />}
            {kind === 'relation' && <Pick label={t('ws.pf.range')} value={f.range} onChange={v => set('range', v)} options={classes} testid="ws-pf-range" />}
            {kind === 'enum_value' && <><Pick label={t('ws.pf.list')} value={f.property} onChange={v => set('property', v)} options={dprops} />
              <label className="f"><span>{t('ws.pf.value')}</span><input type="text" value={f.value ?? ''} placeholder={x.term} onChange={e => set('value', e.target.value)} /></label></>}
            {kind === 'link' && <Pick label={t('ws.pf.existing')} value={f.iri} onChange={v => set('iri', v)} options={all} testid="ws-pf-iri" />}
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <span className="ws-phrase grow">{phrase()}</span>
            <button className="btn primary" type="button" disabled={!scribe || !ready} onClick={() => void go()} title={t('ws.promoteHelp')} data-testid="ws-promote-go"><Icon name="arrow-up" />{kind === 'link' ? t('ws.linkBtn') : t('ws.promoteBtn')}</button>
          </div>
        </>}
      </div>
    </section>
  )
}

function Pick({ label, value, onChange, options, optional, testid }: { label: string; value?: string; onChange: (v: string) => void; options: { value: string; label: string }[]; optional?: boolean; testid?: string }) {
  const { t } = useI18n()
  return (
    <label className="f"><span>{label}{optional ? ' (' + t('ws.optional') + ')' : ''}</span>
      <select value={value ?? ''} onChange={e => onChange(e.target.value)} data-testid={testid}>
        <option value="">{optional ? t('ws.none') : t('ws.choose')}</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select></label>
  )
}

// ---- questions, points ouverts, règles ----------------------------------------------------------------------------------
function Lists(props: Props) {
  const { view, session } = props
  const { t } = useI18n()
  // phase 4 (capture des règles) : les règles d'abord
  const [tab, setTab] = useState<'q' | 'o' | 'r'>(session.phase === 'rules_capture' ? 'r' : 'q')
  const open = view.open_points.filter(o => o.status === 'open').length
  return (
    <section className="card fill" aria-label={t('ws.listsLabel')}>
      <div className="ws-qtabs" role="tablist">
        <button role="tab" type="button" aria-selected={tab === 'q'} onClick={() => setTab('q')} title={t('ws.questionsTech')}>{t('ws.questionsShort')} <span className="ws-count">{view.questions.length}</span></button>
        <button role="tab" type="button" aria-selected={tab === 'o'} onClick={() => setTab('o')}>{t('ws.openPoints')} <span className={'ws-count' + (open ? ' hot' : '')}>{open}</span></button>
        <button role="tab" type="button" aria-selected={tab === 'r'} onClick={() => setTab('r')}>{t('ws.rules')} <span className="ws-count">{view.rules.length}</span></button>
      </div>
      {tab === 'q' && <Questions {...props} />}
      {tab === 'o' && <OpenPoints {...props} />}
      {tab === 'r' && <Rules {...props} />}
    </section>
  )
}

function Questions({ pid, view, scribe, act, setSelected, fresh, session }: Props) {
  const { t } = useI18n()
  const [text, setText] = useState(''), [prio, setPrio] = useState<'must' | 'should' | 'later'>('should')
  const lv = levelCounts(view.questions)
  const must = view.questions.filter(q => q.priority === 'must')
  const add = async (e: FormEvent) => {
    e.preventDefault(); const v = text.trim(); if (!v) return
    const tmp: Question = { id: 'q-tmp-' + Math.random().toString(36).slice(2, 8), text: v, sample_answer: '', priority: prio, use_case: '', origin: { session_id: session.id, phase: null, author: '', at: null }, covered: false, level: 'none' as Question['level'], terms: [], glossary_hints: [] }
    setText('')   // L62 : la question s'ajoute à la liste tout de suite ; le texte revient dans le champ si le serveur refuse
    if (!(await act(() => wapi.create(pid, 'questions', { text: v, priority: prio, origin: { session_id: session.id } }), undefined, { patch: vp.upsertQuestion(tmp), key: 'question:' + tmp.id, last: false }))) setText(c => c || v)
  }
  const cycle = (q: Question) => ({ must: 'should', should: 'later', later: 'must' } as const)[q.priority]
  return (
    <>
      <div className="bd" style={{ padding: 0, flex: 1, minHeight: 0, overflow: 'auto' }}>
        <ul className="ws-qlist" data-testid="ws-questions">
          {view.questions.map(q => (
            <li key={q.id} className={fresh.has(q.id) ? 'ws-fresh ws-arrive' : undefined} data-level={q.id.includes('-tmp-') ? undefined : q.level} aria-busy={q.id.includes('-tmp-') || undefined}>
              <button type="button" className="btn ghost sm" style={{ padding: 0 }} disabled={!scribe || q.id.includes('-tmp-')} title={t('ws.prioCycle')} onClick={() => { const priority = cycle(q); void act(() => wapi.update(pid, 'questions', q.id, { priority }), undefined, { patch: vp.setQuestionPriority(q.id, priority), key: 'question:' + q.id + ':priority' }) }}><Prio p={q.priority} /></button>
              <span style={{ overflowWrap: 'anywhere' }}>{q.text}</span>
              {q.id.includes('-tmp-') ? <span className="muted" aria-hidden="true">…</span> : <Cov level={q.level} long />}
              <span className="ws-votes"><Icon name="thumbs-up" />{view.votes[q.id]?.votes || '·'}</span>
              <button type="button" className="btn ghost sm" disabled={!scribe} aria-label={t('ws.project')} title={t('ws.project')} onClick={() => { const focus = { kind: 'question' as const, id: q.id }; void act(() => wapi.updateSession(pid, session.id, { focus }), undefined, { patch: vp.setFocus(session.id, focus), key: 'session:' + session.id + ':focus' }) }}><Icon name="display" /></button>
              {q.glossary_hints.length > 0 && <span className="hint"><Icon name="lightbulb" />
                {q.glossary_hints.map(h => (
                  <button key={h.id} type="button" className="btn sm" onClick={() => setSelected(h.id)} data-testid="ws-hint">{h.suggest ? t('ws.hintLink', { term: h.term }) : t('ws.hintPromote', { term: h.term })}</button>))}</span>}
            </li>))}
          {!view.questions.length && <li className="muted" style={{ display: 'block' }}>{t('ws.questionsEmpty')}</li>}
        </ul>
      </div>
      <form className="ws-qadd" onSubmit={add}>
        <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder={t('ws.addQuestionPh')} aria-label={t('ws.addQuestion')} disabled={!scribe} maxLength={view.limits.text?.question ?? 500} />
        <select value={prio} onChange={e => setPrio(e.target.value as typeof prio)} aria-label={t('ws.priority')} disabled={!scribe}>
          {(['must', 'should', 'later'] as const).map(k => <option key={k} value={k}>{t('ws.prioLong.' + k)}</option>)}</select>
        <button className="btn" type="submit" disabled={!scribe || !text.trim()}><Icon name="plus" />{t('ws.add')}</button>
      </form>
      <div className="ws-qsum"><span>{t('ws.mustCovered')} : <b>{must.filter(q => q.level === 'full').length} / {must.length}</b></span>
        <span>{t('ws.allCov', { full: lv.full, partial: lv.partial, none: lv.none })}</span></div>
    </>
  )
}

function OpenPoints({ pid, view, scribe, act, session }: Props) {
  const { t } = useI18n()
  const [text, setText] = useState(''), [owner, setOwner] = useState('')
  const add = async (e: FormEvent) => {
    e.preventDefault(); const v = text.trim(); if (!v) return
    const tmp: OpenPoint = { id: 'o-tmp-' + Math.random().toString(36).slice(2, 8), text: v, owner: owner.trim(), status: 'open', resolution: '', origin: { session_id: session.id, phase: null, author: '', at: null } }
    const o0 = owner
    setText(''); setOwner('')
    if (!(await act(() => wapi.create(pid, 'open-points', { text: v, owner: o0.trim(), origin: { session_id: session.id } }), undefined, { patch: vp.upsertOpenPoint(tmp), key: 'open_point:' + tmp.id, last: false }))) { setText(c => c || v); setOwner(c => c || o0) }
  }
  const toggle = (o: OpenPoint) => { const status = o.status === 'open' ? 'resolved' as const : 'open' as const; return act(() => wapi.update(pid, 'open-points', o.id, { status }), undefined, { patch: vp.setOpenPointStatus(o.id, status), key: 'open_point:' + o.id + ':status' }) }
  return (
    <>
      <div className="bd" style={{ padding: 0, flex: 1, minHeight: 0, overflow: 'auto' }}>
        <ul className="ws-olist">
          {view.open_points.map(o => (
            <li key={o.id} className={o.status !== 'open' ? 'closed' : undefined}>
              <span className="grow"><span className="txt">{o.text}</span><span className="meta">{o.owner ? t('ws.owner', { who: o.owner }) : t('ws.noOwner')} · {t('ws.op.' + o.status)}</span></span>
              <button className="btn sm" type="button" disabled={!scribe || o.id.includes('-tmp-')} onClick={() => void toggle(o)}>{o.status === 'open' ? t('ws.resolve') : t('ws.reopen')}</button>
            </li>))}
          {!view.open_points.length && <li className="muted">{t('ws.opEmpty')}</li>}
        </ul>
      </div>
      <form className="ws-qadd" onSubmit={add}>
        <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder={t('ws.addOpPh')} aria-label={t('ws.addOp')} disabled={!scribe} />
        <input type="text" value={owner} onChange={e => setOwner(e.target.value)} placeholder={t('ws.ownerPh')} aria-label={t('ws.ownerPh')} disabled={!scribe} style={{ flex: '0 0 140px', minWidth: 0 }} />
        <button className="btn" type="submit" disabled={!scribe || !text.trim()}><Icon name="plus" />{t('ws.add')}</button>
      </form>
    </>
  )
}

const RULE_CATS = ['mandatory', 'unique', 'closed_list', 'format', 'range', 'other'] as const
function Rules({ pid, view, scribe, act, session }: Props) {
  const { t } = useI18n()
  const [text, setText] = useState(''), [cat, setCat] = useState(''), [about, setAbout] = useState('')
  const add = async (e: FormEvent) => {
    e.preventDefault(); const v = text.trim(); if (!v) return
    const [k, id] = about.split(':')
    const tmp = vp.newTmpId('r'), c0 = cat, a0 = about, body = { text: v, category: cat || null, about: about ? { kind: k as 'term' | 'question', id } : null }
    setText(''); setCat(''); setAbout('')   // L63 : la règle est dans la liste tout de suite ; les champs reviennent si le serveur refuse
    if (!(await act(async () => { const r = await wapi.create<Rule>(pid, 'rules', { ...body, origin: { session_id: session.id } }); bindId(tmp, r.id); return r }, undefined,
      { patch: vp.upsertRule(vp.tmpRule(tmp, body, session.id)), key: 'rule:' + tmp, last: false, reconcile: (r: Rule) => vp.upsertRule(r) }))) { setText(c => c || v); setCat(c => c || c0); setAbout(c => c || a0) }
  }
  const aboutText = (r: Rule) => !r.about ? null : r.about.kind === 'term' ? view.glossary.find(g => g.id === r.about!.id)?.term : view.questions.find(q => q.id === r.about!.id)?.text
  return (
    <>
      <div className="bd" style={{ padding: 0, flex: 1, minHeight: 0, overflow: 'auto' }}>
        <ul className="ws-olist">
          {view.rules.map((r: Rule) => <li key={r.id} aria-busy={isTmp(r.id) || undefined}><span className="grow"><span className="txt">{r.text}</span><span className="meta">{r.category ? t('ws.rule.' + r.category) : t('ws.rule.none')}{aboutText(r) ? ' · ' + t('ws.ruleAbout', { what: aboutText(r)! }) : ''}</span></span></li>)}
          {!view.rules.length && <li className="muted">{t('ws.rulesEmpty')}</li>}
        </ul>
      </div>
      <form className="ws-qadd" onSubmit={add}>
        <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder={t('ws.addRulePh')} aria-label={t('ws.addRule')} disabled={!scribe} />
        <select value={cat} onChange={e => setCat(e.target.value)} aria-label={t('ws.ruleCat')} disabled={!scribe}><option value="">{t('ws.rule.none')}</option>{RULE_CATS.map(c => <option key={c} value={c}>{t('ws.rule.' + c)}</option>)}</select>
        <select value={about} onChange={e => setAbout(e.target.value)} aria-label={t('ws.ruleAboutLabel')} disabled={!scribe} data-testid="ws-rule-about" style={{ maxWidth: 200 }}>
          <option value="">{t('ws.ruleAboutNone')}</option>
          <optgroup label={t('ws.glossary')}>{view.glossary.map(g => <option key={g.id} value={'term:' + g.id}>{g.term}</option>)}</optgroup>
          <optgroup label={t('ws.questionsShort')}>{view.questions.map(q => <option key={q.id} value={'question:' + q.id}>{q.text.slice(0, 60)}</option>)}</optgroup>
        </select>
        <button className="btn" type="submit" disabled={!scribe || !text.trim()}><Icon name="plus" />{t('ws.add')}</button>
      </form>
    </>
  )
}

// ---- propositions des participants ---------------------------------------------------------------------------------------
function Inbox({ pid, scribe, act, fresh, pending, decided, setSelected }: Props & { pending: Contribution[]; decided: Contribution[] }) {
  const { t } = useI18n()
  const accept = (c: Contribution) => act(async () => { const r = await wapi.accept(pid, c.id); if (r.created && c.kind === 'term') setSelected(r.created.id) }, t('ws.accepted'))
  // une proposition de Krakie (D-L57-02, L58) passe par la même file : accepter ou rejeter, comme pour un humain
  const [askNode, ask] = useAsk()
  const reject = async (c: Contribution) => { const reason = await ask({ message: t('ws.rejectWhy'), input: true, allowEmpty: true, max: 300, ok: t('ws.reject') }); if (reason === null) return; void act(() => wapi.reject(pid, c.id, reason.trim())) }
  const recent = [...decided].reverse().slice(0, 5)
  return (
    <section className="card fill" aria-labelledby="ws-i-h" data-testid="ws-inbox">
      {askNode}
      <div className="hd"><h2 id="ws-i-h">{t('ws.inbox')}</h2><span className={'ws-count' + (pending.length ? ' hot' : '')}>{pending.length}</span><span className="grow" /><span className="muted" style={{ fontSize: 12 }}>{t('ws.youDecide')}</span></div>
      <div className="bd" style={{ padding: 0 }}>
        <ul className="ws-inbox" aria-live="polite">
          {[...pending].reverse().map(c => (
            <li key={c.id} className={'ws-contrib' + (fresh.has(c.id) ? ' ws-fresh ws-arrive' : '')} data-testid="ws-contrib">
              <div className="who"><Avatar who={c} />{authorName(c, t('ws.krakie'))} · {t('ws.ckind.' + c.kind)} · {hhmm(c.created_at)}</div>
              <div className="what">{c.text}</div>
              {c.detail && <div className="det">{c.detail}</div>}
              <div className="acts">
                <button className="btn sm ok" type="button" disabled={!scribe} onClick={() => void accept(c)} data-testid="ws-accept"><Icon name="check" />{t('ws.accept')}</button>
                <button className="btn sm no" type="button" disabled={!scribe} onClick={() => reject(c)} data-testid="ws-reject"><Icon name="xmark" />{t('ws.reject')}</button>
              </div>
            </li>))}
          {!pending.length && <li className="muted" style={{ padding: '4px 4px 0', fontSize: 12.5 }}>{t('ws.inboxEmpty')}</li>}
        </ul>
        {recent.length > 0 && <div className="ws-decided">{recent.map(c => (
          <span key={c.id}><Icon name={c.status === 'accepted' ? 'check' : 'xmark'} /> {t(c.status === 'accepted' ? 'ws.decAccepted' : 'ws.decRejected', { text: c.text ?? '', who: authorName(c, t('ws.krakie')) })}{c.reason ? ' — ' + c.reason : ''}</span>))}</div>}
      </div>
    </section>
  )
}
export const hhmm = (iso?: string | null) => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(document.documentElement.lang === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit' }) }

// ---- Krakie : propositions déterministes, le BA décide -------------------------------------------------------------------
function KrakieHints({ pid, scribe, act, setSelected, terms }: Props & { terms: Term[] }) {
  const { t } = useI18n()
  const [ignored, setIgnored] = useState<Set<string>>(() => new Set())
  const hints = glossaryHints(terms.map(x => ({ ...x, kind: x.promoted && x.promotion_state === 'active' ? x.promoted.kind : undefined })), 8).filter(h => !ignored.has(JSON.stringify(h))).slice(0, 3)
  const ignore = (h: unknown) => setIgnored(s => new Set(s).add(JSON.stringify(h)))
  // rien à signaler : une ligne seulement, le panneau ne prend pas la place de la file (revue scout it2)
  if (!hints.length) return (
    <section className="card ws-kk quiet" aria-labelledby="ws-k-h" data-testid="ws-krakie">
      <div className="hd"><Krakie pose="reflechit" size={26} float={false} animated={false} presence="guide" /><h2 id="ws-k-h">Krakie</h2><span className="muted" style={{ fontSize: 12 }}>{t('ws.kk.quiet')}</span></div>
    </section>
  )
  return (
    <section className="card ws-kk" aria-labelledby="ws-k-h" data-testid="ws-krakie">
      <div className="hd"><Krakie pose="reflechit" size={26} float={false} animated={false} presence="guide" /><h2 id="ws-k-h">Krakie</h2><span className="ws-proposed">{t('ws.proposes')}</span></div>
      <ul className="ws-sugg" aria-live="polite">
        {hints.map((h, i) => (
          <li key={i}>
            <span className="why">{t('ws.kk.' + h.kind)}</span>
            {h.kind === 'duplicate' && <><p>{t('ws.kk.dupText', { a: h.a, b: h.b })}</p><div className="row">
              <button className="btn sm primary" type="button" disabled={!scribe} onClick={() => void act(async () => {
                const a = terms.find(x => x.id === h.aId); if (!a) return
                await wapi.update(pid, 'glossary', h.aId, { synonyms: [...new Set([...a.synonyms, h.b])] })
                await wapi.remove(pid, 'glossary', h.bId)
                ignore(h)
              })}>{t('ws.kk.merge')}</button>
              <button className="btn sm ghost" type="button" onClick={() => ignore(h)}>{t('ws.kk.ignore')}</button></div></>}
            {h.kind !== 'duplicate' && <><p>{t('ws.kk.' + h.kind + 'Text', { term: h.term })}</p><div className="row">
              <button className="btn sm" type="button" onClick={() => setSelected(h.id)}>{t('ws.kk.open')}</button>
              <button className="btn sm ghost" type="button" onClick={() => ignore(h)}>{t('ws.kk.ignore')}</button></div></>}
          </li>))}
        {!hints.length && <li style={{ background: 'none', borderLeftColor: 'var(--line)' }}><p className="muted">{t('ws.kk.nothing')}</p></li>}
      </ul>
      <div className="ws-kk-foot"><Icon name="eye-slash" />{t('ws.kk.foot')}</div>
    </section>
  )
}

// ---- panneaux de phase (revue scout it1) ---------------------------------------------------------------------------------
/** Cadrage : objectif, périmètre et hors périmètre, modifiables en séance. */
function FramingPanel({ pid, view, session, scribe, act }: Props) {
  const { t } = useI18n()
  const save = (field: string, v: string) => act(() => wapi.updateSession(pid, session.id, { [field]: v }))
  return (<>
    <section className="card ws-fiche" aria-labelledby="ws-fr-h" data-testid="ws-panel-framing">
      <div className="top"><h1 id="ws-fr-h" style={{ fontSize: 18 }}>{t('ws.fr.title')}</h1><span className="muted" style={{ fontSize: 12 }}>{t('ws.fr.hint')}</span></div>
      <div className="ws-fields">
        <Txt label={t('ws.s.objective')} value={session.objective} multi disabled={!scribe} onSave={v => save('objective', v)} />
        <Txt label={t('ws.fr.scope')} value={session.scope} multi disabled={!scribe} onSave={v => save('scope', v)} />
        <Txt label={t('ws.fr.outOfScope')} value={session.out_of_scope} multi disabled={!scribe} onSave={v => save('out_of_scope', v)} />
      </div>
    </section>
    <ParticipantsPanel pid={pid} view={view} session={session} scribe={scribe} act={act} />
    </>
  )
}
