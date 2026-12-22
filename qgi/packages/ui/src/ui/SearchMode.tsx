/**
 * Barre libre en langage naturel : autocomplétion, lecture de la phrase (rôle de chaque mot), mots non reconnus, « essayez : »,
 * notes de l'analyse, choix d'un individu ambigu, SPARQL produit, résultats en tableau (à la demande ou en direct).
 * Analyse, arbre et SPARQL : `parse` du cœur ; individus : `IndividualLoader` (une seule relance de l'analyse).
 */
import { useId, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { parse, tryInstead, type Analysis } from '@qgi/core'
import { detail } from '../events.js'
import { isGood, keptReason } from '../kept.js'
import type { Result } from '../run.js'
import { compactIri, safeText } from '../results.js'
import { readingSpans } from '../reading.js'
import { useQgi } from './context.js'
import { ComboList, useCombo } from './Combo.js'
import { Icon } from './icons.js'
import { Results, summary } from './Results.js'
import { CodeOut } from './CodeOut.js'
import { HostOutputs } from './HostOutputs.js'
import { useRun } from './useRun.js'

type Shown = Analysis & { text: string }

/** Texte sur lequel portent les positions des jetons : coupé à 300 points de code, puis NFC (comme le cœur). */
const analysedText = (s: string, max: number): string => Array.from(s).slice(0, max).join('').normalize('NFC')

export function SearchMode({ text, setText, onToFree, onToGuided }: {
  text: string; setText: (s: string) => void; onToFree?: (sparql: string) => void; onToGuided?: (tree: unknown) => boolean
}) {
  const ctx = useQgi()
  const { t, cfg, vocab, loader, labelsLang, uiLang, emit, items: baseItems, narrow } = ctx
  const [live, setLive] = useState(cfg.live.enabled)
  const [delay, setDelay] = useState(cfg.live.delay_ms)
  const [an, setAn] = useState<Shown | null>(null)
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [loadedTick, setLoadedTick] = useState(0)
  const [busy, setBusy] = useState(false)
  // L84 : derniers résultats valides (phrase comprise en entier, au moins une ligne) et phrase de la dernière exécution
  const [good, setGood] = useState<{ text: string; an: Shown; result: Result } | null>(null)
  const [ranFor, setRanFor] = useState<string | null>(null)
  const [noGuided, setNoGuided] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const ctl = useRef<AbortController | null>(null)
  const ambiguous = useRef(new Set<string>())
  const runner = useRun()
  const items = useMemo(() => { const ind = loader.items(); return ind.length ? [...ind, ...baseItems] : baseItems }, [loader, baseItems, loadedTick])
  const combo = useCombo({ items, value: text, setValue: setText, inputRef })
  const max = Math.min(cfg.limits.max_text, 300)
  const msgLang = uiLang === 'en' ? 'en' : 'fr'

  /** Analyse (et exécution si `run`) ; l'analyse précédente est annulée. */
  const go = useCallback(async (q: string, run: boolean) => {
    ctl.current?.abort()
    if (!q.trim()) { setAn(null); setGood(null); setRanFor(null); runner.reset(); return }
    const c = new AbortController()
    ctl.current = c
    setBusy(true)
    const opts = { lang: labelsLang, msgLang, limit: cfg.limits.live_rows, picks }
    let a = parse(q, loader.apply(vocab), opts)
    if (a.individual_requests.length && loader.available) {
      try {
        const { changed, reports } = await loader.load(a, c.signal)
        if (c.signal.aborted) return
        for (const r of reports) emit('qgi-individuals-loaded', detail.individualsLoaded(r.class, r.count, r.total, r.complete, r.cached))
        if (changed) { a = parse(q, loader.apply(vocab), opts); setLoadedTick((x) => x + 1) }
      } catch {
        if (c.signal.aborted) return
        // individus indisponibles : on garde l'analyse sans eux (repli par texte, comportement d'avant L75)
      }
    }
    if (c.signal.aborted) return
    for (const ch of a.individual_choices) {
      const k = ch.class + '|' + ch.key
      if (!ambiguous.current.has(k)) { ambiguous.current.add(k); emit('qgi-individual-ambiguous', detail.individualAmbiguous(ch.text, ch.class, ch.candidates.length)) }
    }
    const shown: Shown = { ...a, text: analysedText(q, max) }
    setAn(shown)
    setBusy(false)
    setNoGuided(false)
    emit('qgi-query-change', detail.queryChange({ mode: 'search', text: q, tree: a.tree, sparql: a.sparql, unmatched: a.unmatched }))
    if (run && a.sparql) {
      const r = await runner.run(a.sparql, live)
      if (c.signal.aborted || !r) return
      setRanFor(shown.text)
      if (isGood(a, r.rows.length)) setGood({ text: shown.text, an: shown, result: r })
    }
  }, [vocab, loader, labelsLang, msgLang, cfg, picks, emit, runner.run, runner.reset, live, max]) // eslint-disable-line react-hooks/exhaustive-deps

  // anti-rebond : analyse à chaque pause de frappe ; exécution seulement si « Résultats en direct » est coché
  useEffect(() => {
    const h = window.setTimeout(() => void go(text, live), delay)
    return () => window.clearTimeout(h)
  }, [text, live, delay, picks]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => ctl.current?.abort(), [])

  const kept = keptReason(good, an, { ran: runner.ran, busy: runner.busy, rows: runner.result ? runner.result.rows.length : null, forText: ranFor })
  const view = kept && good ? good.an : an
  const shownRun = kept && good ? { ...runner, result: good.result, error: null } : runner
  const guidedTree = view?.tree ? (view.tree_logic ?? view.tree) : null
  const toGuided = onToGuided && guidedTree ? () => {
    // tree_logic (OU en groupes) d'abord, comme l'écran d'OntoForge ; l'arbre à étapes sinon
    const ok = (view?.tree_logic ? onToGuided(view.tree_logic) : false) || onToGuided(view!.tree)
    if (!ok) setNoGuided(true)
  } : undefined
  const tries = an && (an.unmatched.length > 0 || !an.tree) ? tryInstead(items, an.unmatched) : []
  const widened = !!an?.widened
  const helpId = `${ctx.uid}-search-help`
  const resultsId = `${ctx.uid}-search-results`
  // C4 (revue mobile) : une seule région d'état permanente (analyse en cours, choix d'un individu à faire), seul son texte change
  const choice = an?.individual_choices[0]
  const status = busy ? t('qgi.analysing') : choice ? t('qgi.ind.choose', { w: choice.text, n: choice.candidates.length }) : ''
  // I1 (revue mobile) : au doigt, le champ remonte en haut de la zone visible pour laisser la place aux suggestions
  const onFocus = () => {
    if (!globalThis.matchMedia?.('(pointer: coarse)').matches) return
    const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => inputRef.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }), 50)
  }
  const settings = (
    <>
      {cfg.live.user_adjustable && (
        <>
          <label className="qgi-check"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} data-testid="qgi-live" /><span>{t('qgi.live')}</span></label>
          <label className={'qgi-range' + (live ? '' : ' qgi-off')}>
            <span>{t('qgi.delay')}</span>
            <input type="range" min={100} max={1500} step={50} value={delay} disabled={!live} aria-valuetext={t('qgi.delay.ms', { n: delay })}
              onChange={(e) => setDelay(Math.min(1500, Math.max(100, Number(e.target.value) || 300)))} data-testid="qgi-delay" />
            <output aria-hidden="true">{t('qgi.delay.ms', { n: delay })}</output>
          </label>
        </>
      )}
      {loader.available && (
        <button type="button" className="qgi-btn qgi-ghost" disabled={!text.trim()} title={t('qgi.ind.refresh.tip')} data-testid="qgi-ind-refresh"
          onClick={() => { loader.clear(); setLoadedTick((x) => x + 1); void go(text, live) }}><Icon name="refresh" /><span>{t('qgi.ind.refresh')}</span></button>
      )}
    </>
  )
  const hasSettings = cfg.live.user_adjustable || loader.available

  return (
    <div className="qgi-search" data-testid="qgi-search">
      <form className="qgi-bar" role="search" onSubmit={(e) => { e.preventDefault(); void go(text, true) }}>
        <div className="qgi-combo">
          <Icon name="search" />
          <input ref={inputRef} type="text" className="qgi-input" value={text} maxLength={max} placeholder={t('qgi.search.ph')}
            aria-label={t('qgi.search.label')} aria-describedby={helpId} autoComplete="off" spellCheck={false} data-testid="qgi-search-input"
            {...combo.inputProps}
            onFocus={onFocus}
            onChange={(e) => combo.onChange(e.target.value, e.target.selectionStart)}
            onKeyDown={(e) => { combo.onKeyDown(e) }} />
          <ComboList combo={combo} />
        </div>
        <button type="submit" className="qgi-btn qgi-primary" disabled={!text.trim()} data-testid="qgi-run"><Icon name="play" /><span>{t('qgi.run')}</span></button>
      </form>
      {/* I6 (revue mobile) : sous 640 px, direct, pause et rafraîchissement dans un repli « Réglages » fermé ; aide clavier masquée au doigt */}
      {narrow && hasSettings ? (
        <details className="qgi-fold qgi-settings" data-testid="qgi-settings">
          <summary><Icon name="chevronRight" /><Icon name="tag" /><span>{t('qgi.settings')}</span></summary>
          <div className="qgi-fold-body qgi-opts">{settings}</div>
        </details>
      ) : (
        <div className="qgi-opts">{settings}</div>
      )}
      <span id={helpId} className="qgi-muted qgi-small qgi-kbd-help">{t('qgi.search.help')}</span>
      <span className="qgi-sr" role="status" aria-live="polite" data-testid="qgi-search-status">{status}</span>
      {an && <Reading an={an} />}
      {/* I6 : sur téléphone, la ligne d'état des résultats juste sous la lecture de la phrase (bouton vers les résultats) */}
      {narrow && shownRun.result && !shownRun.busy && (
        <button type="button" className="qgi-btn qgi-ghost qgi-jump" data-testid="qgi-res-jump"
          onClick={() => { const el = inputRef.current?.getRootNode() as ShadowRoot | Document | undefined; el?.getElementById?.(resultsId)?.focus() }}>
          <Icon name="arrowDown" /><span>{summary(t, shownRun.result)}</span><span className="qgi-sr"> {t('qgi.res.jump')}</span></button>
      )}
      {an && an.individual_choices.length > 0 && <Choices an={an} picks={picks} onPick={(k, iri) => setPicks((p) => ({ ...p, [k]: iri }))} />}
      {an && an.unmatched.length > 0 && (
        <p className="qgi-unmatched" data-testid="qgi-unmatched"><Icon name="info" /> <span>{t('qgi.unmatched')}</span>{' '}
          {an.unmatched.map((u) => <mark key={u} className="qgi-tok qgi-r-unknown">{u}</mark>)}</p>
      )}
      {an && !an.tree && <p className="qgi-notice" role="status" data-testid="qgi-nomatch"><Icon name="info" /> <span>{t('qgi.nomatch')}</span></p>}
      {tries.length > 0 && (
        <p className="qgi-try" data-testid="qgi-try"><span className="qgi-muted">{t('qgi.try')}</span>
          {tries.map((x) => (
            <button type="button" key={x.item.kind + x.item.label} className="qgi-chip" title={x.word ? t('qgi.try.replace', { w: x.word }) : undefined}
              onClick={() => { setText(x.word ? replaceWord(text, x.word, x.item.label) : `${text.trimEnd()} ${x.item.label}`.trim()); inputRef.current?.focus() }}>{x.item.label}</button>
          ))}
        </p>
      )}
      {an && an.notes.length > 0 && (
        <ul className={'qgi-notes' + (widened ? ' qgi-warn' : '')} role={widened ? 'status' : undefined} data-testid="qgi-notes">
          {an.notes.map((n, i) => <li key={i}>{widened && i === 0 && <Icon name="alert" />} {n.text}</li>)}
        </ul>
      )}
      {kept && <p className="qgi-notice qgi-kept" role="status" data-testid="qgi-kept"><Icon name="clock" /> <span>{t('qgi.kept.' + kept)}</span></p>}
      {view?.sparql && toGuided && (
        <div className="qgi-actions">
          <button type="button" className="qgi-btn" onClick={toGuided} data-testid="qgi-to-guided"><Icon name="route" /><span>{t('qgi.out.toGuided')}</span></button>
          {noGuided && <span className="qgi-notice qgi-warn" role="status" data-testid="qgi-to-guided-none"><Icon name="alert" /> {t('qgi.toGuided.none')}</span>}
        </div>
      )}
      <Results state={shownRun} idle={view?.sparql ? t('qgi.res.idle') : undefined} id={resultsId} tree={view?.tree} />
      {view?.sparql && <HostOutputs tree={view.tree} sparql={view.sparql} />}
      {view?.sparql && <CodeOut sparql={view.sparql} tree={view.tree} onToFree={onToFree} />}
    </div>
  )
}

