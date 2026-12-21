// L65 : client de la recherche directe (CONTRACTS §6) et cache du vocabulaire par projet.
import { useEffect, useState } from 'react'
import { request } from './http'
import { ApiError } from '../api'
import type { VocabItem } from './vocabComplete'

export interface SearchToken { start: number; end: number; /** L71 : positions UTF-16 (chaînes JavaScript) */ start_utf16?: number; end_utf16?: number; text: string; role: 'class' | 'relation' | 'attribute' | 'value' | 'number' | 'operator' | 'text' | 'stop' | 'unknown'; use: 'root' | 'step' | 'filter' | 'column' | 'unlinked' | null; iri: string | null; label: string | null }
export interface IndividualChoice { text: string; key: string; class: string; candidates: { iri: string; label: string }[] }
export interface SearchAnalysis<G = unknown, R = unknown> {
  /** L75 : classes dont des individus lèveraient un repli sur du texte ; ambiguïtés à trancher (jamais devinées) */
  individual_requests?: { class: string; terms: string[] }[]; individual_choices?: IndividualChoice[]
  notes_detail?: { code: string; params: Record<string, unknown>; text: string }[]
  tokens: SearchToken[]; guided: G | null; /** L69 : même requête en arbre ET/OU (« l'une des valeurs » -> OU), pour « Reprendre en phrase guidée » */ guided_tree?: G | null; sparql: string | null; unmatched: string[]; notes: string[]; widened?: boolean
  result?: R | null; run_error?: { status: number; message: string } | null
}
export interface SearchBody { text: string; lang?: string; endpoint_id?: string; endpoint?: unknown
  /** L75 : choix pour un mot ambigu (clé du mot -> IRI de l'individu) ; rafraîchir : jeter les individus gardés pour cette source */
  picks?: Record<string, string>; refresh_individuals?: boolean }
export interface IndividualsBody { class: string; q?: string; limit?: number; lang?: string; refresh?: boolean; endpoint_id?: string; endpoint?: unknown; config_endpoint?: string }
export interface IndividualsReply { class: string; items: { iri: string; label: string }[]; total: number; loaded: number; complete: boolean; truncated: boolean; cached: boolean; threshold: number }

const P = (id: string) => `/api/projects/${encodeURIComponent(id)}`

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const o = await request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, signal })
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
  if (!o.ok) throw new ApiError(o.status, o.message)
  return o.res.json() as Promise<T>
}

export const searchApi = {
  vocab: async (pid: string, lang: string, glossary = false): Promise<{ items: VocabItem[]; truncated: boolean }> => {
    const o = await request(`${P(pid)}/query/search/vocab?lang=${encodeURIComponent(lang)}${glossary ? '&glossary=true' : ''}`)
    if (!o.ok) throw new ApiError(o.status, o.message)
    return o.res.json()
  },
  parse: <G, R>(pid: string, b: SearchBody, signal?: AbortSignal) => post<SearchAnalysis<G, R>>(`${P(pid)}/query/search/parse`, b, signal),
  live: <G, R>(pid: string, b: SearchBody, signal?: AbortSignal) => post<SearchAnalysis<G, R>>(`${P(pid)}/query/search/live`, b, signal),
  /** L75 : individus d'une classe (même contrôles que l'exécution : le serveur ne renvoie que ce que ce compte peut lire). */
  individuals: (pid: string, b: IndividualsBody, signal?: AbortSignal) => post<IndividualsReply>(`${P(pid)}/query/individuals`, b, signal),
}

const cache = new Map<string, Promise<VocabItem[]>>()

/** Vocabulaire du projet (rechargé quand le projet change de version) ; liste vide si indisponible ou si `enabled` est faux. */
export function useVocab(pid: string | null | undefined, lang: string, version: string | undefined, glossary = false, enabled = true): VocabItem[] {
  const [items, setItems] = useState<VocabItem[]>([])
  useEffect(() => {
    if (!pid || !enabled) { setItems([]); return }
    const key = [pid, lang, version ?? '', glossary ? 'g' : ''].join('|')
    let p = cache.get(key)
    if (!p) { p = searchApi.vocab(pid, lang, glossary).then(r => r.items).catch(() => { cache.delete(key); return [] }); cache.set(key, p) }
    let live = true
    void p.then(v => { if (live) setItems(v) })
    return () => { live = false }
  }, [pid, lang, version, glossary, enabled])
  return items
}
