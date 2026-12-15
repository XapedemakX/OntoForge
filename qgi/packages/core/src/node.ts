/**
 * Point d'entrée `@qgi/core/node` (Node et processus principal d'Electron seulement) : lecture bornée d'un fichier de
 * configuration ou de requêtes prédéfinies, JSON ou YAML. Aucune dépendance : pour le YAML, l'hôte passe sa fonction d'analyse
 * (par exemple `parse` du paquet `yaml`, À VÉRIFIER au moment du choix) ; le cœur ne l'embarque pas. Le document obtenu passe
 * ensuite par la validation habituelle (`PredefinedRegistry.from`, `loadPredefinedRegistry`, `EndpointRegistry.from`).
 */
import { readFile, stat } from 'node:fs/promises'
import { QgiError } from './errors.js'
import { MAX_FILE_BYTES } from './predefined.js'

export interface ReadOptions { maxBytes?: number; parseYaml?: (text: string) => unknown }

/** Lit `path` (256 Kio au plus par défaut) ; `.yaml` / `.yml` exige `parseYaml`. Les erreurs ne citent pas le contenu. */
export async function readDocumentFile(path: string, opts: ReadOptions = {}): Promise<unknown> {
  const max = opts.maxBytes ?? MAX_FILE_BYTES
  const st = await stat(path)
  if (!st.isFile()) throw new QgiError('invalid-document', 'fichier attendu')
  if (st.size > max) throw new QgiError('too-large', `fichier de plus de ${max} octets`)
  const text = await readFile(path, 'utf8')
  if (/\.ya?ml$/i.test(path)) {
    if (!opts.parseYaml) throw new QgiError('not-configured', 'YAML : fournir parseYaml (aucun analyseur YAML embarqué)')
    try {
      return opts.parseYaml(text)
    } catch {
      throw new QgiError('invalid-document', 'YAML illisible')
    }
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new QgiError('invalid-document', 'JSON illisible')
  }
}
