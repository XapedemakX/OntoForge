/**
 * Moteur SPARQL de la démonstration : Oxigraph en mémoire, chargé avec AutoMaint, dans un fil séparé. Le moteur est synchrone ;
 * le serveur peut ainsi abandonner une requête trop longue (le fil est arrêté puis relancé) sans se figer.
 */
import { readFileSync } from 'node:fs'
import { parentPort, workerData } from 'node:worker_threads'
import oxigraph from 'oxigraph'

const store = new oxigraph.Store()
for (const file of workerData.files) store.load(readFileSync(file, 'utf8'), { format: 'text/turtle' })
parentPort.postMessage({ ready: store.size })

parentPort.on('message', ({ id, query, format }) => {
  try {
    const text = store.query(query, { results_format: format })
    if (text.length > workerData.maxResponseChars) parentPort.postMessage({ id, error: 'response-too-large' })
    else parentPort.postMessage({ id, text })
  } catch {
    parentPort.postMessage({ id, error: 'invalid-query' })
  }
})
