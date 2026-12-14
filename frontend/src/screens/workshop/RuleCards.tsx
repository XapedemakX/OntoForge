// Fiches de règle (L58, phase 4 « Business Rules Capture ») : formulaire GÉNÉRIQUE fidèle à la structure de la Rule Capture
// Sheet (identité, résumé, énoncé pour un nouveau venu, logique SI / ET SI / ALORS, sources, justification et criticité,
// remarques), complétude et « Data Gap » calculés par le serveur, export RuleCard JSON (une ou toutes) et brouillon SHACL /
// SPARQL « à relire » (jamais appliqué). Aucun vocabulaire de domaine ou de client : exemples neutres des libellés seulement.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../../i18n'
import { Icon, useToast } from '../../kit'
import { errText, useAsk } from './common'
import { bindId, isTmp, rid, stableId } from './boardWrites'
import * as vp from './viewPatches'
import { cardFileName, clauseComplete, clauseOut, clauseText, emptyClause, ruleDiff, scopeIn, scopeShown, SCOPE_CONTEXTS, SCOPE_NATURES, sheetMeta, splitValues, type Clause, type RuleScope, type SheetMeta } from './logic'
import { wapi, type RuleDraft, type Completeness, type Rule, type ScopeView, type Session, type WorkshopView } from './wapi'
import type { Act } from './Board'

type Form = {
  code: string; domain: string; business_analyst: string; domain_expert: string; abstract: string; text: string
  logic: { condition: Clause | null; and_conditions: Clause[]; action: Clause | null }
  because: string; condition_source: string; condition_source_id: string | null; action_source: string; action_source_id: string | null
  impact: string; severity: 'low' | 'medium' | 'critical' | null; classification: string | null; remarks: string
  scope: RuleScope   // L64 (SRC-06) : choix humain, la suggestion vient du serveur
}
const KEYS: (keyof Form)[] = ['code', 'domain', 'business_analyst', 'domain_expert', 'abstract', 'text', 'logic', 'because', 'condition_source', 'condition_source_id', 'action_source', 'action_source_id', 'impact', 'severity', 'classification', 'remarks', 'scope']
const fromRule = (r: Rule | null): Form => ({
  code: r?.code ?? '', domain: r?.domain ?? '', business_analyst: r?.business_analyst ?? '', domain_expert: r?.domain_expert ?? '', abstract: r?.abstract ?? '', text: r?.text ?? '',
  logic: { condition: r?.logic?.condition ?? null, and_conditions: r?.logic?.and_conditions ?? [], action: r?.logic?.action ?? null },
  because: r?.because ?? '', condition_source: r?.condition_source ?? '', condition_source_id: r?.condition_source_id ?? null,
  action_source: r?.action_source ?? '', action_source_id: r?.action_source_id ?? null, impact: r?.impact ?? '', severity: r?.severity ?? null,
  classification: r?.classification ?? null, remarks: r?.remarks ?? '', scope: scopeIn(r?.scope),
})
/** Corps envoyé : clauses normalisées (valeur ou liste selon l'opérateur), lignes ET SI vides retirées. */
const outForm = (f: Form, ar?: SheetMeta['arity']): Form => ({ ...f, logic: { condition: clauseOut(f.logic.condition, ar), and_conditions: f.logic.and_conditions.map(c => clauseOut(c, ar)).filter((c): c is Clause => !!c), action: clauseOut(f.logic.action, ar) } })