/** Remplace la dernière occurrence de `word` (mot entier) par `by`. */
function replaceWord(text: string, word: string, by: string): string {
  const i = text.toLowerCase().lastIndexOf(word.toLowerCase())
  return i < 0 ? `${text.trimEnd()} ${by}` : text.slice(0, i) + by + text.slice(i + word.length)
}

/** Lecture de la phrase : chaque mot avec son rôle (classe, relation, attribut, valeur…), mots non reconnus marqués. I8 (revue
 * mobile) : le rôle est écrit en texte masqué après chaque mot (lecteur d'écran), un bouton au bout de la phrase ouvre la légende des couleurs, juste dessous, et un mot
 * touché affiche son rôle sous la phrase (le `title` ne se voit pas au doigt). */
function Reading({ an }: { an: Shown }) {
  const { t } = useQgi()
  const [sel, setSel] = useState<number | null>(null)
  const [legend, setLegend] = useState(false)
  const legendId = useId()
  useEffect(() => setSel(null), [an])
  if (!an.tokens.length) return null
  const out: ReactNode[] = []
  const tips: string[] = []
  let pos = 0
  // L95 : un libellé de plusieurs mots (« made by ») est surligné d'un seul tenant
  const spans = readingSpans(an.tokens, an.text, (k) => [k.start_utf16, k.end_utf16])
  spans.forEach(({ first: k, start, end }, i) => {
    if (start > pos) out.push(<span key={'g' + i}>{an.text.slice(pos, start)}</span>)
    const role = k.role || 'stop'
    const ind = k.role === 'value' && !!k.iri && k.use === 'filter'
    const what = ind ? t('qgi.role.individual') : t('qgi.role.' + role)
    const tip = k.label ? `${what} : ${safeText(k.label, 200)}` : what
    tips[i] = tip
    out.push(<mark key={i} className={`qgi-tok qgi-r-${role}${ind ? ' qgi-ind' : ''}${sel === i ? ' qgi-tok-on' : ''}`} title={tip} onClick={() => setSel((x) => (x === i ? null : i))}>
      {an.text.slice(start, end)}<span className="qgi-sr"> ({tip})</span></mark>)
    pos = end
  })
  if (pos < an.text.length) out.push(<span key="end">{an.text.slice(pos)}</span>)
  const picked = sel !== null && spans[sel] ? { text: an.text.slice(spans[sel].start, spans[sel].end) } : null
  return (
    <div className="qgi-reading-box">
      <div className="qgi-reading-line">
        <p className="qgi-reading" data-testid="qgi-reading"><span className="qgi-sr">{t('qgi.reading')} : </span>{out}</p>
        <button type="button" className="qgi-icon-btn qgi-legend-btn" aria-expanded={legend} aria-controls={legendId} aria-label={t('qgi.legend')} title={t('qgi.legend')}
          onClick={() => setLegend((o) => !o)} data-testid="qgi-legend-btn"><Icon name="info" /></button>
      </div>
      {picked && <p className="qgi-small qgi-tok-detail" aria-hidden="true" data-testid="qgi-token-detail">« {picked.text} » : {tips[sel as number]}</p>}
      <div id={legendId} hidden={!legend} className="qgi-legend" role="group" aria-label={t('qgi.legend')} data-testid="qgi-legend">
        {(['class', 'relation', 'attribute', 'value', 'unknown'] as const).map((r) => <mark key={r} className={`qgi-tok qgi-r-${r}`}>{t('qgi.role.' + r)}</mark>)}
        <mark className="qgi-tok qgi-r-value qgi-ind">{t('qgi.role.individual')}</mark>
        <span className="qgi-muted qgi-small qgi-legend-tap">{t('qgi.legend.tap')}</span>
      </div>
    </div>
  )
}

