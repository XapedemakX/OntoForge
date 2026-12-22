/**
 * @qgi/ui (nom À CONFIRMER, D-L83-01) : composant web <qgi-view>. L'import définit l'élément `qgi-view` (s'il ne l'est pas déjà)
 * et expose le registre des adaptateurs. Tout le métier (analyse, arbre, SPARQL, requêtes prédéfinies, endpoints) vient de @qgi/core.
 */
import { defineQgiView } from './element.js'

export { QgiViewElement, defineQgiView } from './element.js'
export { mountQgi, InitError, type MountOptions, type QgiHandle, type InitErrorCode } from './mount.js'
export { createSetup, readSetup, openEndpoint, type Setup, type InitProgress, type InitReport } from '@qgi/core'
export { registerAdapters, unregisterAdapters, type AdapterBundle, type VocabularyProvider, type QueryStore, type SavedQuery, type Translator, type HostOutput, type I18nAdapter } from './adapters.js'
export { readConfig, type ResolvedConfig, type ConfigIssue, type Mode } from './config.js'
export { EVENT_TYPES, ERROR_CODES, envelope, type QgiEventType } from './events.js'
export { TOKENS, safeTokens } from './theme.js'
export { CATALOGS } from './i18n.js'
export { VERSION } from './version.js'
export type { OpenRequest } from './ui/App.js'

defineQgiView()