function download(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function RuleCards({ pid, view, session, scribe, act, aside }: { pid: string; view: WorkshopView; session: Session; scribe: boolean; act: Act; aside?: ReactNode }) {
  const { t } = useI18n()
  const toast = useToast()
  const [sel, setSel] = useState<string | 'new' | null>(() => view.rules[0]?.id ?? null)
  const rule = sel && sel !== 'new' ? view.rules.find(r => r.id === sel || stableId(r.id) === sel) ?? null : null   // L63 : une fiche créée garde sa sélection quand son identifiant définitif arrive
  const exportAll = async () => { try { download('rulecards.json', await wapi.ruleCards(pid)) } catch (e) { toast(errText(e), { ms: 6000 }) } }
  const complete = view.rules.filter(r => r.completeness?.status === 'complete').length
  return (
    <div className="ws-work-board rc-work">
      <section className="card rc-list" aria-labelledby="rc-l-h" data-testid="rc-list">
        <div className="hd"><h2 id="rc-l-h">{t('rc.list')}</h2><span className="ws-count">{view.rules.length}</span><span className="grow" />
          <span className="muted" style={{ fontSize: 12 }}>{t('rc.nComplete', { n: complete, of: view.rules.length })}</span></div>
        <div className="row rc-list-acts">
          <button type="button" className="btn sm primary" disabled={!scribe} onClick={() => setSel('new')} data-testid="rc-new"><Icon name="plus" />{t('rc.new')}</button>
          <button type="button" className="btn sm" disabled={!view.rules.length} onClick={() => void exportAll()} data-testid="rc-export-all"><Icon name="file-export" />{t('rc.exportAll')}</button>
        </div>
        <ul className="rc-items" role="listbox" aria-label={t('rc.list')}>
          {view.rules.map(r => (
            <li key={r.id} role="option" aria-selected={rule?.id === r.id} aria-busy={isTmp(r.id) || undefined} tabIndex={0} onClick={() => setSel(r.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(r.id) } }} data-testid="rc-item">
              <span className="code">{r.code || '—'}</span>
              <span className="tx">{r.text}</span>
              <span className="st">
                <CompBadge c={r.completeness} />
                {r.data_gap && <span className="rc-gap" title={t('rc.gapTitle')}><Icon name="link-slash" />{t('rc.gap')}</span>}
                {r.severity && <span className={'rc-sev ' + r.severity}>{t('rc.sev.' + r.severity)}</span>}
              </span>
            </li>))}
          {!view.rules.length && <li className="muted rc-empty">{t('rc.empty')}</li>}
        </ul>
      </section>
      <div className="rc-main">
        {sel === 'new' || rule ? <Editor key={rule ? stableId(rule.id) : sel ?? 'none'} pid={pid} view={view} session={session} rule={rule} scribe={scribe} act={act} onCreated={id => setSel(id)} onDeleted={() => setSel(null)} />
          : <section className="card"><div className="bd muted" style={{ padding: 16 }}>{t('rc.pick')}</div></section>}
      </div>
      {aside && <div className="ws-col wb-side rc-aside">{aside}</div>}
    </div>
  )
}

function CompBadge({ c }: { c?: Completeness }) {
  const { t } = useI18n()
  if (!c) return null
  return c.status === 'complete' ? <span className="rc-comp ok"><Icon name="circle-check" />{t('rc.complete')}</span>
    : <span className="rc-comp" title={t('rc.filled', { n: c.filled, of: c.total })}><Icon name="circle-half-stroke" />{c.filled}/{c.total}</span>
}

