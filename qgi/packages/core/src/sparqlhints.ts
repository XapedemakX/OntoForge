/**
 * L84 : propositions d'autocomplétion de l'éditeur SPARQL libre du composant (port de
 * frontend/src/lib/sparqlComplete.ts::sparqlVocab d'OntoForge, L67). Les noms préfixés suivent la même règle de compactage que
 * le SPARQL produit par le cœur (`Terms.iri` sur `defaultPrefixes`) : ce qui est proposé est ce que `toSparql` écrirait.
 * Aucune analyse du texte de l'éditeur ici : l'éditeur choisit le mot en cours et filtre.
 */
import { Terms, defaultPrefixes } from './tree.js'
import type { Vocabulary } from './vocabulary.js'

export type SparqlHintType = 'namespace' | 'class' | 'property' | 'keyword'
export interface SparqlHint { label: string; type: SparqlHintType; detail?: string }

/** Mots-clés proposés (lecture seule : aucune forme de mise à jour). */
export const SPARQL_KEYWORDS: readonly string[] = [
  'SELECT', 'DISTINCT', 'WHERE', 'OPTIONAL', 'FILTER', 'NOT EXISTS', 'EXISTS', 'MINUS', 'UNION', 'ORDER BY', 'GROUP BY', 'HAVING',
  'LIMIT', 'OFFSET', 'PREFIX', 'ASK', 'CONSTRUCT', 'DESCRIBE', 'BIND', 'VALUES', 'COUNT', 'REGEX', 'CONTAINS', 'LCASE', 'STR',
  'LANG', 'LANGMATCHES', 'GRAPH', 'a',
]

/** Déclarations PREFIX, puis classes, relations et attributs du vocabulaire (nom préfixé ou `<IRI>`, libellé en détail),
 * puis mots-clés. `lang` : langue des libellés ; `max` : nombre d'entités au plus (2000 par défaut). */
export function sparqlHints(vocab: Vocabulary, opts: { lang?: string; max?: number } = {}): SparqlHint[] {
  const sg = opts.lang ? vocab.withLang(opts.lang) : vocab
  const max = opts.max ?? 2000
  const px = defaultPrefixes(sg)
  const terms = new Terms(px)
  const out: SparqlHint[] = [...terms.prefixes].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))
    .map(([p, ns]) => ({ label: `PREFIX ${p}: <${ns}>`, type: 'namespace' as const }))
  const seen = new Set<string>()
  let n = 0
  for (const [type, coll] of [['class', sg.classes], ['property', sg.relations], ['property', sg.attributes]] as const) {
    for (const iri of coll.keys()) {
      if (n >= max) break
      let label: string
      try {
        label = terms.iri(iri)
      } catch {
        continue // IRI refusée par le cœur : jamais proposée
      }
      if (seen.has(label)) continue
      seen.add(label)
      n += 1
      out.push({ label, type, detail: sg.label(iri) })
    }
  }
  for (const k of SPARQL_KEYWORDS) out.push({ label: k, type: 'keyword' })
  return out
}
