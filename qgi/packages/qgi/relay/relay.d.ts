import type { IncomingMessage, ServerResponse } from 'node:http'

export interface RelayOptions {
  /** URL http(s) fixe de la base, sans identifiant. Rien dans la requête du navigateur ne peut la changer. */
  endpoint: string
  /** En-têtes ajoutés à l'appel amont (mot de passe, jeton). Jamais renvoyés au navigateur ni journalisés. */
  headers?: Record<string, string> | ((req: IncomingMessage) => Record<string, string> | Promise<Record<string, string>>)
  /** Taille maximale du corps (ou de la chaîne de requête en GET). Défaut : 256 Kio. */
  maxBodyBytes?: number
  /** Délai de l'appel amont, réponse comprise. Défaut : 30 000 ms. */
  timeoutMs?: number
  /** Taille maximale de la réponse amont. Défaut : 10 Mio. */
  maxResponseBytes?: number
  /** Contrôle de l'utilisateur de l'hôte ; faux ou exception = 403. Sans lui, le relais est ouvert à qui le joint. */
  authorize?: (req: IncomingMessage) => boolean | Promise<boolean>
  /** Origines acceptées en plus de celle du relais (par ex. derrière un mandataire qui réécrit Host). Aucun en-tête CORS n'est émis. */
  allowedOrigins?: string[]
}

/** Gestionnaire Node http, utilisable tel quel avec Express (`app.use('/sparql', relay)`). */
export type RelayHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

export type RelayErrorCode =
  | 'bad-request' | 'invalid-query' | 'dataset-forbidden' | 'read-only' | 'forbidden-origin' | 'forbidden' | 'method-not-allowed'
  | 'too-large' | 'unsupported-media-type' | 'query-rejected' | 'rate-limited' | 'upstream-auth' | 'upstream-redirect' | 'upstream-error'
  | 'upstream-unreachable' | 'upstream-invalid' | 'response-too-large' | 'upstream-timeout' | 'request-timeout' | 'internal'

export declare function createRelay(options: RelayOptions): RelayHandler
