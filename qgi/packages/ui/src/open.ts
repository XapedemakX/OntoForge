// Demande d'ouverture (`element.open`) : types publics, sans dépendance à React (ils partent dans les déclarations du paquet).
import type { Mode } from './config.js'

export interface OpenRequest { text?: string; tree?: unknown; sparql?: string; mode?: Mode }
export interface AppApi { open(req: OpenRequest): boolean }
