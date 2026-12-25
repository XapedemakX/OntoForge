// L65 (L67 : point d'entrée unique, source locale par défaut, tolérance, « essayez : ») : barre de recherche en langage naturel (déterministe) : autocomplétion, mots reconnus surlignés, résultats en direct en option.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Icon, Krakie } from '../../kit'
import { useT } from '../../i18n'
import { CodeEditor } from '../../ui'
import { useVocab, searchApi, type SearchAnalysis, type SearchToken, type IndividualChoice } from '../../lib/vocabApi'
import { useVocabCombo, VocabList } from '../../lib/VocabCombo'
import { rememberValueLabels } from './valueLabels'
import { readingSpans } from './readingSpans'
import { clampDelay, currentWord, DELAY_MAX, DELAY_MIN, DELAY_STEP, expectedIndividualClass, individualCacheKey, individualItems, iriTail, loadLivePrefs, replaceWord, saveLivePrefs, tryInstead, type VocabItem } from '../../lib/vocabComplete'
import { Results } from './Results'
import { ObjLink } from './ObjectPanel'
import { qapi, type Guided, type InlineOrLocal, type RunResult, type StoreStats } from './qapi'
import { ApiError } from '../../api'

type Analysis = SearchAnalysis<Guided, RunResult> & { text: string }
const MAX = 300

