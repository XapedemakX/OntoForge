import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ScreenProps } from '../../shell/types'
import { Icon, Button, Fold, Segmented } from '../../kit'
import { useT, useI18n } from '../../i18n'
import { useToast } from '../../ui'
import { announceActiveEndpoint, useActiveEndpoint } from '../settings/activeEndpoint'
import { Builder, useSuggestions, type Ctx } from './Builder'
import { CodePanel } from './CodePanel'
import { Results } from './Results'
import { ObjectPanel, ObjectScope, useObjectTrail } from './ObjectPanel'
import { Library } from './Library'
import { FreeSparql } from './FreeSparql'
import { SearchBar } from './SearchBar'
import { useVocab } from '../../lib/vocabApi'
import { sparqlVocab } from '../../lib/sparqlComplete'
import { TempEndpointForm } from './TempEndpoint'
import { LocalStorePanel } from './LocalStorePanel'
import { Predefined } from './Predefined'
import { Akinator } from './akinator/Akinator'   // L77 : drapeau serveur ONTOFORGE_AKINATOR, actif par défaut depuis L85
import { useAkinatorEnabled } from './akinator/api'
import { useAuth } from '../../auth/AuthGate'
import { LOCAL, localMode, useLocalMode } from './localStore'
import { tempStore, useTempEndpoint } from './tempEndpoint'
import { qapi, type BuildResult, type Endpoint, type Guided, type RootClass, type RunResult, type SavedQuery } from './qapi'
import { EMPTY, allNodes, fromGuided, localName, toGuided, type QState } from './model'
import { logicClasses } from './logic'
import { useAssistantContext } from '../../lib/assistantContext'
import { useMobile } from '../../shell/sidePref'
import './queries.css'

