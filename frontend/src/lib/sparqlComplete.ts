// L67 : autocomplétion de l'éditeur « SPARQL libre » : noms préfixés des classes et propriétés du projet, déclarations PREFIX, mots-clés.
import type { VocabItem } from './vocabComplete'

export interface SparqlOption { label: string; type: 'class' | 'property' | 'keyword' | 'namespace' | 'variable'; detail?: string; info?: string }

const KEYWORDS = ['SELECT', 'DISTINCT', 'WHERE', 'OPTIONAL', 'FILTER', 'NOT EXISTS', 'MINUS', 'UNION', 'ORDER BY', 'GROUP BY', 'HAVING', 'LIMIT',
  'OFFSET', 'PREFIX', 'ASK', 'CONSTRUCT', 'DESCRIBE', 'BIND', 'VALUES', 'COUNT', 'REGEX', 'CONTAINS', 'LCASE', 'STR', 'LANG', 'LANGMATCHES', 'GRAPH', 'a']
const STD: Record<string, string> = { rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#', rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  owl: 'http://www.w3.org/2002/07/owl#', xsd: 'http://www.w3.org/2001/XMLSchema#', skos: 'http://www.w3.org/2004/02/skos/core#' }
const LOCAL = /^[A-Za-z_][\w-]*$/

/** Préfixes du projet (plus `:` pour l'espace de l'ontologie et les préfixes standard), puis un nom préfixé par entité (ou `<IRI>`). */
export function sparqlVocab(items: VocabItem[], prefixes: Record<string, string>, ontoIri?: string | null): SparqlOption[] {
  const ns: Record<string, string> = { ...STD, ...prefixes }
  if (ontoIri && !ns['']) ns[''] = ontoIri.replace(/[#/]?$/, '#')
  const pairs = Object.entries(ns).filter(([, v]) => !!v).sort((a, b) => b[1].length - a[1].length)
  const out: SparqlOption[] = pairs.map(([p, v]) => ({ label: `PREFIX ${p}: <${v}>`, type: 'namespace' as const }))
  const seen = new Set<string>()
  for (const it of items) {
    if (!it.iri || it.kind === 'value' || it.kind === 'term') continue
    const hit = pairs.find(([, v]) => it.iri!.startsWith(v) && LOCAL.test(it.iri!.slice(v.length)))
    const label = hit ? `${hit[0]}:${it.iri.slice(hit[1].length)}` : `<${it.iri}>`
    if (seen.has(label)) continue
    seen.add(label)
    out.push({ label, type: it.kind === 'class' ? 'class' : 'property', detail: it.label })
  }
  for (const k of KEYWORDS) out.push({ label: k, type: 'keyword' })
  return out
}
