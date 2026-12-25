/**
 * Résultat d'une initialisation, enregistrable en JSON : configuration conseillée, vocabulaire et rapport. Produit par
 * `createSetup` (navigateur, Node, commande `qgi init`), relu par `readSetup`. Il ne contient ni adresse ni secret.
 */
import type { Executor } from './executor.js'
import { QgiError } from './errors.js'
import { introspect, type InitReport, type IntrospectOptions } from './introspect.js'
import { CONTRACT_VERSION } from './parse.js'
import type { VocabularyDocument } from './vocabulary.js'

export const SETUP_VERSION = 1
/** Au-delà de ce temps de réponse, les résultats en direct (à chaque pause de frappe) sont coupés par défaut. */
export const LIVE_MAX_LATENCY_MS = 600

export interface Setup {
  qgi_setup: typeof SETUP_VERSION
  created_at: string
  config: { contract_version: string; live: { enabled: boolean }; languages?: { ui: string; labels: string } }
  vocabulary: VocabularyDocument
  report: InitReport
}

export async function createSetup(ex: Executor, o: IntrospectOptions & { lang?: string; date?: string } = {}): Promise<Setup> {
  const { vocabulary, report } = await introspect(ex, o)
  return {
    qgi_setup: SETUP_VERSION, created_at: o.date ?? new Date().toISOString(),
    config: {
      contract_version: CONTRACT_VERSION, live: { enabled: report.latency_ms <= LIVE_MAX_LATENCY_MS },
      ...(o.lang ? { languages: { ui: o.lang === 'fr' ? 'fr' : 'en', labels: o.lang } } : {}),
    },
    vocabulary, report,
  }
}

/** Relit une initialisation enregistrée (forme générale seulement : le vocabulaire est validé par le composant). */
export function readSetup(x: unknown): Setup {
  const s = x as Setup
  if (!s || typeof s !== 'object' || s.qgi_setup !== SETUP_VERSION || !s.vocabulary || typeof s.vocabulary !== 'object' || !s.config || typeof s.config !== 'object') {
    throw new QgiError('invalid-document', 'Initialisation illisible ou d’une autre version : relancer « qgi init ».')
  }
  return s
}