function Editor({ pid, view, session, rule, scribe, act, onCreated, onDeleted }: { pid: string; view: WorkshopView; session: Session; rule: Rule | null; scribe: boolean; act: Act; onCreated: (id: string) => void; onDeleted: () => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const [askNode, ask] = useAsk()
  const meta = useMemo(() => sheetMeta(view.rule_sheet, view.limits?.text), [view.rule_sheet, view.limits])   // listes et longueurs du serveur (C6)
  const base = useMemo(() => fromRule(rule), [rule])
  const [f, setF] = useState<Form>(base)
  const [baseSeen, setBaseSeen] = useState(base)
  if (base !== baseSeen) {
    // fiche changée par le serveur (enregistrement, autre onglet) : on garde ce que l'utilisateur est en train de modifier
    const merged = { ...base } as Record<string, unknown>
    for (const k of KEYS) if (JSON.stringify(f[k]) !== JSON.stringify(baseSeen[k])) merged[k] = f[k]
    setBaseSeen(base); setF(merged as Form)
  }
  const [check, setCheck] = useState<{ completeness: Completeness; data_gap: boolean; scope_view?: ScopeView } | null>(null)
  const [draft, setDraft] = useState<RuleDraft | null>(null)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF(o => ({ ...o, [k]: v }))
  const setClause = (slot: 'condition' | 'action', c: Clause | null) => setF(o => ({ ...o, logic: { ...o.logic, [slot]: c } }))
  const setAnd = (i: number, c: Clause | null) => setF(o => ({ ...o, logic: { ...o.logic, and_conditions: c ? o.logic.and_conditions.map((x, j) => (j === i ? c : x)) : o.logic.and_conditions.filter((_, j) => j !== i) } }))
  const diff = rule ? ruleDiff(outForm(base, meta.arity), outForm(f, meta.arity), KEYS) : outForm(f, meta.arity)
  const dirty = Object.keys(diff).length > 0
  // complétude en direct (contrôle du serveur sans enregistrement), regroupée
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!f.text.trim()) { setCheck(null); return }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void wapi.validateRule(pid, rule ? diff : { ...outForm(f, meta.arity), code: f.code || undefined }, rule?.id).then(setCheck).catch(() => setCheck(null)) }, 500)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [JSON.stringify(f)])   // eslint-disable-line react-hooks/exhaustive-deps
  const comp = check?.completeness ?? rule?.completeness
  const gap = check?.data_gap ?? rule?.data_gap
  const scopeView = check?.scope_view ?? rule?.scope_view
  const save = async () => {
    if (!f.text.trim()) { toast(t('rc.needText'), { ms: 5000 }); return }
    // L63 : la fiche change à l'écran tout de suite (liste, complétude du serveur reprise à sa réponse) ; refus : valeurs et saisie reviennent, message traduit
    if (rule) await act(() => wapi.update(pid, 'rules', rid(rule.id), diff as Record<string, unknown>), t('rc.saved'), { patch: vp.setRuleFields(rule.id, diff as unknown as Partial<Rule>), key: 'rule:' + stableId(rule.id), last: false })
    else {
      const tmp = vp.newTmpId('r'), body = { ...outForm(f, meta.arity), code: f.code || undefined } as Record<string, unknown>
      onCreated(tmp)
      const ok = await act(async () => { const x = await wapi.create<Rule>(pid, 'rules', { ...body, origin: { session_id: session.id } }); bindId(tmp, x.id); return x }, t('rc.created'),
        { patch: vp.upsertRule(vp.tmpRule(tmp, body as unknown as Partial<Rule>, session.id)), key: 'rule:' + tmp, last: false, reconcile: (x: Rule) => vp.upsertRule(x) })
      if (!ok) onCreated('new')
    }
  }
  const exportOne = async () => { if (!rule) return; try { download(cardFileName(rule.code || rule.id), await wapi.ruleCard(pid, rule.id)) } catch (e) { toast(errText(e), { ms: 6000 }) } }
  const showDraft = async () => { if (!rule) return; try { setDraft(await wapi.ruleDraft(pid, rule.id)) } catch (e) { toast(errText(e), { ms: 7000 }) } }
  const levels = view.settings?.classification_levels ?? ['public', 'internal', 'confidential', 'restricted'].map(id => ({ id, label: '' }))
  const sources = view.data_sources ?? []
  const missing = new Set(comp?.missing ?? [])
  const miss = (k: string) => (missing.has(k) ? ' rc-miss' : '')
  const ro = !scribe
  const terms = view.glossary
  const opWord = (op: string) => t('rc.op.' + op)
  const L = meta.len
  return (
    <form className="card rc-sheet" onSubmit={e => { e.preventDefault(); void save() }} aria-labelledby="rc-h" data-testid="rc-editor">
      {askNode}
      <div className="rc-head">
        <div className="grow"><small className="muted">{t('rc.sheet')}</small><h2 id="rc-h">{rule ? (rule.code || t('rc.untitled')) : t('rc.newTitle')}</h2></div>
        {comp && <div className="rc-meter" role="status" aria-live="polite" data-testid="rc-completeness">
          <span className="bar" aria-hidden="true"><i style={{ width: (100 * comp.filled / Math.max(1, comp.total)) + '%' }} /></span>
          {comp.status === 'complete' ? <b className="ok">{t('rc.complete')}</b> : <span>{t('rc.filled', { n: comp.filled, of: comp.total })}</span>}
        </div>}
        {gap && <span className="rc-gap big" role="status" data-testid="rc-gap"><Icon name="link-slash" />{t('rc.gap')}</span>}
      </div>
      {gap && <p className="rc-gapnote"><Icon name="triangle-exclamation" />{t('rc.gapTitle')}</p>}
      <div className="rc-body">
        <fieldset className="rc-sec" disabled={ro}><legend>{t('rc.s.identity')}</legend>
          <div className="rc-grid4">
            <Field label={t('rc.f.code')} hint={t('rc.f.codeHint')} cls={miss('code')}><input type="text" value={f.code} maxLength={L.code} onChange={e => set('code', e.target.value)} data-testid="rc-code" /></Field>
            <Field label={t('rc.f.domain')} cls={miss('domain')}><input type="text" value={f.domain} maxLength={L.domain} onChange={e => set('domain', e.target.value)} data-testid="rc-domain" /></Field>
            <Field label={t('rc.f.ba')} cls={miss('business_analyst')}><input type="text" value={f.business_analyst} maxLength={L.name} onChange={e => set('business_analyst', e.target.value)} autoComplete="off" data-testid="rc-ba" /></Field>
            <Field label={t('rc.f.expert')} cls={miss('domain_expert')}><input type="text" value={f.domain_expert} maxLength={L.name} onChange={e => set('domain_expert', e.target.value)} autoComplete="off" data-testid="rc-expert" /></Field>
          </div>
        </fieldset>
        <fieldset className="rc-sec" disabled={ro}><legend>{t('rc.s.abstract')}</legend>
          <Field label={t('rc.f.abstract')} hint={t('rc.f.abstractHint')} cls={miss('abstract')}><textarea rows={2} value={f.abstract} maxLength={L.abstract} onChange={e => set('abstract', e.target.value)} data-testid="rc-abstract" /></Field>
        </fieldset>
        <fieldset className="rc-sec" disabled={ro}><legend>{t('rc.s.statement')}</legend>
          <Field label={t('rc.f.text')} hint={t('rc.f.textHint')} cls={miss('text')} required><textarea rows={2} value={f.text} maxLength={L.rule} required onChange={e => set('text', e.target.value)} data-testid="rc-text" /></Field>
        </fieldset>
        <fieldset className="rc-sec" disabled={ro}><legend>{t('rc.s.logic')}</legend>
          <p className="muted rc-help">{t('rc.logicHelp')}</p>
          <ClauseRow tag={t('rc.if')} c={f.logic.condition} ops={meta.cond} meta={meta} opWord={opWord} terms={terms} cls={miss('logic.condition')} onChange={c => setClause('condition', c)} testid="rc-if" />
          {f.logic.and_conditions.map((c, i) => <ClauseRow key={i} tag={t('rc.andIf')} c={c} ops={meta.cond} meta={meta} opWord={opWord} terms={terms} cls={miss(`logic.and_conditions[${i}]`)} onChange={x => setAnd(i, x)} removable testid={'rc-and-' + i} />)}
          {f.logic.and_conditions.length < meta.maxAnd && <button type="button" className="btn sm ghost rc-addand" onClick={() => setF(o => ({ ...o, logic: { ...o.logic, and_conditions: [...o.logic.and_conditions, emptyClause()] } }))} data-testid="rc-add-and"><Icon name="plus" />{t('rc.addAnd')}</button>}
          <ClauseRow tag={t('rc.then')} c={f.logic.action} ops={meta.action} meta={meta} opWord={opWord} terms={terms} cls={miss('logic.action')} onChange={c => setClause('action', c)} testid="rc-then" />
          {(clauseComplete(f.logic.condition, meta.arity) || clauseComplete(f.logic.action, meta.arity)) && <p className="rc-preview" data-testid="rc-preview">
            <b>{t('rc.if')}</b> {clauseText(f.logic.condition, opWord, meta.arity)}{f.logic.and_conditions.filter(c => clauseComplete(c, meta.arity)).map((c, i) => <span key={i}> <b>{t('rc.andIf')}</b> {clauseText(c, opWord, meta.arity)}</span>)} <b>{t('rc.then')}</b> {clauseText(f.logic.action, opWord, meta.arity)}</p>}
        </fieldset>
        <fieldset className="rc-sec" disabled={ro}><legend>{t('rc.s.sources')}</legend>
          <p className="muted rc-help">{t('rc.sourcesHelp')}</p>
          <div className="rc-grid2">
            <SourceField label={t('rc.f.condSource')} text={f.condition_source} id={f.condition_source_id} sources={sources} cls={miss('condition_source')} onText={v => set('condition_source', v)} onId={v => set('condition_source_id', v)} testid="rc-cond-src" maxLen={L.source_text} />
            <SourceField label={t('rc.f.actSource')} text={f.action_source} id={f.action_source_id} sources={sources} cls={miss('action_source')} onText={v => set('action_source', v)} onId={v => set('action_source_id', v)} testid="rc-act-src" maxLen={L.source_text} />
          </div>
        </fieldset>
        <fieldset className="rc-sec" disabled={ro}><legend>{t('rc.s.justification')}</legend>
          <Field label={t('rc.f.because')} hint={t('rc.f.becauseHint')} cls={miss('because')}><textarea rows={2} value={f.because} maxLength={L.because} onChange={e => set('because', e.target.value)} data-testid="rc-because" /></Field>
          <Field label={t('rc.f.impact')} cls={miss('impact')}><textarea rows={2} value={f.impact} maxLength={L.impact} onChange={e => set('impact', e.target.value)} data-testid="rc-impact" /></Field>
          <div className="rc-grid2">
            <div className={'f' + miss('severity')} role="radiogroup" aria-label={t('rc.f.severity')}>
              <span>{t('rc.f.severity')}</span>
              <div className="rc-sevpick">{meta.severities.map(s => <label key={s} className={'rc-sev ' + s}><input type="radio" name="rc-sev" checked={f.severity === s} onChange={() => set('severity', s as Form['severity'])} data-testid={'rc-sev-' + s} />{t('rc.sev.' + s)}</label>)}</div>
              {f.severity === 'critical' && <small className="muted">{t('rc.criticalHint')}</small>}
            </div>
            <Field label={t('rc.f.classification')} cls={miss('classification')}>
              <select value={f.classification ?? ''} onChange={e => set('classification', e.target.value || null)} data-testid="rc-class">
                <option value="">{t('ws.choose')}</option>
                {levels.map(l => <option key={l.id} value={l.id}>{l.label || t('rc.level.' + l.id)}</option>)}</select></Field>
          </div>
        </fieldset>
        <ScopeSection scope={f.scope} view={scopeView} ro={ro} onChange={v => set('scope', v)} />
        <fieldset className="rc-sec" disabled={ro}><legend>{t('rc.s.remarks')}</legend>
          <Field label={t('rc.f.remarks')}><textarea rows={2} value={f.remarks} maxLength={L.remarks} onChange={e => set('remarks', e.target.value)} data-testid="rc-remarks" /></Field>
        </fieldset>
        {rule && <fieldset className="rc-sec" disabled={ro}><legend>{t('rc.s.terms')}</legend>
          <div className="rc-terms">
            {(rule.related_terms ?? []).map(id => { const tm = terms.find(x => x.id === id); return tm ? <span key={id} className="rc-chip">{tm.term}<button type="button" className="btn ghost sm iconly" aria-label={t('rc.unlink', { term: tm.term })} onClick={() => void act(() => wapi.unlinkRuleTerm(pid, rid(rule.id), id), undefined, { patch: vp.setRuleTerms(rule.id, (rule.related_terms ?? []).filter(x => x !== id)), key: 'rule:' + stableId(rule.id) + ':terms', last: false })}><Icon name="xmark" /></button></span> : null })}
            <select value="" aria-label={t('rc.linkTerm')} onChange={e => { const v = e.target.value; if (v) void act(() => wapi.linkRuleTerm(pid, rid(rule.id), v), undefined, { patch: vp.setRuleTerms(rule.id, [...(rule.related_terms ?? []).filter(x => x !== v), v]), key: 'rule:' + stableId(rule.id) + ':terms', last: false }) }} data-testid="rc-link-term">
              <option value="">{t('rc.linkTerm')}</option>{terms.filter(x => !(rule.related_terms ?? []).includes(x.id)).map(x => <option key={x.id} value={x.id}>{x.term}</option>)}</select>
          </div>
        </fieldset>}
        {draft && <section className="rc-draft" aria-labelledby="rc-d-h" data-testid="rc-draft">
          <div className="row"><h3 id="rc-d-h">{t('rc.draftTitle')}</h3><span className="rc-review">{draft.label}</span><span className="grow" /><button type="button" className="btn ghost sm iconly" aria-label={t('common.close')} onClick={() => setDraft(null)}><Icon name="xmark" /></button></div>
          <p className="muted">{t('rc.draftNote')}</p>
          {(draft.warnings ?? []).map((w, i) => <p key={i} className="rc-warn"><Icon name="triangle-exclamation" />{w.message}</p>)}
          <h4>SHACL</h4><pre>{draft.shacl}</pre><h4>SPARQL</h4><pre>{draft.sparql}</pre>
        </section>}
      </div>
      <div className="rc-foot">
        {comp && comp.missing.length > 0 && <span className="muted rc-missing">{t('rc.missing', { list: comp.missing.map(m => t('rc.m.' + m.replace(/\[\d+\]$/, ''))).join(', ') })}</span>}
        <span className="grow" />
        {rule && <button type="button" className="btn sm ghost danger" disabled={ro} onClick={() => void ask({ message: t('rc.deleteQ', { code: rule.code || rule.text.slice(0, 40) }), ok: t('common.delete'), danger: true }).then(v => { if (v) { onDeleted(); void act(async () => { await wapi.remove(pid, 'rules', rid(rule.id)) }, undefined, { patch: vp.removeRule(rule.id), key: 'rule:' + stableId(rule.id), last: false }) } })}><Icon name="trash" />{t('common.delete')}</button>}
        {rule && <button type="button" className="btn sm" onClick={() => void showDraft()} disabled={!clauseComplete(rule.logic?.condition, meta.arity) || !clauseComplete(rule.logic?.action, meta.arity)} title={t('rc.draftHint')} data-testid="rc-draft-btn"><Icon name="code" />{t('rc.draft')}</button>}
        {rule && <button type="button" className="btn sm" onClick={() => void exportOne()} data-testid="rc-export"><Icon name="file-export" />{t('rc.export')}</button>}
        <button type="submit" className="btn primary" disabled={ro || !dirty || !f.text.trim() || !!(rule && isTmp(rule.id))} data-testid="rc-save"><Icon name="floppy-disk" />{rule ? t('common.save') : t('rc.create')}</button>
      </div>
    </form>
  )
}

