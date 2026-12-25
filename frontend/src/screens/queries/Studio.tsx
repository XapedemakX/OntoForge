// Corps de l'écran Requêtes : recherche libre, phrase guidée, SPARQL libre, Devinette, résultats. UNE SEULE SOURCE, deux clients :
// l'écran Requêtes d'OntoForge (index.tsx) et le composant QGI déployable ailleurs (qgi/packages/ui, élément <qgi-view>), qui sert les
// mêmes appels depuis une adresse SPARQL. Rien ici ne doit dépendre d'un projet, d'un compte ou de la coque d'OntoForge.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon, Button, Segmented } from '../../kit'
import { useT } from '../../i18n'
import { Builder, useSuggestions, type Ctx } from './Builder'
import { CodePanel } from './CodePanel'
import { Results } from './Results'
import { ObjectPanel, ObjectScope, useObjectTrail } from './ObjectPanel'
import { FreeSparql } from './FreeSparql'
import { SearchBar } from './SearchBar'
import { useVocab } from '../../lib/vocabApi'
import { sparqlVocab } from '../../lib/sparqlComplete'
import { Akinator } from './akinator/Akinator'   // L77 : drapeau serveur ONTOFORGE_AKINATOR, actif par défaut depuis L85
import { qapi, type BuildResult, type Guided, type InlineOrLocal, type RootClass, type RunResult } from './qapi'
import { EMPTY, allNodes, fromGuided, localName, toGuided, type QState } from './model'
import { logicClasses } from './logic'
import { useMobile } from '../../shell/sidePref'
import type { Target } from '../../api'
import './queries.css'

export type StudioMode = 'search' | 'guided' | 'free' | 'akinator'
/** Où exécuter : un endpoint enregistré (`endpointId`) ou donné en ligne (`inline`) ; ni l'un ni l'autre : exécution impossible. */
export interface StudioSource { endpointId?: string; inline: InlineOrLocal | null; label: string; local: boolean; fallback: boolean }
export interface StudioProps {
  pid: string; lang: string; version?: string; source: StudioSource; modes: readonly StudioMode[]
  /** cible des traductions (Cypher, Curiosity, GraphQL) ; null : SPARQL seul */
  target: Target | null
  prefixes?: Record<string, string>; baseIri?: string | null; initialFree: string
}

