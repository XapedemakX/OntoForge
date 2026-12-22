/**
 * Racine React de <qgi-view> : chargement du vocabulaire (adaptateur `VocabularyProvider`), des requêtes prédéfinies et du
 * registre d'endpoints, onglets des modes (`config.modes`), choix de l'endpoint, API publique (`open`).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Vocabulary, stepsToLogic, vocabItems, type InitProgress, type PredefinedRegistry, type VocabItem } from '@qgi/core'
import { loadPredefinedRegistry, validateVocabulary } from '@qgi/core/schema'
import { getAdapter, registeredExecutors } from '../adapters.js'
import type { ConfigIssue, Mode, ResolvedConfig } from '../config.js'
import { detail, type QgiEventType } from '../events.js'
import { fromTree, identifying, type Draft } from '../guided.js'
import { createTranslator } from '../i18n.js'
import { IndividualLoader } from '../individuals.js'
import type { AppApi, OpenRequest } from '../open.js'
import { Runner } from '../run.js'
import { QgiContext, type Ctx } from './context.js'
import { FreeMode } from './FreeMode.js'
import { GuessMode, NO_GAME, type Game } from './GuessMode.js'
import { GuidedMode } from './GuidedMode.js'
import { Icon } from './icons.js'
import { InitScreen, SourceSummary } from './Init.js'
import { Library } from './Library.js'
import { Predefined } from './Predefined.js'
import { SearchMode } from './SearchMode.js'

export type { AppApi, OpenRequest } from '../open.js'

type Phase = { kind: 'loading' } | { kind: 'error'; code: string; issues?: ConfigIssue[] } | { kind: 'ready'; vocab: Vocabulary; items: VocabItem[]; predefined: PredefinedRegistry | null; pqIssues: number }

export function App({ cfg, issues, emit, uid, version, onApi }: {
  cfg: ResolvedConfig | null; issues: ConfigIssue[]; emit: (type: QgiEventType, d: object) => void; uid: string; version: string
  onApi: (api: AppApi | null) => void
}) {
  const uiLang = cfg?.languages.ui ?? 'fr'
  const hostI18n = getAdapter('i18n', cfg?.providers.i18n)
  const t = useMemo(() => createTranslator(uiLang, hostI18n), [uiLang, hostI18n])
  const [phase, setPhase] = useState<Phase>(cfg ? { kind: 'loading' } : { kind: 'error', code: 'config', issues })
  // C2 (revue mobile) : « Réessayer » après un échec du chargement du vocabulaire
  const [attempt, setAttempt] = useState(0)
  const [progress, setProgress] = useState<InitProgress | null>(null)
  const provider = cfg ? getAdapter('vocabulary', cfg.providers.vocabulary) : null
  const runner = useMemo(() => (cfg ? new Runner({
    endpoints: cfg.endpoints, executor: getAdapter('executor', cfg.providers.executor), hosts: registeredExecutors(), auth: getAdapter('auth', cfg.providers.executor),
    policy: getAdapter('endpointPolicy', cfg.providers.executor),
  }) : null), [cfg])
  const loader = useMemo(() => new IndividualLoader(provider), [provider])

  useEffect(() => {
    if (!cfg || !runner) { emit('qgi-error', detail.error(null, 'invalid-query', t('qgi.err.config'))); return }
    if (runner.issues.length) { setPhase({ kind: 'error', code: 'config', issues: runner.issues }); emit('qgi-error', detail.error(null, 'not-configured', t('qgi.err.config'))); return }
    if (!provider) { setPhase({ kind: 'error', code: 'not-configured' }); emit('qgi-error', detail.error(null, 'not-configured', t('qgi.err.noVocabulary'))); return }
    const c = new AbortController()
    if (attempt > 0) setPhase({ kind: 'loading' })
    ;(async () => {
      try {
        const doc = await provider.load({ lang: cfg.languages.labels, signal: c.signal, onProgress: (p) => { if (!c.signal.aborted) setProgress(p) } })
        if (c.signal.aborted) return
        if (validateVocabulary(doc).length) throw Object.assign(new Error('vocabulary'), { code: 'invalid-query' })
        const vocab = new Vocabulary(doc as Record<string, unknown>, cfg.languages.labels, { maxEntries: cfg.limits.max_vocabulary })
        const { items, truncated } = vocabItems(vocab, cfg.languages.labels, cfg.limits.max_vocabulary)
        emit('qgi-vocabulary-loaded', detail.vocabularyLoaded({
          source: (doc as { source?: { name?: string } }).source?.name ?? null, classes: vocab.classes.size, relations: vocab.relations.size,
          attributes: vocab.attributes.size, values: vocab.individuals.size + vocab.literals.length, truncated,
        }))
        let predefined: PredefinedRegistry | null = null
        let pqIssues = 0
        const ref = cfg.predefined_queries
        if (ref !== null) {
          let pdoc: unknown = ref
          if (typeof ref === 'string') {
            const store = getAdapter('store', cfg.providers.store)
            pdoc = store?.predefined ? (await store.predefined(ref, c.signal)).document : null
          }
          if (c.signal.aborted) return
          if (pdoc !== null) {
            const r = loadPredefinedRegistry(pdoc, { vocab, endpoints: runner.registry })
            predefined = r.registry
            pqIssues = r.issues.length
          } else pqIssues = 1
        }
        setPhase({ kind: 'ready', vocab, items, predefined, pqIssues })
        emit('qgi-ready', detail.ready(cfg.modes, version))
      } catch (e) {
        if (c.signal.aborted) return
        const init = (e as { initCode?: string })?.initCode
        const code = init ? 'init.' + init : (e as { code?: string })?.code === 'invalid-query' ? 'invalid-vocabulary' : 'vocabulary'
        setProgress(null)
        setPhase({ kind: 'error', code })
        emit('qgi-error', detail.error(null, code === 'invalid-vocabulary' ? 'invalid-query' : 'unreachable', t('qgi.err.' + code)))
      }
    })()
    return () => c.abort()
  }, [cfg, runner, provider, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  if (phase.kind === 'loading') return <div className="qgi-root" aria-busy="true"><InitScreen t={t} progress={progress} /></div>
  if (phase.kind === 'error' || !cfg || !runner) {
    const p = phase as Extract<Phase, { kind: 'error' }>
    return (
      <div className="qgi-root">
        <div className="qgi-notice qgi-error" role="alert" data-testid="qgi-fatal">
          <Icon name="alert" />
          <div>
            <p><b>{t('qgi.err.' + (p.code ?? 'config'))}</b></p>
            {p.issues && p.issues.length > 0 && <ul className="qgi-small">{p.issues.slice(0, 10).map((i, k) => <li key={k}><code>{i.path || '/'}</code> {i.message}</li>)}</ul>}
            {p.code?.startsWith('init.') && <p className="qgi-small">{t('qgi.err.' + p.code + '.help')}</p>}
            {(p.code === 'vocabulary' || p.code === 'invalid-vocabulary' || p.code?.startsWith('init.')) && provider && (
              <button type="button" className="qgi-btn" onClick={() => setAttempt((n) => n + 1)} data-testid="qgi-retry"><Icon name="refresh" /><span>{t('qgi.retry')}</span></button>
            )}
          </div>
        </div>
      </div>
    )
  }
  return <Ready cfg={cfg} t={t} phase={phase} runner={runner} loader={loader} provider={provider} emit={emit} uid={uid} onApi={onApi} />
}

function Ready({ cfg, t, phase, runner, loader, provider, emit, uid, onApi }: {
  cfg: ResolvedConfig; t: Ctx['t']; phase: Extract<Phase, { kind: 'ready' }>; runner: Runner; loader: IndividualLoader
  provider: Ctx['provider']; emit: Ctx['emit']; uid: string; onApi: (api: AppApi | null) => void
}) {
  const [mode, setModeState] = useState<Mode>(cfg.modes[0])
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [sparql, setSparql] = useState<string | null>(null)
  const [endpointId, setEndpointId] = useState<string | null>(runner.defaultEndpoint)
  const [guidedNote, setGuidedNote] = useState<number>(0)
  // Devinette : la partie survit à un changement d'onglet
  const [game, setGame] = useState<Game>(NO_GAME)
  const current = useRef<{ mode: string; tree?: object | null; sparql?: string | null } | null>(null)
  const translator = getAdapter('translator', cfg.providers.translator)
  const store = getAdapter('store', cfg.providers.store)
  const modeRef = useRef(mode)
  modeRef.current = mode
  const rootRef = useRef<HTMLDivElement>(null)
  const narrow = useNarrow(rootRef)
  const setMode = useCallback((m: Mode) => {
    if (m === modeRef.current || !cfg.modes.includes(m)) return
    emit('qgi-mode-change', detail.modeChange(modeRef.current, m))
    current.current = null
    setModeState(m)
  }, [cfg.modes, emit])

  /** Ouvre une phrase, un arbre (forme `logic` éditée telle quelle ; arbre à étapes réécrit par `stepsToLogic` du cœur) ou du SPARQL. */
  const openReq = useCallback((req: OpenRequest): boolean => {
    if (typeof req.text === 'string' && cfg.modes.includes('search')) { setText(req.text.slice(0, 2000)); setMode('search'); return true }
    if (req.tree !== undefined) {
      if (!cfg.modes.includes('guided')) return false
      let d = fromTree(req.tree, phase.vocab)
      let dropped = 0
      if (!d) {
        const lf = stepsToLogic(req.tree)
        if (lf) {
          d = fromTree(lf.tree, phase.vocab, lf)
          if (d) {
            dropped = lf.select.length - d.columns.length + lf.dropped.order
            // éléments sans libellé (« ro_117 ») : le numéro et la date de la classe cherchée suivent la première colonne
            const v = d.rootVar
            const extra = d.columns.some((c) => c.var === v && (c.property_iri || c.label)) ? [] : identifying(phase.vocab, d.rootClass).map((p) => ({ var: v, property_iri: p, label: false }))
            const at = d.columns.findIndex((c) => c.var === v) + 1
            d = { ...d, columns: [...d.columns.slice(0, at), ...extra, ...d.columns.slice(at)] }
          }
        }
      }
      if (!d) return false
      setDraft(d); setGuidedNote(dropped); setMode('guided'); return true
    }
    if (typeof req.sparql === 'string' && cfg.modes.includes('free')) { setSparql(req.sparql.slice(0, 100000)); setMode('free'); return true }
    if (req.mode && cfg.modes.includes(req.mode)) { setMode(req.mode); return true }
    return false
  }, [phase.vocab, cfg.modes, setMode])
  useEffect(() => {
    onApi({ open: openReq })
    return () => onApi(null)
  }, [openReq, onApi])
  // la dernière requête de chaque vue est retenue pour « Enregistrer » (bibliothèque)
  const emitQ: Ctx['emit'] = useCallback((type, d) => {
    if (type === 'qgi-query-change') current.current = d as { mode: string }
    emit(type, d)
  }, [emit])

  const ctx: Ctx = useMemo(() => ({
    cfg, t, uiLang: cfg.languages.ui, labelsLang: cfg.languages.labels, vocab: phase.vocab, items: phase.items, runner, predefined: phase.predefined,
    provider, loader, endpointId, setEndpointId, emit: emitQ, uid, translator, store, currentQuery: () => current.current, openQuery: openReq,
    narrow,
  }), [cfg, t, phase, runner, provider, loader, endpointId, emitQ, uid, translator, store, openReq, narrow])
  const toFree = cfg.modes.includes('free') ? (s: string) => { setSparql(s); setMode('free') } : undefined
  const endpoints = runner.endpoints(cfg.languages.ui)
  const tabKeys = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = cfg.modes.indexOf(mode)
    const j = e.key === 'ArrowRight' ? (i + 1) % cfg.modes.length : e.key === 'ArrowLeft' ? (i - 1 + cfg.modes.length) % cfg.modes.length : e.key === 'Home' ? 0 : e.key === 'End' ? cfg.modes.length - 1 : -1
    if (j < 0) return
    e.preventDefault()
    const list = e.currentTarget.parentElement
    setMode(cfg.modes[j])
    window.requestAnimationFrame(() => list?.querySelectorAll<HTMLButtonElement>('[role=tab]')[j]?.focus())
  }
  return (
    <QgiContext.Provider value={ctx}>
      <div ref={rootRef} className={'qgi-root' + (cfg.theme.density === 'compact' ? ' qgi-compact' : '') + (narrow ? ' qgi-narrow' : '')} lang={cfg.languages.ui}>
        <div className="qgi-head">
          {cfg.modes.length > 1 && (
            <div className="qgi-tabs" role="tablist" aria-label={t('qgi.modes')}>
              {cfg.modes.map((m) => (
                <button key={m} type="button" role="tab" id={`${uid}-tab-${m}`} aria-selected={m === mode} aria-controls={`${uid}-panel`} tabIndex={m === mode ? 0 : -1}
                  className="qgi-tab" onClick={() => setMode(m)} onKeyDown={tabKeys} data-testid={`qgi-tab-${m}`} aria-label={t('qgi.mode.' + m)}>
                  <Icon name={m === 'search' ? 'search' : m === 'guided' ? 'list' : m === 'guess' ? 'question' : 'code'} />
                  {/* C1 (revue mobile) : libellé court sous 400 px de conteneur, nom complet en aria-label */}
                  <span className="qgi-tab-long">{t('qgi.mode.' + m)}</span><span className="qgi-tab-short" aria-hidden="true">{t('qgi.mode.short.' + m)}</span></button>
              ))}
            </div>
          )}
          {endpoints.length > 1 && (
            <label className="qgi-field qgi-endpoint"><span>{t('qgi.endpoint')}</span>
              <select value={endpointId ?? ''} onChange={(e) => setEndpointId(e.target.value)} data-testid="qgi-endpoint">
                {endpoints.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
              </select></label>
          )}
        </div>
        {phase.pqIssues > 0 && <p className="qgi-notice qgi-warn" role="status" data-testid="qgi-pq-invalid"><Icon name="alert" /> {t('qgi.pq.invalid')}</p>}
        <Predefined />
        <Library />
        <div id={`${uid}-panel`} role={cfg.modes.length > 1 ? 'tabpanel' : undefined} aria-labelledby={cfg.modes.length > 1 ? `${uid}-tab-${mode}` : undefined} className="qgi-panel">
          {mode === 'search' && <SearchMode text={text} setText={setText} onToFree={toFree} onToGuided={cfg.modes.includes('guided') ? (tree) => openReq({ tree }) : undefined} />}
          {mode === 'guided' && <GuidedMode draft={draft} setDraft={(d) => { setDraft(d); if (!d) setGuidedNote(0) }} onToFree={toFree} dropped={guidedNote} onDismiss={() => setGuidedNote(0)} />}
          {mode === 'free' && <FreeMode sparql={sparql} setSparql={setSparql} />}
          {mode === 'guess' && <GuessMode game={game} setGame={setGame} />}
        </div>
        <SourceSummary />
      </div>
    </QgiContext.Provider>
  )
}

/** Vrai quand la boîte de contenu de `ref` fait 640 px de large au plus (même seuil que `@container (max-width: 640px)`). */
function useNarrow(ref: { current: HTMLElement | null }, limit = 640): boolean {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      setNarrow(w > 0 && w <= limit)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, limit])
  return narrow
}
