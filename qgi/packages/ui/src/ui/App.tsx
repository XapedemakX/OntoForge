/**
 * Racine React de <qgi-view> : lit le vocabulaire (écran d'initialisation), puis affiche l'écran Requêtes d'OntoForge
 * (`@ontoforge/studio` = frontend/src/screens/queries/embed.tsx) branché sur `Backend`, qui sert ses appels dans la page.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EmbeddedStudio, type EmbedApi, type StudioMode } from '@ontoforge/studio'
import { Vocabulary, defaultFreeSparql, defaultPrefixes, validateTree, vocabItems, type InitProgress, type PredefinedRegistry } from '@qgi/core'
import { loadPredefinedRegistry, validateVocabulary } from '@qgi/core/schema'
import { getAdapter, registeredExecutors } from '../adapters.js'
import type { ConfigIssue, Mode, ResolvedConfig } from '../config.js'
import { detail, type QgiEventType } from '../events.js'
import { Backend, OUTPUTS, openInstance } from '../host/backend.js'
import { MOBILE_MAX, MobileProvider, useWidth } from '../host/size.js'
import { createTranslator, type Translate } from '../i18n.js'
import type { AppApi, OpenRequest } from '../open.js'
import { Runner } from '../run.js'
import { Icon } from './Icon.js'
import { InitScreen, SourceSummary } from './Init.js'

export type { AppApi, OpenRequest } from '../open.js'

type Emit = (type: QgiEventType, d: object) => void
type Phase = { kind: 'loading' } | { kind: 'error'; code: string; issues?: ConfigIssue[] } | { kind: 'ready'; vocab: Vocabulary; predefined: PredefinedRegistry | null; pqIssues: number }

/** largeurs (px) des feuilles d'OntoForge : `@media (max-width: N)` devient `.lt<N>` (scripts/studio.mjs) */
const BREAKS = [600, 720, 900, 1280]
const toStudio = (m: Mode): StudioMode => (m === 'guess' ? 'akinator' : m)
const fromStudio = (m: StudioMode): Mode => (m === 'akinator' ? 'guess' : m)
let generation = 0

