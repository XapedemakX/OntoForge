// Entrée du composant QGI (qgi/packages/ui, élément <qgi-view>) : le corps de l'écran Requêtes, dans une page qui n'est pas OntoForge.
// L'hôte fournit la langue, les modes et la source ; les appels de `lib/http` sont servis dans la page par qgi/packages/ui/src/host.
import { useEffect, useMemo, useRef, useState } from 'react'
import { LangProvider, useT, type Lang, type Override } from '../../i18n'
import { Fold } from '../../kit'
import { KrakieUnique } from '../../krakie/Presence'
import { ToastHost, useToast } from '../../ui'
import { Library } from './Library'
import { Predefined } from './Predefined'
import { qapi, type Guided, type SavedQuery } from './qapi'
import { Studio, useStudio, type StudioMode } from './Studio'

export interface EmbedApi { openText(text: string): void; openGuided(tree: unknown): void; openSparql(sparql: string): void; setMode(mode: StudioMode): void }
export interface EmbedProps {
  /** clé de l'instance (sert de « projet » aux appels) et version du vocabulaire */
  pid: string; version: string; lang: Lang; modes: readonly StudioMode[]
  sources: { id: string; label: string }[]; defaultSource: string
  prefixes: Record<string, string>; initialFree: string
  /** l'hôte sait traduire (Cypher, Curiosity, GraphQL) */
  translates: boolean
  /** résultats pendant la frappe imposés par l'hôte ; absent : réglage de l'utilisateur, éteint au départ (comme dans OntoForge) */
  live?: { live: boolean; delay: number }
  /** traductions de l'hôte (mêmes clés que i18n/fr.json) */
  translate?: Override
  library: { editable: boolean } | null
  onApi: (api: EmbedApi | null) => void; onMode?: (from: StudioMode, to: StudioMode) => void; onSource?: (id: string) => void
}

export function EmbeddedStudio(p: EmbedProps) {
  return <LangProvider lang={p.lang} over={p.translate}><KrakieUnique><ToastHost><Inner {...p} /></ToastHost></KrakieUnique></LangProvider>
}

function Inner({ pid, version, lang, modes, sources, defaultSource, prefixes, initialFree, translates, live, library, onApi, onMode, onSource }: EmbedProps) {
  const t = useT(); const toast = useToast()
  const [sid, setSid] = useState(defaultSource)
  const source = useMemo(() => ({ endpointId: sid, inline: null, label: sources.find(s => s.id === sid)?.label ?? sid, local: false, fallback: false }), [sid, sources])
  const st = useStudio({ pid, lang, version, source, modes, target: translates ? 'curiosity' : null, prefixes, initialFree })
  const [libKey, setLibKey] = useState(0)

  const latest = useRef(st); latest.current = st
  useEffect(() => {
    onApi({
      openText: s => latest.current.openText(s, true), openSparql: s => latest.current.openSparql(s), openGuided: g => latest.current.openGuided(g as Guided),
      setMode: m => (m === 'akinator' ? (latest.current.setModeState('guided'), latest.current.setAkTab(true)) : latest.current.setMode(m)),
    })
    return () => onApi(null)
  }, [onApi])
  const shown: StudioMode = st.akTab ? 'akinator' : st.mode
  const before = useRef(shown)
  useEffect(() => { if (before.current !== shown) { onMode?.(before.current, shown); before.current = shown } }, [shown, onMode])
  useEffect(() => { onSource?.(sid) }, [sid, onSource])

  const load = (q: SavedQuery, run: boolean) => {
    st.setActiveSaved(q.id)
    if (q.guided) { st.openGuided(q.guided, true); if (run) void st.exec({ guided: q.guided }) }
    else if (q.sparql) { st.setMode('free'); st.setFree(q.sparql); if (run) void st.exec({ sparql: q.sparql }) }
  }
  const save = async (name: string) => {
    try {
      const r = await qapi.save(pid, { name, guided: st.mode === 'guided' ? st.guided : null, sparql: st.mode === 'free' ? st.free : null })
      st.setActiveSaved(r.id); setLibKey(k => k + 1); toast(t('q.saved', { n: name }))
    } catch (e) { toast((e as Error).message) }
  }
  const canSave = !!library?.editable && !st.akTab && (st.mode === 'guided' ? !!st.guided : st.mode === 'free' && !!st.free.trim())
  return (
    <div className="qpage embed">
      {sources.length > 1 && <div className="page-head"><span className="grow" /><label className="qep"><span>{t('qp.endpoint')}</span>
        <select value={sid} onChange={e => setSid(e.target.value)}>{sources.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label></div>}
      <Studio st={st} live={live} top={<Predefined nav={st.nav} pid={pid} lang={lang} version={version} admin={false} />}
        aside={library && <Fold screen="requetes" id="saved" bare title={t('q.lib.saved')} desc={t('fold.requetes.saved')}>
          <Library pid={pid} lang={lang} target={null} editable={library.editable} reloadKey={libKey} activeId={st.activeSaved} canSave={canSave}
            onSave={save} onOpen={q => load(q, false)} onRun={q => load(q, true)} onFree={st.openSparql} />
        </Fold>} />
    </div>
  )
}
