// Contexte partagé par les vues de <qgi-view> : configuration résolue, traduction, vocabulaire, exécution, événements.
import { createContext, useContext } from 'react'
import type { PredefinedRegistry, VocabItem, Vocabulary } from '@qgi/core'
import type { ResolvedConfig } from '../config.js'
import type { QgiEventType } from '../events.js'
import type { Translate } from '../i18n.js'
import type { IndividualLoader } from '../individuals.js'
import type { QueryStore, Translator, VocabularyProvider } from '../adapters.js'
import type { Runner } from '../run.js'

export interface Ctx {
  cfg: ResolvedConfig
  t: Translate
  uiLang: 'fr' | 'en' | string
  labelsLang: string
  vocab: Vocabulary
  items: VocabItem[]
  runner: Runner
  predefined: PredefinedRegistry | null
  provider: VocabularyProvider | null
  loader: IndividualLoader
  endpointId: string | null
  setEndpointId: (id: string) => void
  emit: (type: QgiEventType, detail: object) => void
  /** L84 : adaptateurs facultatifs (sorties de l'hôte, bibliothèque) */
  translator: Translator | null
  store: QueryStore | null
  /** L84 : dernière requête de la vue courante (détail du dernier `qgi-query-change`) */
  currentQuery: () => { mode: string; tree?: object | null; sparql?: string | null } | null
  /** L84 : ouvre une phrase, un arbre ou du SPARQL dans le mode voulu (même chemin que `element.open`) */
  openQuery: (req: { text?: string; tree?: unknown; sparql?: string }) => boolean
  /** identifiant de l'élément (préfixe des `id` du Shadow DOM) */
  uid: string
  /** L84 (revue mobile) : largeur du composant de 640 px au plus (même seuil que les requêtes de conteneur de styles.ts) */
  narrow: boolean
}

export const QgiContext = createContext<Ctx | null>(null)

export function useQgi(): Ctx {
  const c = useContext(QgiContext)
  if (!c) throw new Error('qgi: context missing')
  return c
}