export function Queries({ p, target }: ScreenProps) {
  const t = useT(); const { lang } = useI18n(); const toast = useToast()
  const mob = useMobile()   // L44 : question en langage naturel, phrase guidée, résultats en cartes ; l'éditeur SPARQL libre reste sur ordinateur
  const savedActive = useActiveEndpoint()
  const auth = useAuth()
  const { temp, using } = useTempEndpoint()
  const { local } = useLocalMode()
  // L67 : sans endpoint choisi, le triplestore local du projet sert de source par défaut (jamais de silence)
  const fallbackLocal = !local && !using && !savedActive
  const useLocal = local || fallbackLocal
  const inline = useLocal ? LOCAL : using ? temp : null
  const active = useLocal ? { id: 'local', name: t('q.local.opt'), url: '' } : inline && 'url' in inline ? { id: 'temporaire', name: t('q.tmp.name.short'), url: inline.url } : savedActive

  // L100 : fiche de l'objet choisi, dans la colonne de droite
  const objSource = inline ? { endpoint: inline } : { endpoint_id: active?.id }
  const nav = useObjectTrail(p.id, objSource)
  const objOpen = nav.trail.length > 0
  const left = useRef<HTMLDivElement>(null)
  useEffect(() => { left.current?.toggleAttribute('inert', objOpen && mob) }, [objOpen, mob])   // téléphone : la fiche couvre l'écran

  const [tmpOpen, setTmpOpen] = useState(false)
  useEffect(() => { if (using) localMode.set(false) }, [using])  // un endpoint temporaire choisi remplace le triplestore local
  // L67 : un seul point d'entrée évident, la recherche libre ; phrase guidée et SPARQL libre restent des modes à part
  const [mode, setModeState] = useState<'search' | 'guided' | 'free'>('search')
  const akOn = useAkinatorEnabled()
  const [akTab, setAkTab] = useState(false)   // L77 : onglet prototype, à part des trois modes (toute bascule de mode le quitte)
  const setMode = useCallback((m: 'search' | 'guided' | 'free') => { setAkTab(false); setModeState(m) }, [])
  const [qtext, setQtext] = useState('')
  const [storeKey, setStoreKey] = useState(0)   // le panneau du triplestore se relit après un chargement depuis la barre
  const [state, setState] = useState<QState>(EMPTY)
  const [free, setFree] = useState(() => `PREFIX : <${(p.onto.meta.iri ?? 'https://example.org/onto').replace(/[#/]?$/, '#')}>\nSELECT ?s ?o WHERE {\n  ?s a :Vehicle .\n  ?s ?p ?o .\n} LIMIT 10`)
  const [roots, setRoots] = useState<RootClass[]>([])
  const [openAdd, setOpenAdd] = useState<string | null>(null); const [seed, setSeed] = useState('')
  const [build, setBuild] = useState<BuildResult | null>(null); const [buildErr, setBuildErr] = useState<string | null>(null); const [building, setBuilding] = useState(false)
  const [res, setRes] = useState<RunResult | null>(null); const [runErr, setRunErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [ranOnce, setRanOnce] = useState(false)
  const [endpoints, setEndpoints] = useState<Endpoint[]>([])
  const [libKey, setLibKey] = useState(0); const [activeSaved, setActiveSaved] = useState<string | null>(null)
  const resRef = useRef<HTMLDivElement>(null)

  useEffect(() => { qapi.roots(p.id, lang).then(r => setRoots(r.classes)).catch(() => setRoots([])) }, [p.id, lang, p.updated_at])
  useEffect(() => { qapi.endpoints().then(r => setEndpoints(r.endpoints)).catch(() => setEndpoints([])) }, [savedActive?.id, tmpOpen])
  useEffect(() => { setState(EMPTY); setBuild(null); setRes(null); setActiveSaved(null) }, [p.id])

  const classes = useMemo(() => [...new Set([...allNodes(state.root).map(n => n.classIri), ...logicClasses(state)])], [state])   // L69 : classes des conditions liées aussi
  const sug = useSuggestions(p.id, lang, classes)
  const guided = useMemo(() => toGuided(state), [state])
  const guidedKey = JSON.stringify(guided)

  // traduction en continu (SPARQL / Cypher / Curiosity / GraphQL) avec petite attente
  useEffect(() => {
    if (!guided) { setBuild(null); setBuildErr(null); return }
    setBuilding(true)
    const h = window.setTimeout(() => {
      qapi.build(p.id, guided, target).then(b => { setBuild(b); setBuildErr(null) }).catch(e => setBuildErr((e as Error).message)).finally(() => setBuilding(false))
    }, 300)
    return () => window.clearTimeout(h)
  }, [guidedKey, target, p.id, p.updated_at]) // eslint-disable-line react-hooks/exhaustive-deps

  const exec = useCallback(async (body: { guided?: Guided; sparql?: string }, limit?: number) => {
    setBusy(true); setRunErr(null); setRanOnce(true)
    try {
      setRes(await qapi.run(p.id, { ...body, ...(inline ? { endpoint: inline } : { endpoint_id: active?.id }), limit }))
      requestAnimationFrame(() => resRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
    } catch (e) { setRes(null); setRunErr(readable((e as Error).message, t)) } finally { setBusy(false) }
  }, [p.id, active?.id, inline, t])
  const labelOf = useCallback((iri: string) => {
    const r = roots.find(c => c.iri === iri); if (r) return r.label
    for (const s of Object.values(sug)) if (s && typeof s === 'object') { const o = [...s.outgoing, ...s.incoming].find(x => x.iri === iri); if (o) return o.label; const d = s.data_properties.find(x => x.iri === iri); if (d) return d.label }
    return localName(iri)
  }, [roots, sug])
  const load = (q: SavedQuery, run: boolean) => {
    setActiveSaved(q.id)
    if (q.guided) { setMode('guided'); setState(fromGuided(q.guided, labelOf)); if (run) void exec({ guided: q.guided }) }
    else if (q.sparql) { setMode('free'); setFree(q.sparql); if (run) void exec({ sparql: q.sparql }) }
  }
  // Requête guidée envoyée par l'assistant global (Krakie) : clé localStorage + évènement window.
  useEffect(() => {
    const take = (payload: { guided?: Guided; sparql?: string } | null) => {
      if (!payload) return
      if (payload.guided) { setMode('guided'); setState(fromGuided(payload.guided, labelOf)) }
      else if (payload.sparql) { setMode('free'); setFree(payload.sparql) }
    }
    const key = 'ontoforge.pending-query.' + p.id
    try { const raw = localStorage.getItem(key); if (raw) { localStorage.removeItem(key); take(JSON.parse(raw)) } } catch { /* stockage indisponible */ }
    const h = (e: Event) => { try { localStorage.removeItem(key) } catch { /* */ } take((e as CustomEvent).detail) }
    window.addEventListener('ontoforge:open-query', h)
    return () => window.removeEventListener('ontoforge:open-query', h)
  }, [p.id, roots.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useAssistantContext({ screen: 'queries', projectId: p.id, target, extra: { mode, guided: guided ?? undefined, sparql: mode === 'free' ? free.slice(0, 2000) : undefined },
    suggestions: [t('q.ai.s1'), t('q.ai.s2'), t('q.ai.s3')] }, [guidedKey, mode])
  const save = async (name: string) => {
    try {
      const s = mode === 'guided' ? await qapi.save(p.id, { name, guided }) : await qapi.save(p.id, { name, sparql: free })
      setActiveSaved(s.id); setLibKey(k => k + 1); toast(t('q.saved', { n: name }))
    } catch (e) { toast((e as Error).message) }
  }
  const pickEndpoint = async (id: string) => {
    if (id === '__new') { setTmpOpen(true); return }
    if (id === '__local') { tempStore.use(false); localMode.set(true); return }
    localMode.set(false)
    if (id === '__temp') { tempStore.use(true); return }
    tempStore.use(false)
    try { await qapi.setActive(id || null); const e = endpoints.find(x => x.id === id); announceActiveEndpoint(e ? { id: e.id, name: e.name, url: e.url } : null) } catch (e) { toast((e as Error).message) }
  }
  const savedAsActive = async (id: string) => {
    setTmpOpen(false)
    try { await qapi.setActive(id); const r = await qapi.endpoints(); setEndpoints(r.endpoints); const e = r.endpoints.find(x => x.id === id); announceActiveEndpoint(e ? { id: e.id, name: e.name, url: e.url } : null); toast(t('q.tmp.saved')) } catch (e) { toast((e as Error).message) }
  }
  const vocab = useVocab(p.id, lang, p.updated_at)
  const sparqlCompletions = useMemo(() => sparqlVocab(vocab, p.onto.meta.prefixes ?? {}, p.onto.meta.iri), [vocab, p.onto.meta.prefixes, p.onto.meta.iri])
  const ctx: Ctx = { toSearch: q => { setQtext(q); setMode('search') }, pid: p.id, lang, endpointId: inline ? null : active?.id ?? null, inline, sug, roots, state, set: f => setState(f), openAdd, setOpenAdd, seed, setSeed }
  const canRun = mode === 'guided' ? !!guided : mode === 'free' && !!free.trim()

  return (
    <div className="page qpage" data-safe>
      <div className="page-head">
        <h1>{t('nav.requetes')}</h1>
        <span className="grow" />
        <label className="qep" data-tour="q-endpoint"><Icon name="plug" /><span className="sr">{t('head.sparql')}</span>
          <select value={useLocal ? '__local' : inline ? '__temp' : savedActive?.id ?? ''} onChange={e => void pickEndpoint(e.target.value)} aria-label={t('head.sparql')}>
            {!active && <option value="">{t('head.sparqlNone')}</option>}
            {endpoints.map(e => <option key={e.id} value={e.id}>{e.name || e.url}</option>)}
            <option value="__local">{t('q.local.opt')}</option>
            {temp && <option value="__temp">{t('q.tmp.opt', { u: temp.url.replace(/^https?:\/\//, '') })}</option>}
            <option value="__new">{t('q.tmp.new')}</option>
          </select></label>
      </div>
      {useLocal && <LocalStorePanel key={storeKey} pid={p.id} version={p.updated_at} />}
      {tmpOpen && <TempEndpointForm pid={p.id} initial={temp} onClose={() => setTmpOpen(false)} onSaved={id => void savedAsActive(id)} />}
      <div className="qmode"><Segmented label={t('q.mode')} value={akTab && akOn ? 'akinator' : mode} onChange={(v: 'search' | 'guided' | 'free' | 'akinator') => (v === 'akinator' ? (setModeState('guided'), setAkTab(true)) : setMode(v))}
        items={[...(mob ? [['search', t('q.mode.search')], ['guided', t('q.mode.guided')]] : [['search', t('q.mode.search')], ['guided', t('q.mode.guided')], ['free', t('q.mode.free')]]), ...(akOn ? [['akinator', t('q.mode.akinator')]] : [])] as ['search' | 'guided' | 'free' | 'akinator', string][]} /></div>
      <ObjectScope nav={nav} source={objSource}>
      <div className={'qmain' + (objOpen ? ' with-obj' : '')}>
        <div className="qleft" ref={left}>
          <Predefined nav={nav} pid={p.id} lang={lang} version={p.updated_at} admin={!auth.enabled || !!auth.admin} />
          {mode === 'search' && <SearchBar pid={p.id} lang={lang} version={p.updated_at} text={qtext} setText={setQtext} onStore={() => setStoreKey(k => k + 1)}
            source={{ ...(inline ? { endpoint: inline } : { endpoint_id: active?.id }), label: active?.name ?? '', local: useLocal, fallback: fallbackLocal }}
            onGuided={g => { setMode('guided'); setActiveSaved(null); setState(fromGuided(g, labelOf)); setRes(null) }}
            onSparql={s => { setMode('free'); setActiveSaved(null); setFree(s) }} />}
          {akTab && akOn && <Akinator pid={p.id} lang={lang} version={p.updated_at} roots={roots}
            source={{ ...(inline ? { endpoint: inline } : { endpoint_id: active?.id }), label: active?.name ?? '' }}
            onGuided={g => { setMode('guided'); setActiveSaved(null); setState(fromGuided(g, labelOf)); setRes(null) }} />}
          {mode !== 'search' && !(akTab && akOn) && <>
          {mob && mode === 'free' && <pre className="q-ro mono" aria-label={t('q.mode.free')}>{free}</pre>}
          <div className={'qbuilder' + (mob ? (mode === 'free' ? ' mob-off' : '') : ' desk')} data-tour="q-builder">
            {mode === 'guided' ? <Builder ctx={ctx} /> : <FreeSparql pid={p.id} target={target} sparql={free} setSparql={setFree} onRun={() => void exec({ sparql: free })} busy={busy} completions={sparqlCompletions} />}
          </div>
          <div className={'qrun' + (mob ? ' mob' : ' desk')} data-ag-lift={mob ? '' : undefined}>
            {mode === 'guided' && state.root && <Button size="sm" variant="ghost" icon="rotate-left" onClick={() => { setState(EMPTY); setRes(null); setActiveSaved(null) }}>{t('q.reset')}</Button>}
            <span className="grow" />
            {!active && <span className="muted"><Icon name="plug-circle-xmark" /> {t('q.noendpoint')}</span>}
            <Button variant="primary" icon="play" disabled={busy || !canRun || !active} onClick={() => void exec(mode === 'guided' ? { guided: guided! } : { sparql: free }, mode === 'guided' ? state.limit : undefined)}>{t('q.run')}</Button>
          </div>
          <div ref={resRef} className="qres-anchor"><Results res={res} busy={busy} error={runErr} ranOnce={ranOnce} /></div>
          </>}
        </div>
        <aside className="qright">
          {objOpen && <ObjectPanel pid={p.id} version={p.updated_at} nav={nav} onGuided={g => { setMode('guided'); setActiveSaved(null); setState(fromGuided(g, labelOf)); setRes(null) }} />}
          <div className="qright-in" hidden={objOpen}>
          {mode === 'guided' && !(akTab && akOn) && <div className="desk"><CodePanel build={build} error={buildErr} building={building} /></div>}
          <Fold screen="requetes" id="saved" bare title={t('q.lib.saved')} desc={t('fold.requetes.saved')}>
            <Library pid={p.id} lang={lang} target={target} reloadKey={libKey} activeId={activeSaved} canSave={mode === 'guided' ? !!guided : mode === 'free' && !!free.trim()}
            onSave={save} onOpen={q => load(q, false)} onRun={q => load(q, true)} onFree={s => { setMode('free'); setFree(s) }} />
          </Fold>
          </div>
        </aside>
      </div>
      </ObjectScope>
    </div>
  )
}

/** Rend un message d'erreur d'exécution lisible (codes HTTP du garde-fou). */
function readable(m: string, t: (k: string, p?: Record<string, string | number>) => string): string {
  if (/aucun endpoint/i.test(m)) return t('q.err.noendpoint')
  if (/délai|timeout/i.test(m)) return t('q.err.timeout', { m })
  return m
}