/** `source` : où exécuter (L67 : triplestore local par défaut quand aucun endpoint n'est choisi) ; `text` est tenu par l'écran. */
export function SearchBar({ pid, lang, version, source, text, setText, runNow = false, onRan, live, onStore, onGuided, onSparql }: {
  pid: string; lang: string; version?: string
  source: { endpoint_id?: string; endpoint?: InlineOrLocal; label: string; local: boolean; fallback: boolean }
  text: string; setText: (s: string) => void; /** exécuter la phrase affichée sans attendre Entrée (phrase ouverte par l'hôte) ; `onRan` : demande prise */ runNow?: boolean; onRan?: () => void; /** réglage de départ des résultats en direct donné par l'hôte (sinon celui de l'utilisateur) */ live?: { live: boolean; delay: number }; onStore?: () => void
  onGuided?: (g: Guided) => void; onSparql?: (s: string) => void
}) {
  const t = useT()
  const [store, setStore] = useState<StoreStats | null>(null)
  const [loadingDemo, setLoadingDemo] = useState(false)
  // L67 : dernière requête qui a donné des lignes ; gardée à l'écran tant que la phrase en cours n'en donne pas (résultats progressifs)
  const [good, setGood] = useState<{ an: Analysis; res: RunResult } | null>(null)
  useEffect(() => { if (!text.trim()) setGood(null) }, [text])
  const [prefs, setPrefs] = useState(() => live ?? loadLivePrefs())
  const [an, setAn] = useState<Analysis | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [res, setRes] = useState<RunResult | null>(null)
  const [runErr, setRunErr] = useState<string | null>(null)
  const [ran, setRan] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const ctl = useRef<AbortController | null>(null)
  const baseItems = useVocab(pid, lang, version)
  // L75 : individus de la classe attendue (portée de la relation tapée), chargés à la demande par le serveur et gardés pour la session
  const [indItems, setIndItems] = useState<VocabItem[]>([])
  const indCache = useRef(new Map<string, VocabItem[]>())
  const [picks, setPicks] = useState<Record<string, string>>({})
  const refreshNext = useRef(false)
  const anKey = useRef('')   // L86 : phrase, choix et source de l'analyse affichée (`an`)
  const items = useMemo(() => (indItems.length ? [...indItems, ...baseItems] : baseItems), [indItems, baseItems])
  const combo = useVocabCombo({ items, value: text, setValue: setText, ref })
  useEffect(() => { if (!live) saveLivePrefs(prefs) }, [prefs]) // eslint-disable-line react-hooks/exhaustive-deps
  const ep = source.endpoint ? { endpoint: source.endpoint } : source.endpoint_id ? { endpoint_id: source.endpoint_id } : {}
  const epKey = JSON.stringify(ep)
  const picksKey = JSON.stringify(picks)
  // changement de projet ou de source : ce qui a été gardé côté page est jeté (le serveur garde par compte, projet et source)
  useEffect(() => { indCache.current.clear(); setIndItems([]); setPicks({}) }, [pid, epKey])

  /** Analyse (et exécution si `run`) ; la requête précédente est annulée. */
  const go = useCallback(async (q: string, run: boolean): Promise<Analysis | null> => {
    ctl.current?.abort()
    if (!q.trim()) { setAn(null); setRes(null); setRunErr(null); setErr(null); return null }
    const c = new AbortController(); ctl.current = c
    setBusy(true); setErr(null)
    try {
      // L75 : la source est envoyée aussi sans exécution, pour que le serveur charge les individus de la portée (mêmes contrôles que /query/run)
      const refresh = refreshNext.current
      refreshNext.current = false
      const body = { text: q.slice(0, MAX), lang, ...ep, ...(Object.keys(picks).length ? { picks } : {}), ...(refresh ? { refresh_individuals: true } : {}) }
      const a = run ? await searchApi.live<Guided, RunResult>(pid, body, c.signal) : await searchApi.parse<Guided, RunResult>(pid, body, c.signal)
      if (c.signal.aborted) return null
      setAn({ ...a, text: q }); anKey.current = JSON.stringify([q, picks, ep])
      if (run) {
        setRan(true); setRes(a.result ?? null); setRunErr(a.run_error ? a.run_error.message : null)
        if (a.guided && !a.widened && a.result && a.result.rows.length > 0) setGood({ an: { ...a, text: q }, res: a.result })
      }
      return { ...a, text: q }
    } catch (e) {
      if ((e as Error).name === 'AbortError' || c.signal.aborted) return null
      setErr((e as ApiError).message)
      return null
    } finally { if (!c.signal.aborted) setBusy(false) }
  }, [pid, lang, epKey, picksKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const typing = useRef(0)   // L100 : Entrée tapée avant la fin de l'anti-rebond : l'analyse en attente ne doit pas annuler l'exécution
  const asked = useRef<string | null>(null)   // phrase déjà lancée par `runNow` : l'analyse à la pause de frappe ne doit pas l'interrompre
  useEffect(() => { if (runNow) { asked.current = text; void go(text, true); onRan?.() } }, [runNow]) // eslint-disable-line react-hooks/exhaustive-deps
  // anti-rebond : analyse à chaque pause de frappe ; exécution seulement si « Résultats en direct » est coché
  useEffect(() => {
    if (asked.current === text) { asked.current = null; return }
    asked.current = null
    typing.current = window.setTimeout(() => void go(text, prefs.live), prefs.delay)
    return () => window.clearTimeout(typing.current)
  }, [text, prefs.live, prefs.delay, go])
  useEffect(() => () => ctl.current?.abort(), [])
  // autocomplétion des individus : après une relation (« made by ») ou une classe, les individus de la classe attendue commençant par le mot en cours
  useEffect(() => {
    const el = ref.current
    const w = currentWord(text, el?.selectionStart ?? text.length)
    const steps = (an?.guided as { steps?: { property_iri: string; to_class_iri?: string | null }[] } | null | undefined)?.steps
    const cls = an && w.word ? expectedIndividualClass(an.tokens, steps, w.start) : null
    if (!cls) { setIndItems([]); return }
    const key = individualCacheKey(pid, epKey, cls, w.word)
    const hit = indCache.current.get(key)
    if (hit) { setIndItems(hit); return }
    const c = new AbortController()
    const h = window.setTimeout(() => {
      searchApi.individuals(pid, { class: cls, q: w.word, limit: 8, lang, ...ep }, c.signal)
        .then(r => { const it = individualItems(r.items, cls); if (indCache.current.size > 200) indCache.current.clear(); indCache.current.set(key, it); setIndItems(it) })
        .catch(() => { if (!c.signal.aborted) setIndItems([]) })
    }, 200)
    return () => { window.clearTimeout(h); c.abort() }
  }, [text, an]) // eslint-disable-line react-hooks/exhaustive-deps
  /** L86 : l'arbre guidé vient d'une analyse qui correspond à la phrase, aux choix et à la source d'AUJOURD'HUI. Sinon (frappe récente, réponse
   *  pas encore arrivée, choix qui vient de changer), on relance l'analyse et on attend : jamais l'arbre d'une phrase plus courte (« … ren »
   *  qui n'est encore qu'un motif), et le serveur a eu le temps de charger les individus. */
  const toGuidedFrom = (a: Analysis | null) => {
    if (!a?.guided || !onGuided) return
    const tokens = a.tokens.filter(k => k.role === 'value' && k.iri && k.label)
    rememberValueLabels(tokens.map(k => [k.iri as string, k.label as string] as const))
    onGuided((a.guided_tree ?? a.guided) as Guided)
  }
  const toGuided = async () => {
    const fresh = an && !busy && anKey.current === JSON.stringify([text, picks, ep])
    toGuidedFrom(fresh ? an : await go(text, prefs.live))
  }
  const refreshIndividuals = () => { indCache.current.clear(); setIndItems([]); refreshNext.current = true; void go(text, prefs.live) }
  // triplestore local sans données : le dire (et proposer la démo) plutôt qu'un tableau vide muet
  const emptyLocal = source.local && !!res && res.rows.length === 0
  useEffect(() => { if (emptyLocal) qapi.storeStats(pid).then(setStore).catch(() => setStore(null)) }, [emptyLocal, pid, version])
  const noData = emptyLocal && !!store && !store.graphs.some(g => g.kind === 'data')
  const loadDemo = async () => {
    setLoadingDemo(true)
    try { setStore(await qapi.storeLoad(pid, { sample: 'demo' })); onStore?.(); void go(text, true) } catch (e) { setErr((e as Error).message) } finally { setLoadingDemo(false) }
  }
  // L68 (R6) : une phrase en partie non comprise (`widened`) ne remplace pas des résultats valides : ils restent, avec la note
  const kept = !!good && !!an && an.text !== good.an.text && (!an.guided || !!an.widened || (ran && !!res && res.rows.length === 0))
  const view = kept ? good!.an : an
  const shownRes = (kept ? good!.res : res) as (RunResult & { total?: number | null }) | null
  const tries = an && (an.unmatched.length > 0 || !an.guided) ? tryInstead(items, an.unmatched) : []

  return (
    <section className="qfind" aria-label={t('qs.title')} data-tour="q-nl" data-testid="qsearch">
      <form className="qs-form" onSubmit={e => { e.preventDefault(); window.clearTimeout(typing.current); void go(text, true) }}>
        <span className="qnl-k" aria-hidden="true"><Krakie pose={busy ? 'reflechit' : 'loupe'} size={32} float={false} presence="decor" /></span>
        <div className="vc-wrap qs-input">
          <input ref={ref} type="search" value={text} maxLength={MAX} placeholder={t('qs.ph')} aria-label={t('qs.title')} aria-describedby="qs-help"
            data-testid="qs-input" autoComplete="off" spellCheck={false} {...combo.inputProps}
            onChange={e => combo.onChange(e.target.value, e.target.selectionStart)}
            onKeyDown={e => { combo.onKeyDown(e) }} />
          <VocabList combo={combo} />
        </div>
        <Button variant="primary" icon="play" type="submit" disabled={!text.trim()}>{t('q.run')}</Button>
        {onGuided && <Button icon="diagram-project" disabled={!text.trim() || !an?.guided} onClick={() => void toGuided()} data-testid="qs-ai">{t('qs.goGuided')}</Button>}
      </form>
      <div className="qs-opts">
        <label className="qt"><input type="checkbox" checked={prefs.live} onChange={e => setPrefs(p => ({ ...p, live: e.target.checked }))} data-testid="qs-live" />{t('qs.live')}</label>
        <label className={'qs-delay' + (prefs.live ? '' : ' off')}>
          <span>{t('qs.delay')}</span>
          <input type="range" min={DELAY_MIN} max={DELAY_MAX} step={DELAY_STEP} value={prefs.delay} disabled={!prefs.live} data-testid="qs-delay"
            aria-valuetext={t('qs.delay.ms', { n: prefs.delay })} onChange={e => setPrefs(p => ({ ...p, delay: clampDelay(e.target.value) }))} />
          <output aria-hidden="true">{t('qs.delay.ms', { n: prefs.delay })}</output>
        </label>
        <button type="button" className="qo add" onClick={refreshIndividuals} disabled={!text.trim()} title={t('qs.ind.refresh.tip')} data-testid="qs-ind-refresh"><Icon name="rotate" /> {t('qs.ind.refresh')}</button>
        {source.label && <span className="qs-src" data-testid="qs-source"><Icon name={source.local ? 'database' : 'plug'} /> {t('qs.source', { s: source.label })}{source.fallback && <span className="muted"> {t('qs.source.default')}</span>}</span>}
        <span id="qs-help" className="muted tiny">{t('qs.help')}</span>
      </div>
      {err && <div className="notice error" role="alert">{err}</div>}
      {an && <Reading tokens={an.tokens} text={an.text} />}
      {an && (an.individual_choices?.length ?? 0) > 0 && <Choices choices={an.individual_choices!} picks={picks} onPick={(k, iri) => setPicks(p => ({ ...p, [k]: iri }))} />}
      {an && an.unmatched.length > 0 && <p className="qs-un" data-testid="qs-unmatched"><Icon name="circle-question" /> {t('qs.unmatched')} {an.unmatched.map(u => <mark key={u} className="qs-tok qs-r-unknown">{u}</mark>)}</p>}
      {an && !an.guided && <p className="qs-none" role="status" data-testid="qs-nomatch"><Icon name="circle-info" /> {t('qs.nomatch')}</p>}
      {tries.length > 0 && <p className="qs-try" data-testid="qs-try"><span className="muted">{t('qs.try')}</span>
        {tries.map(x => <button type="button" key={x.item.kind + x.item.label} className="qo add" title={x.word ? t('qs.try.replace', { w: x.word }) : undefined}
          onClick={() => { setText(x.word ? replaceWord(text, x.word, x.item.label) : `${text.trimEnd()} ${x.item.label}`.trim()); ref.current?.focus() }}>{x.item.label}</button>)}</p>}
      {an && an.notes.length > 0 && <ul className={'qs-notes' + (an.widened ? ' warn' : '')} role={an.widened ? 'status' : undefined} data-testid="qs-notes">
        {an.notes.map((n, i) => <li key={i} className={an.widened ? '' : 'muted'}>{an.widened && i === 0 && <Icon name="triangle-exclamation" />} {n}</li>)}</ul>}
      {kept && <p className="qs-kept" role="status" data-testid="qs-kept"><Icon name="clock-rotate-left" /> {an && (!an.guided || an.widened) ? t('qs.kept.nomatch') : t('qs.kept.empty')}</p>}
      {view?.sparql && (
        <div className="qs-out">
          <div className="qs-res">
            {noData && <div className="notice soon" role="status" data-testid="qs-nodata"><Icon name="database" /><div><b>{t('qs.nodata')}</b><div>{t('qs.nodata.body')}</div>
              {store?.demo && <Button size="sm" icon="flask" disabled={loadingDemo} onClick={() => void loadDemo()} data-testid="qs-demo">{loadingDemo ? t('q.local.loading') : t('q.local.demo')}</Button>}</div></div>}
            {shownRes && shownRes.total != null && shownRes.total > shownRes.rows.length && <p className="muted tiny" data-testid="qs-total">{t('qs.total', { n: shownRes.rows.length, total: shownRes.total })}</p>}
            {(prefs.live || ran) && <Results res={shownRes} busy={busy && (prefs.live || ran)} error={kept ? null : runErr} ranOnce={ran} />}
            {!prefs.live && !ran && <p className="muted qres-empty">{t('qs.idle')}</p>}
          </div>
          <div className="qs-code">
            <div className="qcode-hd"><b>SPARQL</b><span className="grow" />
              {onGuided && view.guided && <Button size="sm" icon="diagram-project" onClick={() => toGuidedFrom(view)} data-testid="qs-to-guided">{t('qs.toGuided')}</Button>}
              {onSparql && <Button size="sm" icon="pen" onClick={() => onSparql(view.sparql!)} data-testid="qs-to-editor">{t('qs.toEditor')}</Button>}</div>
            <div className="qs-code-ed" data-testid="qs-sparql"><CodeEditor key={view.sparql.length + view.sparql.slice(-40)} value={view.sparql} readOnly filename="q.sparql" /></div>
          </div>
        </div>)}
    </section>
  )
}

/** Lecture de la phrase : chaque mot avec son rôle (classe, attribut, filtre…), les mots non reconnus marqués. */
function Reading({ tokens, text }: { tokens: SearchToken[]; text: string }) {
  const t = useT()
  if (!tokens.length) return null
  const out: ReactNode[] = []
  let pos = 0
  // L95 : un libellé de plusieurs mots (« made by ») est surligné d'un seul tenant ; positions UTF-16 (chaînes JavaScript) si fournies
  readingSpans(tokens, text, k => [k.start_utf16 ?? k.start, k.end_utf16 ?? k.end]).forEach(({ first: k, start, end }, i) => {
    if (start > pos) out.push(<span key={'g' + i}>{text.slice(pos, start)}</span>)
    const shown = text.slice(start, end)
    const ind = k.role === 'value' && !!k.iri && !!k.label && k.use === 'filter'
    const tip = ind ? `${t('qs.role.individual')} : ${k.label}` : k.role === 'unknown' ? t('qs.role.unknown') : k.label ? `${t('qs.role.' + k.role)} : ${k.label}${k.use ? ' · ' + t('qs.use.' + k.use) : ''}` : t('qs.role.' + k.role)
    out.push(<mark key={i} className={`qs-tok qs-r-${k.role}${k.use ? ' qs-u-' + k.use : ''}${ind ? ' qs-ind' : ''}`} title={tip} aria-label={`${shown} (${tip})`}>{ind ? <ObjLink iri={k.iri!} label={k.label!} title={tip}>{shown}</ObjLink> : shown}</mark>)
    pos = end
  })
  if (pos < text.length) out.push(<span key="end">{text.slice(pos)}</span>)
  return <p className="qs-reading" data-testid="qs-reading" aria-label={t('qs.reading')}>{out}</p>
}

/** L75 : un mot qui désigne plusieurs individus de la classe attendue n'est jamais deviné : l'utilisateur choisit (libellés et IRI affichés comme texte). */
function Choices({ choices, picks, onPick }: { choices: IndividualChoice[]; picks: Record<string, string>; onPick: (key: string, iri: string) => void }) {
  const t = useT()
  return (
    <div className="qs-choices notice soon" role="group" aria-label={t('qs.ind.choose.title')} data-testid="qs-choices">
      <Icon name="circle-question" />
      <div>
        {choices.map(c => (
          <p key={c.key + c.class}>
            <b>{t('qs.ind.choose', { w: c.text, n: c.candidates.length })}</b>{' '}
            {c.candidates.map(x => (
              <button type="button" key={x.iri} className="qo add" aria-pressed={picks[c.key] === x.iri} title={x.iri} data-testid="qs-choice"
                onClick={() => onPick(c.key, x.iri)}>{x.label} <span className="muted tiny">{iriTail(x.iri)}</span></button>))}
          </p>))}
      </div>
    </div>
  )
}
