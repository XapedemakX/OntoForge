// Aides communes des tests du cœur : chemins, fixtures, comparaison canonique, référence Python facultative.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Vocabulary } from '../dist/index.js'

/** qgi/ (le dossier compilé build-test/ est au même niveau que test/). */
export const QGI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const CORE = join(QGI, 'packages', 'core')

export function readJson<T = any>(rel: string): T {
  // chemins relatifs à qgi/ ; ceux des fixtures sont relatifs à la racine du dépôt (« qgi/… »)
  return JSON.parse(readFileSync(join(QGI, rel.replace(/^qgi\//, '')), 'utf8')) as T
}

export const VOCAB_DOC = readJson('fixtures/vocabulary.automaint.json')
export const vocab = new Vocabulary(VOCAB_DOC)

/** JSON canonique (clés triées) : égalité au caractère près indépendante de l'ordre des clés. */
export function canon(x: unknown): string {
  return JSON.stringify(x, (_k, v) => (typeof v === 'bigint' ? Number(v)
    : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v))
}

export interface Py { call(req: unknown): Promise<any>; stop(): void }
let pyPromise: Promise<Py | null> | null = null

/** Référence Python (qgi/tools/py_ref.py) ; null si Python ou le backend d'OntoForge ne sont pas installés (test sauté). */
export function python(): Promise<Py | null> {
  if (pyPromise === null) {
    pyPromise = (async () => {
      if (process.env.QGI_SKIP_PYTHON) return null
      const tool = await import(pathToFileURL(join(QGI, 'tools', 'compare_ts_py.mjs')).href)
      return (await tool.startPython()) as Py | null
    })()
  }
  return pyPromise
}

export async function compareTool(): Promise<any> {
  return import(pathToFileURL(join(QGI, 'tools', 'compare_ts_py.mjs')).href)
}

/** Arrête la référence Python (à appeler dans `after` : sinon le processus de test reste ouvert). */
export async function stopPython(): Promise<void> {
  if (pyPromise === null) return
  const py = await pyPromise
  if (py) py.stop()
}
