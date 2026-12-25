import { useEffect, useMemo, useState } from 'react'
import type { ScreenProps } from '../../shell/types'
import { Icon, Fold } from '../../kit'
import { useT, useI18n } from '../../i18n'
import { useToast } from '../../ui'
import { announceActiveEndpoint, useActiveEndpoint } from '../settings/activeEndpoint'
import { Studio, useStudio, type StudioMode, type StudioSource } from './Studio'
import { Library } from './Library'
import { TempEndpointForm } from './TempEndpoint'
import { LocalStorePanel } from './LocalStorePanel'
import { Predefined } from './Predefined'
import { useAkinatorEnabled } from './akinator/api'
import { useAuth } from '../../auth/AuthGate'
import { LOCAL, localMode, useLocalMode } from './localStore'
import { tempStore, useTempEndpoint } from './tempEndpoint'
import { qapi, type Endpoint, type Guided, type SavedQuery } from './qapi'
import { useAssistantContext } from '../../lib/assistantContext'

/** Écran Requêtes d'OntoForge : le corps commun (Studio.tsx) avec ce qui est propre au projet (sources, triplestore local, bibliothèque, Krakie). */
export function Queries({ p, target }: ScreenProps) {
  const t = useT(); const { lang } = useI18n(); const toast = useToast()
  const savedActive = useActiveEndpoint()
  const auth = useAuth()
  const { temp, using } = useTempEndpoint()
  const { local } = useLocalMode()
  // L67 : sans endpoint choisi, le triplestore local du projet sert de source par défaut (jamais de silence)
  const fallbackLocal = !local && !using && !savedActive
  const useLocal = local || fallbackLocal
  const inline = useLocal ? LOCAL : using ? temp : null
  const active = useLocal ? { id: 'local', name: t('q.local.opt'), url: '' } : inline && 'url' in inline ? { id: 'temporaire', name: t('q.tmp.name.short'), url: inline.url } : savedActive

  const [tmpOpen, setTmpOpen] = useState(false)
  useEffect(() => { if (using) localMode.set(false) }, [using])  // un endpoint temporaire choisi remplace le triplestore local
  const akOn = useAkinatorEnabled()
  const modes = useMemo<StudioMode[]>(() => ['search', 'guided', 'free', ...(akOn ? ['akinator' as const] : [])], [akOn])
  const source: StudioSource = { endpointId: inline ? undefined : active?.id, inline, label: active?.name ?? '', local: useLocal, fallback: fallbackLocal }
  const st = useStudio({ pid: p.id, lang, version: p.updated_at, source, modes, target, prefixes: p.onto.meta.prefixes, baseIri: p.onto.meta.iri,
    initialFree: `PREFIX : <${(p.onto.meta.iri ?? 'https://example.org/onto').replace(/[#/]?$/, '#')}>\nSELECT ?s ?o WHERE {\n  ?s a :Vehicle .\n  ?s ?p ?o .\n} LIMIT 10` })
  const { mode, setMode, setFree, free, guided, guidedKey, roots, exec, openGuided } = st
  const [storeKey, setStoreKey] = useState(0)   // le panneau du triplestore se relit après un chargement depuis la barre
  const [endpoints, setEndpoints] = useState<Endpoint[]>([])
  const [libKey, setLibKey] = useState(0)
  useEffect(() => { qapi.endpoints().then(r => setEndpoints(r.endpoints)).catch(() => setEndpoints([])) }, [savedActive?.id, tmpOpen])
  const load = (q: SavedQuery, run: boolean) => {
    st.setActiveSaved(q.id)
    if (q.guided) { openGuided(q.guided, true); if (run) void exec({ guided: q.guided }) }
    else if (q.sparql) { setMode('free'); setFree(q.sparql); if (run) void exec({ sparql: q.sparql }) }
  }
  // Requête guidée envoyée par l'assistant global (Krakie) : clé localStorage + évènement window.
  useEffect(() => {
    const take = (payload: { guided?: Guided; sparql?: string } | null) => {
      if (!payload) return
      if (payload.guided) { openGuided(payload.guided, true) }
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
      st.setActiveSaved(s.id); setLibKey(k => k + 1); toast(t('q.saved', { n: name }))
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
      <Studio st={st} onStore={() => setStoreKey(k => k + 1)}
        top={<Predefined nav={st.nav} pid={p.id} lang={lang} version={p.updated_at} admin={!auth.enabled || !!auth.admin} />}
        aside={<Fold screen="requetes" id="saved" bare title={t('q.lib.saved')} desc={t('fold.requetes.saved')}>
          <Library pid={p.id} lang={lang} target={target} reloadKey={libKey} activeId={st.activeSaved} canSave={mode === 'guided' ? !!guided : mode === 'free' && !!free.trim()}
            onSave={save} onOpen={q => load(q, false)} onRun={q => load(q, true)} onFree={s => { setMode('free'); setFree(s) }} />
        </Fold>} />
    </div>
  )
}