export function App(p: { cfg: ResolvedConfig | null; issues: ConfigIssue[]; emit: Emit; uid: string; version: string; onApi: (api: AppApi | null) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const width = useWidth(ref)
  const mobile = width > 0 && width <= MOBILE_MAX
  const cls = ['qgi-app', ...(width > 0 ? BREAKS.filter((b) => width <= b).map((b) => 'lt' + b) : []), mobile ? 'is-mobile' : '', p.cfg?.theme.density === 'compact' ? 'compact' : ''].filter(Boolean).join(' ')
  return <div ref={ref} className={cls} lang={p.cfg?.languages.ui}><MobileProvider value={mobile}>{width > 0 && <Body {...p} />}</MobileProvider></div>
}

function Body({ cfg, issues, emit, uid, version, onApi }: Parameters<typeof App>[0]) {
  const uiLang = cfg?.languages.ui ?? 'fr'
  const hostI18n = getAdapter('i18n', cfg?.providers.i18n)
  const t = useMemo(() => createTranslator(uiLang, hostI18n), [uiLang, hostI18n])
  const [phase, setPhase] = useState<Phase>(cfg ? { kind: 'loading' } : { kind: 'error', code: 'config', issues })
  const [attempt, setAttempt] = useState(0)
  const [progress, setProgress] = useState<InitProgress | null>(null)
  const provider = cfg ? getAdapter('vocabulary', cfg.providers.vocabulary) : null
  const runner = useMemo(() => (cfg ? new Runner({
    endpoints: cfg.endpoints, executor: getAdapter('executor', cfg.providers.executor), hosts: registeredExecutors(), auth: getAdapter('auth', cfg.providers.executor),
    policy: getAdapter('endpointPolicy', cfg.providers.executor),
  }) : null), [cfg])

  useEffect(() => {
    if (!cfg || !runner) { emit('qgi-error', detail.error(null, 'invalid-query', t('qgi.err.config'))); return }
    if (runner.issues.length) { setPhase({ kind: 'error', code: 'config', issues: runner.issues }); emit('qgi-error', detail.error(null, 'not-configured', t('qgi.err.config'))); return }
    if (!provider) { setPhase({ kind: 'error', code: 'not-configured' }); emit('qgi-error', detail.error(null, 'not-configured', t('qgi.err.noVocabulary'))); return }
    const c = new AbortController()
    if (attempt > 0) setPhase({ kind: 'loading' })
    ;(async () => {
      try {
        const doc = await provider.load({ lang: cfg.languages.labels, signal: c.signal, onProgress: (x) => { if (!c.signal.aborted) setProgress(x) } })
        if (c.signal.aborted) return
        if (validateVocabulary(doc).length) throw Object.assign(new Error('vocabulary'), { code: 'invalid-query' })
        const vocab = new Vocabulary(doc as Record<string, unknown>, cfg.languages.labels, { maxEntries: cfg.limits.max_vocabulary })
        const { truncated } = vocabItems(vocab, cfg.languages.labels, cfg.limits.max_vocabulary)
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
        setPhase({ kind: 'ready', vocab, predefined, pqIssues })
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

  if (phase.kind === 'loading') return <div aria-busy="true"><InitScreen t={t} progress={progress} /></div>
  if (phase.kind === 'error' || !cfg || !runner) {
    const p = phase as Extract<Phase, { kind: 'error' }>
    const again = (p.code === 'vocabulary' || p.code === 'invalid-vocabulary' || p.code.startsWith('init.')) && provider
    return (
      <div className="notice error" role="alert" data-testid="qgi-fatal">
        <Icon name="triangle-exclamation" />
        <div>
          <b>{t('qgi.err.' + p.code)}</b>
          {p.issues && p.issues.length > 0 && <ul>{p.issues.slice(0, 10).map((i, k) => <li key={k}><code>{i.path || '/'}</code> {i.message}</li>)}</ul>}
          {p.code.startsWith('init.') && <p>{t('qgi.err.' + p.code + '.help')}</p>}
          {again && <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)} data-testid="qgi-retry"><Icon name="arrows-rotate" />{t('qgi.retry')}</button>}
        </div>
      </div>
    )
  }
  return <Ready cfg={cfg} t={t} phase={phase} runner={runner} provider={provider} emit={emit} uid={uid} version={version} onApi={onApi} hasI18n={!!hostI18n} />
}

function Ready({ cfg, t, phase, runner, provider, emit, uid, version, onApi, hasI18n }: {
  cfg: ResolvedConfig; t: Translate; phase: Extract<Phase, { kind: 'ready' }>; runner: Runner; provider: ReturnType<typeof getAdapter<'vocabulary'>>
  emit: Emit; uid: string; version: string; onApi: (api: AppApi | null) => void; hasI18n: boolean
}) {
  const store = getAdapter('store', cfg.providers.store)
  const translator = getAdapter('translator', cfg.providers.translator)
  const translates = useMemo(() => { try { return !!translator?.outputs().some((o) => (OUTPUTS as readonly string[]).includes(o)) } catch { return false } }, [translator])
  // clé d'instance neuve à chaque vocabulaire : rien de ce que l'écran garde en mémoire ne passe d'une source à l'autre
  const pid = useMemo(() => `${uid}-${++generation}`, [uid, phase])
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const close = openInstance(pid, new Backend({ cfg, vocab: phase.vocab, runner, provider, predefined: phase.predefined, store, translator: translates ? translator : null, t, emit }))
    setOpen(true)
    return close
  }, [pid]) // eslint-disable-line react-hooks/exhaustive-deps

  const modes = useMemo(() => cfg.modes.map(toStudio), [cfg])
  const sources = useMemo(() => { const l = runner.endpoints(cfg.languages.ui); return l.length ? l : [{ id: 'main', label: '' }] }, [runner, cfg])
  const prefixes = useMemo(() => Object.fromEntries(defaultPrefixes(phase.vocab)), [phase.vocab])
  const initialFree = useMemo(() => defaultFreeSparql(phase.vocab), [phase.vocab])
  // réglage explicite de l'hôte seulement ; sinon « Résultats en direct » appartient à l'utilisateur, éteint au départ, comme dans OntoForge
  const live = useMemo(() => (cfg.live.enabled ? { live: true, delay: cfg.live.delay_ms } : undefined), [cfg])
  // exemples de l'accueil de la recherche guidée : trois classes de cette source, pas celles de la démonstration d'OntoForge
  const start = useMemo(() => {
    const [a, b, c] = [...phase.vocab.classes].sort((x, y) => (y[1].known_individuals ?? 0) - (x[1].known_individuals ?? 0)).slice(0, 3).map(([iri]) => phase.vocab.label(iri))
    return c ? t('qgi.start', { a, b, c }) : undefined
  }, [phase.vocab, t])
  const translate = useCallback((k: string, params?: Record<string, string | number>) => {
    const v = hasI18n ? t(k, params) : k
    return v !== k ? v : k === 'q.empty.body' ? start : undefined
  }, [t, hasI18n, start])

  const setApi = useCallback((api: EmbedApi | null) => {
    if (!api) { onApi(null); return }
    const has = (m: Mode) => cfg.modes.includes(m)
    onApi({
      open(req: OpenRequest): boolean {
        if (typeof req.text === 'string' && has('search')) { api.openText(req.text.slice(0, cfg.limits.max_text)); return true }
        if (req.tree !== undefined) {
          if (!has('guided')) return false
          try { const q = validateTree(req.tree); if (!q.root.class_iri || !phase.vocab.classes.has(q.root.class_iri)) return false; api.openGuided(q) } catch { return false }
          return true
        }
        if (typeof req.sparql === 'string' && has('free')) { api.openSparql(req.sparql.slice(0, 100_000)); return true }
        if (req.mode && has(req.mode)) { api.setMode(toStudio(req.mode)); return true }
        return false
      },
    })
    emit('qgi-ready', detail.ready(cfg.modes, version))
  }, [cfg, phase, onApi, emit, version])
  const onMode = useCallback((a: StudioMode, b: StudioMode) => emit('qgi-mode-change', detail.modeChange(fromStudio(a), fromStudio(b))), [emit])

  if (!open) return null
  return (
    <>
      {phase.pqIssues > 0 && <p className="notice warn" role="status" data-testid="qgi-pq-invalid"><Icon name="triangle-exclamation" /> {t('qgi.err.predefined')}</p>}
      <EmbeddedStudio pid={pid} version={pid} lang={cfg.languages.ui === 'en' ? 'en' : 'fr'} modes={modes} sources={sources} defaultSource={runner.defaultEndpoint ?? sources[0].id}
        prefixes={prefixes} initialFree={initialFree} translates={translates} live={live} translate={translate} onApi={setApi} onMode={onMode}
        library={store?.list && cfg.library.enabled ? { editable: cfg.library.editable && store.writable !== false && !!store.save } : null} />
      <SourceSummary t={t} provider={provider} uiLang={cfg.languages.ui} />
    </>
  )
}