/** L75 : un mot qui désigne plusieurs individus n'est jamais deviné : l'utilisateur choisit (libellés et IRI en texte). I3 (revue
 * mobile) : sous un libellé en double, l'IRI abrégée est écrite (le `title` ne se voit pas au doigt) ; l'annonce passe par la
 * région d'état permanente de la barre. */
function Choices({ an, picks, onPick }: { an: Shown; picks: Record<string, string>; onPick: (key: string, iri: string) => void }) {
  const { t, vocab } = useQgi()
  return (
    <div className="qgi-notice qgi-choices" role="group" aria-label={t('qgi.ind.choose.title')} data-testid="qgi-choices">
      {an.individual_choices.map((c) => {
        const labels = c.candidates.map((x) => safeText(x.label, 200))
        return (
          <p key={c.key + c.class}>
            <b>{t('qgi.ind.choose', { w: c.text, n: c.candidates.length })}</b>{' '}
            {c.candidates.map((x, i) => {
              const twin = labels.filter((l) => l === labels[i]).length > 1
              return (
                <button type="button" key={x.iri} className={'qgi-chip' + (twin ? ' qgi-chip-2' : '')} aria-pressed={picks[c.key] === x.iri} title={x.iri} data-testid="qgi-choice"
                  onClick={() => onPick(c.key, x.iri)}>
                  <span>{labels[i]}</span>
                  {twin && <span className="qgi-chip-sub" data-testid="qgi-choice-iri">{safeText(compactIri(x.iri, vocab.prefixes), 120)}</span>}
                </button>
              )
            })}
          </p>
        )
      })}
    </div>
  )
}
