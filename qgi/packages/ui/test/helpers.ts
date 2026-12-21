// Aides des tests de @qgi/ui : chemins, fixtures et vocabulaire automaint (build-test/test/ est deux niveaux sous packages/ui).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Vocabulary } from '@qgi/core'

export const UI = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const QGI = join(UI, '..', '..')
export const readJson = <T = any>(rel: string): T => JSON.parse(readFileSync(join(QGI, rel), 'utf8')) as T
export const VOCAB_DOC = readJson('fixtures/vocabulary.automaint.json')
export const vocab = (lang = 'en'): Vocabulary => new Vocabulary(VOCAB_DOC, lang)
export const AM = 'https://w3id.org/ontoforge/automaint#'