export function useStudio({ pid, lang, version, source, modes, target, prefixes, baseIri, initialFree }: StudioProps) {
  const t = useT()
  const { inline } = source
  const active = !!inline || !!source.endpointId
  // L67 : un seul point d'entrée évident, la recherche libre ; phrase guidée et SPARQL libre restent des modes à part
  const [mode, setModeState] = useState<'search' | 'guided' | 'free'>(() => (modes[0] === 'guided' || modes[0] === 'free' ? modes[0] : 'search'))
  const akOn = modes.includes('akinator')
  const [akTab, setAkTab] = useState(modes[0] === 'akinator')   // L77 : onglet prototype, à part des trois modes (toute bascule de mode le quitte)
  const setMode = useCallback((m: 'search' | 'guided' | 'free') => { setAkTab(false); setModeState(m) }, [])
  const [qtext, setQtext] = useState('')
  const [runNow, setRunNow] = useState(false)   // phrase ouverte par l'hôte : exécutée tout de suite
  const [state, setState] = useState<QState>(EMPTY)
  const [free, setFree] = useState(initialFree)
  const [roots, setRoots] = useState<RootClass[]>([])
  const [openAdd, setOpenAdd] = useState<string | null>(null); const [seed, setSeed] = useState('')
  const [build, setBuild] = useState<BuildResult | null>(null); const [buildErr, setBuildErr] = useState<string | null>(null); const [building, setBuilding] = useState(false)
  const [res, setRes] = useState<RunResult | null>(null); const [runErr, setRunErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [ranOnce, setRanOnce] = useState(false)
  const [activeSaved, setActiveSaved] = useState<string | null>(null)
  const resRef = useRef<HTMLDivElement>(null)

  useEffect(() => { qapi.roots(pid, lang).then(r => setRoots(r.classes)).catch(() => setRoots([])) }, [pid, lang, version])
  useEffect(() => { setState(EMPTY); setBuild(null); setRes(null); setActiveSaved(null) }, [pid])

  const classes = useMemo(() => [...new Set([...allNodes(state.root).map(n => n.classIri), ...logicClasses(state)])], [state])   // L69 : classes des conditions liées aussi
  const sug = useSuggestions(pid, lang, classes)
  const guided = useMemo(() => toGuided(state), [state])
  const guidedKey = JSON.stringify(guided)

  // traduction en continu (SPARQL / Cypher / Curiosity / GraphQL) avec petite attente
  useEffect(() => {
    if (!guided) { setBuild(null); setBuildErr(null); return }
    setBuilding(true)
    const h = window.setTimeout(() => {
      qapi.build(pid, guided, target ?? undefined).then(b => { setBuild(b); setBuildErr(null) }).catch(e => setBuildErr((e as Error).message)).finally(() => setBuilding(false))
    }, 300)
    return () => window.clearTimeout(h)
  }, [guidedKey, target, pid, version]) // eslint-disable-line react-hooks/exhaustive-deps

  const exec = useCallback(async (body: { guided?: Guided; sparql?: string }, limit?: number) => {
    setBusy(true); setRunErr(null); setRanOnce(true)
    try {
      setRes(await qapi.run(pid, { ...body, ...(inline ? { endpoint: inline } : { endpoint_id: source.endpointId }), limit }))
      requestAnimationFrame(() => resRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
    } catch (e) { setRes(null); setRunErr(readable((e as Error).message, t)) } finally { setBusy(false) }
  }, [pid, source.endpointId, inline, t])
  const labelOf = useCallback((iri: string) => {
    const r = roots.find(c => c.iri === iri); if (r) return r.label
    for (const s of Object.values(sug)) if (s && typeof s === 'object') { const o = [...s.outgoing, ...s.incoming].find(x => x.iri === iri); if (o) return o.label; const d = s.data_properties.find(x => x.iri === iri); if (d) return d.label }
    return localName(iri)
  }, [roots, sug])
  const vocab = useVocab(pid, lang, version)
  const sparqlCompletions = useMemo(() => sparqlVocab(vocab, prefixes ?? {}, baseIri ?? null), [vocab, prefixes, baseIri])

  /** Ouvre une requête dans l'onglet qui convient ; vide les résultats affichés sauf `keepResults`. */
  const openGuided = (g: Guided, keepResults = false) => { setMode('guided'); setState(fromGuided(g, labelOf)); if (!keepResults) { setActiveSaved(null); setRes(null) } }
  const openSparql = (s: string) => { setMode('free'); setActiveSaved(null); setFree(s) }
  const openText = (s: string, run = false) => { setQtext(s); setMode('search'); setRunNow(run) }
  const reset = () => { setState(EMPTY); setRes(null); setActiveSaved(null) }
  const ctx: Ctx = { toSearch: modes.includes('search') ? q => openText(q) : undefined, pid, lang, endpointId: inline ? null : source.endpointId ?? null, inline, sug, roots, state, set: f => setState(f), openAdd, setOpenAdd, seed, setSeed }
  // L100 : fiche de l'objet choisi, dans la colonne de droite
  const objSource = useMemo(() => (inline ? { endpoint: inline } : { endpoint_id: source.endpointId }), [inline, source.endpointId])
  const nav = useObjectTrail(pid, objSource)
  return { nav, objSource, pid, lang, version, source, modes, target, active, mode, setMode, setModeState, akTab: akTab && akOn, setAkTab, qtext, setQtext, runNow, setRunNow, state, setState, free, setFree, roots, build, buildErr, building,
    res, setRes, runErr, busy, ranOnce, activeSaved, setActiveSaved, resRef, guided, guidedKey, exec, labelOf, sparqlCompletions, openGuided, openSparql, openText, reset, ctx }
}
export type StudioState = ReturnType<typeof useStudio>

/** Onglets, puis colonne de travail (`top` au-dessus) et colonne de droite (code de la requête, puis `aside`). */
export function Studio({ st, top, aside, onStore, live }: { st: StudioState; live?: { live: boolean; delay: number }; top?: ReactNode; aside?: ReactNode; onStore?: () => void }) {
  const t = useT()
  const mob = useMobile()   // L44 : question en langage naturel, phrase guidée, résultats en cartes ; l'éditeur SPARQL libre reste sur ordinateur
  const { mode, akTab, source, guided, state, free } = st
  const src = { ...(source.inline ? { endpoint: source.inline } : { endpoint_id: source.endpointId }), label: source.label }
  const canRun = mode === 'guided' ? !!guided : mode === 'free' && !!free.trim()
  const shown = st.modes.filter(m => m !== 'free' || !mob)
  const code = mode === 'guided' && !akTab
  const objOpen = st.nav.trail.length > 0
  const left = useRef<HTMLDivElement>(null)
  useEffect(() => { left.current?.toggleAttribute('inert', objOpen && mob) }, [objOpen, mob])   // téléphone : la fiche couvre l'écran
  return (
    <>
      {shown.length > 1 && <div className="qmode"><Segmented label={t('q.mode')} value={akTab ? 'akinator' : mode} onChange={(v: StudioMode) => (v === 'akinator' ? (st.setModeState('guided'), st.setAkTab(true)) : st.setMode(v))}
        items={shown.map(m => [m, t('q.mode.' + m)] as [StudioMode, string])} /></div>}
      <ObjectScope nav={st.nav} source={st.objSource}>
      <div className={'qmain' + (objOpen ? ' with-obj' : aside || code ? '' : ' solo')}>
        <div className="qleft" ref={left}>
          {top}
          {mode === 'search' && <SearchBar pid={st.pid} lang={st.lang} version={st.version} text={st.qtext} setText={st.setQtext} runNow={st.runNow} onRan={() => st.setRunNow(false)} live={live} onStore={onStore}
            source={{ ...src, local: source.local, fallback: source.fallback }}
            onGuided={st.modes.includes('guided') ? g => st.openGuided(g) : undefined}
            onSparql={st.modes.includes('free') ? st.openSparql : undefined} />}
          {akTab && <Akinator pid={st.pid} lang={st.lang} version={st.version} roots={st.roots} source={src}
            onGuided={st.modes.includes('guided') ? g => st.openGuided(g) : undefined} />}
          {mode !== 'search' && !akTab && <>
          {mob && mode === 'free' && <pre className="q-ro mono" aria-label={t('q.mode.free')}>{free}</pre>}
          <div className={'qbuilder' + (mob ? (mode === 'free' ? ' mob-off' : '') : '')} data-tour="q-builder">
            {mode === 'guided' ? <Builder ctx={st.ctx} /> : <FreeSparql pid={st.pid} target={st.target} sparql={free} setSparql={st.setFree} onRun={() => void st.exec({ sparql: free })} busy={st.busy} completions={st.sparqlCompletions} />}
          </div>
          <div className={'qrun' + (mob ? ' mob' : '')} data-ag-lift={mob ? '' : undefined}>
            {mode === 'guided' && state.root && <Button size="sm" variant="ghost" icon="rotate-left" onClick={st.reset}>{t('q.reset')}</Button>}
            <span className="grow" />
            {!st.active && <span className="muted"><Icon name="plug-circle-xmark" /> {t('q.noendpoint')}</span>}
            <Button variant="primary" icon="play" disabled={st.busy || !canRun || !st.active} onClick={() => void st.exec(mode === 'guided' ? { guided: guided! } : { sparql: free }, mode === 'guided' ? state.limit : undefined)}>{t('q.run')}</Button>
          </div>
          <div ref={st.resRef} className="qres-anchor"><Results res={st.res} busy={st.busy} error={st.runErr} ranOnce={st.ranOnce} /></div>
          </>}
        </div>
        {(aside || code || objOpen) && <aside className="qright">
          {objOpen && <ObjectPanel pid={st.pid} version={st.version} nav={st.nav} onGuided={st.modes.includes('guided') ? g => st.openGuided(g) : undefined} />}
          <div className="qright-in" hidden={objOpen}>
            {code && !mob && <CodePanel build={st.build} error={st.buildErr} building={st.building} sparqlOnly={st.target === null} />}
            {aside}
          </div>
        </aside>}
      </div>
      </ObjectScope>
    </>
  )
}

/** Rend un message d'erreur d'exécution lisible (codes HTTP du garde-fou). */
function readable(m: string, t: (k: string, p?: Record<string, string | number>) => string): string {
  if (/aucun endpoint/i.test(m)) return t('q.err.noendpoint')
  if (/délai|timeout/i.test(m)) return t('q.err.timeout', { m })
  return m
}