/** L64 (SRC-06) : portée de la règle. Deux groupes de boutons radio (flèches du clavier), la suggestion du serveur avec ses
 *  raisons, « reprendre la suggestion » (axes encore vides), le lieu d'exécution conseillé. Guide seulement : le connecteur
 *  généré ne change pas. */
function ScopeSection({ scope, view, ro, onChange }: { scope: RuleScope; view?: ScopeView; ro: boolean; onChange: (v: RuleScope) => void }) {
  const { t } = useI18n()
  const sug = view?.suggested
  const shown = scopeShown(scope, sug)
  const canTake = shown.fromSuggestion.length > 0   // un axe non choisi a une suggestion
  return (
    <fieldset className="rc-sec" disabled={ro} data-testid="rc-scope"><legend>{t('rc.s.scope')}</legend>
      <p className="muted rc-help">{t('rc.scopeHelp')}</p>
      <div className="rc-grid2">
        <div className="f" role="radiogroup" aria-label={t('rc.f.scopeNature')}>
          <span>{t('rc.f.scopeNature')}</span>
          <div className="rc-sevpick rc-scopepick">{SCOPE_NATURES.map(v => <label key={v} className={sug?.nature === v && scope.nature === null ? 'sug' : ''}><input type="radio" name="rc-scope-nature" checked={scope.nature === v} onChange={() => onChange({ ...scope, nature: v })} data-testid={'rc-scope-nature-' + v} />{t('rc.scope.' + v)}</label>)}</div>
        </div>
        <div className="f" role="radiogroup" aria-label={t('rc.f.scopeContext')}>
          <span>{t('rc.f.scopeContext')}</span>
          <div className="rc-sevpick rc-scopepick">{SCOPE_CONTEXTS.map(v => <label key={v} className={sug?.context === v && scope.context === null ? 'sug' : ''}><input type="radio" name="rc-scope-context" checked={scope.context === v} onChange={() => onChange({ ...scope, context: v })} data-testid={'rc-scope-context-' + v} />{t('rc.scope.' + v)}</label>)}</div>
        </div>
      </div>
      <div className="rc-scopesug" role="status" aria-live="polite" data-testid="rc-scope-suggestion">
        {sug && (sug.nature || sug.context)
          ? <p><b>{t('rc.scopeSuggested')}</b> {[sug.nature, sug.context].filter(Boolean).map(v => t('rc.scope.' + v)).join(' ; ')}</p>
          : <p className="muted">{t('rc.scopeNoSuggestion')}</p>}
        {(sug?.reasons ?? []).length > 0 && <ul>{sug!.reasons.map(r => <li key={r.axis + r.code}>{r.message}</li>)}</ul>}
        {shown.runsIn && <p data-testid="rc-scope-runs"><b>{t('rc.scopeRunsIn')}</b> {t('rc.scope.run.' + shown.runsIn)}{shown.fromSuggestion.length > 0 && <span className="muted"> {t('rc.scopeFromSuggestion')}</span>}</p>}
        <div className="row">
          <button type="button" className="btn sm" disabled={ro || !canTake} onClick={() => onChange({ nature: scope.nature ?? sug?.nature ?? null, context: scope.context ?? sug?.context ?? null })} data-testid="rc-scope-take">{t('rc.scopeTake')}</button>
          <button type="button" className="btn sm ghost" disabled={ro || (scope.nature === null && scope.context === null)} onClick={() => onChange({ nature: null, context: null })} data-testid="rc-scope-clear">{t('rc.scopeClear')}</button>
        </div>
      </div>
    </fieldset>
  )
}

