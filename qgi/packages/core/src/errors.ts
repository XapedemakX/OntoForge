/** Erreurs du cœur. Les codes suivent `events.schema.json` ($defs/error) quand ils s'y rapportent. */

/** Codes stables. Ceux de l'exécution reprennent `events.schema.json` ($defs/error) : invalid-query, read-only, timeout,
 * rate-limited, unreachable, not-configured, too-large, internal. */
export type QgiErrorCode =
  | 'invalid-query' | 'read-only' | 'timeout' | 'rate-limited' | 'unreachable' | 'not-configured' | 'too-large' | 'internal'
  | 'invalid-vocabulary' | 'invalid-document' | 'unknown-class'

export class QgiError extends Error {
  readonly code: QgiErrorCode
  /** code HTTP renvoyé par l'endpoint, s'il y en a un */
  readonly status: number | null
  constructor(code: QgiErrorCode, message: string, status: number | null = null) {
    super(message)
    this.name = 'QgiError'
    this.code = code
    this.status = status
  }
  /** Forme de `events.schema.json` ($defs/error) : jamais de texte distant ni de secret. */
  toEvent(): { code: string; status: number | null; message: string } {
    return { code: this.code, status: this.status, message: this.message.slice(0, 500) }
  }
}

/** Arbre de requête structurellement invalide (référence : `guided.GuidedError`) ; messages identiques à la référence. */
export class GuidedError extends QgiError {
  constructor(message: string) {
    super('invalid-query', message)
    this.name = 'GuidedError'
  }
}

/** Erreur de chargement ou de liaison d'une requête prédéfinie, avec le chemin JSON de l'élément fautif
 * (référence : `predefined.PredefinedError`). */
export class PredefinedError extends QgiError {
  readonly path: string
  readonly detail: string
  constructor(path: string, message: string) {
    super('invalid-document', `${path} : ${message}`)
    this.name = 'PredefinedError'
    this.path = path
    this.detail = message
  }
}