function Field({ label, hint, cls = '', required, children }: { label: string; hint?: string; cls?: string; required?: boolean; children: ReactNode }) {
  return <label className={'f' + cls}><span>{label}{required ? ' *' : ''}</span>{children}{hint && <small className="muted">{hint}</small>}</label>
}

function ClauseRow({ tag, c, ops, opWord, terms, cls = '', onChange, removable, testid, meta }: {
  tag: string; c: Clause | null; ops: readonly string[]; opWord: (op: string) => string; terms: WorkshopView['glossary']; cls?: string; meta: SheetMeta
  onChange: (c: Clause | null) => void; removable?: boolean; testid: string
}) {
  const { t } = useI18n()
  const v = c ?? emptyClause()
  const up = (patch: Partial<Clause>) => onChange({ ...v, ...patch })
  const arity = meta.arity(v.operator)
  const listId = 'rc-terms-' + testid
  return (
    <div className={'rc-clause' + cls} role="group" aria-label={tag} data-testid={testid}>
      <span className="tag">{tag}</span>
      <input type="text" value={v.entity} maxLength={meta.len.entity} placeholder={t('rc.ph.entity')} aria-label={tag + ' · ' + t('rc.entity')} list={listId}
        onChange={e => { const tm = terms.find(x => x.term.toLowerCase() === e.target.value.trim().toLowerCase()); up({ entity: e.target.value, term_id: tm ? tm.id : null }) }} data-testid={testid + '-entity'} />
      <datalist id={listId}>{terms.map(x => <option key={x.id} value={x.term} />)}</datalist>
      <span className="dot" aria-hidden="true">.</span>
      <input type="text" value={v.attribute} maxLength={meta.len.attribute} placeholder={t('rc.ph.attribute')} aria-label={tag + ' · ' + t('rc.attribute')} onChange={e => up({ attribute: e.target.value })} data-testid={testid + '-attr'} />
      <select value={v.operator} aria-label={tag + ' · ' + t('rc.operator')} onChange={e => up({ operator: e.target.value })} data-testid={testid + '-op'}>
        <option value="">{t('rc.operator')}</option>{ops.map(o => <option key={o} value={o}>{opWord(o)}</option>)}</select>
      {arity === 'value' && <input type="text" value={v.value} maxLength={meta.len.clause_value} placeholder={t('rc.ph.value')} aria-label={tag + ' · ' + t('rc.value')} onChange={e => up({ value: e.target.value })} data-testid={testid + '-value'} />}
      {arity === 'values' && <input type="text" value={v.values.join(' ; ')} placeholder={t('rc.ph.values')} aria-label={tag + ' · ' + t('rc.values')} onChange={e => up({ values: splitValues(e.target.value) })} data-testid={testid + '-value'} />}
      {arity === 'none' && <span className="muted rc-novalue">{t('rc.noValue')}</span>}
      {v.term_id && <span className="rc-linked" title={t('rc.linkedTerm')}><Icon name="book" /></span>}
      {(removable || c) && <button type="button" className="btn ghost sm iconly" aria-label={t('rc.clearClause', { tag })} title={t('rc.clearClause', { tag })} onClick={() => onChange(null)}><Icon name="xmark" /></button>}
    </div>
  )
}

function SourceField({ label, text, id, sources, cls = '', onText, onId, testid, maxLen }: {
  maxLen: number; label: string; text: string; id: string | null; sources: NonNullable<WorkshopView['data_sources']>; cls?: string; onText: (v: string) => void; onId: (v: string | null) => void; testid: string
}) {
  const { t } = useI18n()
  return (
    <div className={'f' + cls}>
      <span>{label}</span>
      <input type="text" value={text} maxLength={maxLen} placeholder={t('rc.ph.source')} aria-label={label} onChange={e => onText(e.target.value)} data-testid={testid} />
      {sources.length > 0 && <select value={id ?? ''} aria-label={label + ' · ' + t('rc.fromMatrix')} onChange={e => onId(e.target.value || null)}>
        <option value="">{t('rc.fromMatrix')}</option>{sources.map(s => <option key={s.id} value={s.id}>{s.concept}{s.system ? ' · ' + s.system : ''}</option>)}</select>}
    </div>
  )
}
