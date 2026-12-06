// L57 : logique pure de l'atelier (src/screens/workshop/logic.ts) : minuteur tenu par le serveur, flux en direct
// (repli en sondage, `bye`, regroupement des rechargements), siège du scribe, erreurs par code, propositions de Krakie,
// bandeau d'événements ; plus deux garde-fous : aucun HTML injecté dans les écrans d'atelier, clés i18n présentes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  batcher, byeAction, clockOffset, elapsedRatio, ERROR_CODES, errorKey, errorParams, fmtClock, glossaryHints, onStreamError,
  remainingNow, scribeNeedsReload, normPhase, phaseOrder, LEGACY_PHASES, groupSize, freeSpot, layoutBoard, hitRect, myDotOn, NOTE_W, NOTE_H, opArity, clauseComplete, clauseOut, splitValues, clauseText, ruleDiff, cardFileName, COND_OPS, ACTION_OPS, isKrakie, authorName, pushTicker, retryDelay, PHASES, shouldRenewSeat, streamUrl, tickerLine, wrapLabel, EVENT_TYPES,
} from '../src/screens/workshop/logic.ts'

const timer = (o = {}) => ({ phase: 'entities', index: 4, count: 8, running: true, started_at: '2026-12-03T09:00:00Z', server_time: '2026-12-03T09:10:00Z',
  phases: { entities: { planned_min: 40, elapsed_s: 600, remaining_s: 1800 }, rules: { planned_min: 25, elapsed_s: 0, remaining_s: 1500 } }, ...o })

test('minuteur : décompte depuis la vue du serveur et l\'écart d\'horloge, sans cumul', () => {
  const server = Date.parse('2026-12-03T09:10:00Z')
  const local = server - 5000                      // horloge locale en retard de 5 s
  const off = clockOffset('2026-12-03T09:10:00Z', local)
  assert.equal(off, 5000)
  assert.equal(remainingNow(timer(), 'entities', off, local), 1800)
  assert.equal(remainingNow(timer(), 'entities', off, local + 61_000), 1739)
  assert.equal(remainingNow(timer({ running: false }), 'entities', off, local + 61_000), 1800, 'en pause : figé')
  assert.equal(remainingNow(timer(), 'rules', off, local + 61_000), 1500, 'autre phase : figée')
  assert.equal(remainingNow(null, 'entities', 0, 0), null)
  assert.equal(clockOffset('pas une date', 1), 0)
})
test('minuteur : affichage, dépassement en +mm:ss, anneau', () => {
  assert.equal(fmtClock(22 * 60 + 14), '22:14')
  assert.equal(fmtClock(-75), '+01:15')
  assert.equal(fmtClock(3725), '1:02:05')
  assert.equal(fmtClock(null), '--:--')
  assert.equal(elapsedRatio(1200, 40), 0.5)
  assert.equal(elapsedRatio(-10, 40), 1)
  assert.equal(elapsedRatio(null, 40), 0)
})
test('flux : refus définitif → sondage ; coupure → reconnexion native ; bye', () => {
  assert.equal(onStreamError(2), 'poll')       // EventSource.CLOSED : 401, 404, 429…
  assert.equal(onStreamError(0), 'wait')       // CONNECTING : le navigateur réessaie seul
  assert.equal(byeAction('max_duration'), 'reconnect')
  assert.equal(byeAction('access_lost'), 'stop')
  assert.equal(streamUrl('p 1', 'e-3'), '/api/projects/p%201/workshop/events?after=e-3')
  assert.equal(streamUrl('p', null, true), '/api/projects/p/workshop/events?poll=1')
  assert.ok(EVENT_TYPES.includes('votes.changed') && EVENT_TYPES.includes('reset') && EVENT_TYPES.includes('bye'))
})
test('poste du scribe : ne recharge que ce qui vient des autres', () => {
  assert.equal(scribeNeedsReload('term.added', true), false)
  assert.equal(scribeNeedsReload('contribution.added', true), true)
  assert.equal(scribeNeedsReload('votes.changed', true), true)
  assert.equal(scribeNeedsReload('reset', true), true)
  assert.equal(scribeNeedsReload('term.added', false), true)
  assert.equal(scribeNeedsReload('tick', false), false)
})
test('rechargements regroupés : une seule exécution par fenêtre', () => {
  const q = []; let n = 0
  const timers = { set: (f, ms) => { q.push(f); return q.length }, clear: () => {} }
  const b = batcher(() => n++, 400, timers)
  b.push(); b.push(); b.push()
  assert.equal(q.length, 1)
  q.shift()(); assert.equal(n, 1)
  b.push(); assert.equal(q.length, 1)
})
test('batcher avec les minuteurs du navigateur : pas d\'« Illegal invocation »', async () => {
  let n = 0
  const b = batcher(() => n++, 5)
  b.push(); b.push()
  await new Promise(r => setTimeout(r, 30))
  assert.equal(n, 1)
})
test('siège : renouvelé seulement après 10 minutes sans écriture (bail de 15)', () => {
  assert.equal(shouldRenewSeat(0, 9 * 60_000), false)
  assert.equal(shouldRenewSeat(0, 10 * 60_000), true)
  assert.equal(shouldRenewSeat(0, 61_000, 120), true)
})
test('erreurs : clé i18n par code stable, paramètres du corps (texte et nombres seulement)', () => {
  assert.equal(errorKey('scribe_busy'), 'ws.err.scribe_busy')
  assert.equal(errorKey('inconnu'), null)
  assert.equal(errorKey(undefined), null)
  assert.deepEqual(errorParams({ detail: 'x', code: 'scribe_busy', login: 'alice', idle_min: 15, obj: {} }), { login: 'alice', idle_min: 15 })
})
test('toutes les clés d\'erreur et les messages du serveur existent en fr et en en', () => {
  const fr = JSON.parse(readFileSync(new URL('../src/i18n/fr.json', import.meta.url))), en = JSON.parse(readFileSync(new URL('../src/i18n/en.json', import.meta.url)))
  const miss = ERROR_CODES.flatMap(c => ['fr', 'en'].filter(l => !((l === 'fr' ? fr : en)['ws.err.' + c])).map(l => l + ':' + c))
  assert.deepEqual(miss, [])
  const py = readFileSync(new URL('../../backend/ontoforge/workshop/messages.py', import.meta.url), 'utf8')
  const block = py.slice(py.indexOf('MESSAGES'), py.indexOf('\nWHAT'))   // seul le dictionnaire des messages d'erreur
  const codes = [...block.matchAll(/^\s+"(\w+)": \(/gm)].map(m => m[1])
  assert.ok(codes.length > 30)
  const notMapped = codes.filter(c => !ERROR_CODES.includes(c))
  assert.deepEqual(notMapped, [], 'codes du serveur sans traduction côté écran')
})
test('Krakie : doublons (accents, pluriels, synonymes), définitions circulaires, termes sans définition', () => {
  const h = glossaryHints([
    { id: 'a', term: 'Ordre de réparation', definition: 'Document ouvert par un garage', status: 'validated', synonyms: ['bon de travaux'] },
    { id: 'b', term: 'Bons de travaux', status: 'heard' },
    { id: 'c', term: 'Dossier', definition: 'Un dossier qui regroupe', status: 'defined' },
    { id: 'd', term: 'Pièce', definition: '', status: 'defined' },
    { id: 'e', term: 'concerne', definition: '', status: 'validated', kind: 'relation' },
  ])
  assert.deepEqual(h.map(x => x.kind), ['duplicate', 'circular', 'undefined'])
  assert.equal(h[0].aId, 'a'); assert.equal(h[0].bId, 'b')
  assert.equal(h[2].id, 'd')
})
test('bandeau : vocabulaire métier, votes anonymes, libellés coupés', () => {
  assert.deepEqual(tickerLine({ type: 'term.added', data: { id: 't1', term: 'Véhicule' } }), { key: 'ws.tick.termAdded', params: { term: 'Véhicule' } })
  assert.deepEqual(tickerLine({ type: 'votes.changed', data: { target: { id: 't1' }, tally: { votes: 3 } } }), { key: 'ws.tick.vote', params: {} })
  assert.equal(tickerLine({ type: 'tick' }), null)
  assert.deepEqual(wrapLabel('Ordre de réparation du véhicule', 16), ['Ordre de', 'réparation du', 'véhicule'])
  assert.equal(wrapLabel('un deux trois quatre cinq six sept huit neuf dix onze', 8, 2).length, 2)
})
test('aucun HTML injecté dans les écrans d\'atelier (texte saisi toujours échappé par React)', () => {
  const dir = new URL('../src/screens/workshop/', import.meta.url)
  const bad = readdirSync(dir).filter(f => /\.(tsx?|ts)$/.test(f)).filter(f => /dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML|outerHTML\s*=/.test(readFileSync(new URL(f, dir), 'utf8')))
  assert.deepEqual(bad, [])
})
test('clés i18n de l\'atelier utilisées par les écrans : présentes en fr et en en', () => {
  const dir = new URL('../src/screens/workshop/', import.meta.url)
  const fr = JSON.parse(readFileSync(new URL('../src/i18n/fr.json', import.meta.url))), en = JSON.parse(readFileSync(new URL('../src/i18n/en.json', import.meta.url)))
  const keys = new Set()
  for (const f of readdirSync(dir).filter(f => /\.tsx?$/.test(f))) for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/['(]\s*'(ws\.[A-Za-z0-9_.]+[A-Za-z0-9_])'/g)) keys.add(m[1])
  const miss = [...keys].filter(k => !(k in fr) || !(k in en))
  assert.deepEqual(miss, [])
  assert.ok(keys.size > 100)
})
test('auteurs : Krakie reconnue par l\'identifiant réservé, jamais par le prénom saisi (D-L57-02)', () => {
  assert.equal(isKrakie({ agent: 'krakie' }), true)
  assert.equal(isKrakie({ author: 'krakie', name: '' }), true)
  assert.equal(isKrakie({ kind: 'krakie', first_name: 'Krakie' }), true)
  assert.equal(isKrakie({ author: 'bob', name: 'Krakie' }), false)
  assert.equal(authorName({ author: 'bob', name: 'Karim' }), 'Karim')
  assert.equal(authorName({ author: 'bob', name: '' }), 'bob')
  assert.equal(authorName({ agent: 'krakie', name: 'x' }, 'Krakie'), 'Krakie')
})

// ---- correction it1 (revues scout et devfront) ------------------------------------------------------------------------------
const I18N = l => JSON.parse(readFileSync(new URL(`../src/i18n/${l}.json`, import.meta.url)))
test('consignes par phase : objectif, question au groupe, sortie attendue et version courte projetée, en fr et en en', () => {
  for (const l of ['fr', 'en']) {
    const d = I18N(l)
    const miss = PHASES.flatMap(ph => ['goal', 'ask', 'out', 'short'].filter(k => !d[`ws.guide.${ph}.${k}`]?.trim()).map(k => `${l}:${ph}.${k}`))
    assert.deepEqual(miss, [])
    for (const ph of PHASES) assert.ok(d[`ws.guide.${ph}.short`].length <= 70, `${l}:${ph} : consigne projetée trop longue`)
  }
})
test('« Indispensable » écrit en entier, jamais « INDISP. » ni « indisp. »', () => {
  for (const l of ['fr', 'en']) {
    const d = I18N(l)
    assert.equal(d['ws.prio.must'], l === 'fr' ? 'Indispensable' : 'Must have')
    assert.deepEqual(Object.entries(d).filter(([k, v]) => k.startsWith('ws.') && /indisp\.|INDISP/.test(v)).map(([k]) => k), [])
  }
})
test('plus de « jamais projeté » : Krakie participera à la séance (D-L57-02)', () => {
  for (const l of ['fr', 'en']) assert.deepEqual(Object.entries(I18N(l)).filter(([k, v]) => k.startsWith('ws.') && /jamais projet|never projected/i.test(v)).map(([k]) => k), [])
})
test('messages d\'erreur de promotion sans vocabulaire OWL ni IRI', () => {
  for (const l of ['fr', 'en']) {
    const d = I18N(l)
    for (const k of ['ws.err.promotion_refused', 'ws.err.already_promoted']) assert.ok(!/OWL|IRI|\{iri\}|\{errors\}/.test(d[k]), `${l}:${k}`)
  }
})
test('bandeau projeté : trois lignes au plus, sans doublon, votes regroupés, promotion qui remplace l\'ajout', () => {
  let f = []
  f = pushTicker(f, { key: 'ws.tick.termAdded', params: { term: 'Véhicule' } }, 1)
  f = pushTicker(f, { key: 'ws.tick.vote', params: {} }, 2)
  f = pushTicker(f, { key: 'ws.tick.vote', params: {} }, 3)
  f = pushTicker(f, { key: 'ws.tick.vote', params: {} }, 4)
  assert.equal(f.length, 2); assert.equal(f[0].key, 'ws.tick.vote'); assert.equal(f[0].n, 3)
  f = pushTicker(f, { key: 'ws.tick.promoted', params: { term: 'Véhicule' } }, 5)
  assert.deepEqual(f.map(x => x.key), ['ws.tick.promoted', 'ws.tick.vote'])
  f = pushTicker(f, { key: 'ws.tick.promoted', params: { term: 'Véhicule' } }, 6)
  assert.equal(f.length, 2, 'ligne identique : pas de doublon')
  for (let i = 0; i < 5; i++) f = pushTicker(f, { key: 'ws.tick.questionAdded', params: { text: 'Q' + i } }, 10 + i)
  assert.equal(f.length, 3)
})
test('reprise du premier chargement : 2 s, 5 s, puis toutes les 10 s', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(retryDelay), [2000, 5000, 10000, 10000, 10000])
})
test('les écrans se réessaient seuls et signalent les données périmées (poste du BA, participant, vue projetée)', () => {
  const src = f => readFileSync(new URL('../src/screens/workshop/' + f, import.meta.url), 'utf8')
  assert.match(src('Workshop.tsx'), /useResilientLoad\(/)
  assert.match(src('Projection.tsx'), /useResilientLoad\(/)
  assert.match(src('Workshop.tsx'), /data-testid="ws-stale"/)
  assert.match(src('Projection.tsx'), /data-testid="wsp-stale"/)
  assert.match(src('live.ts'), /setMode\('connecting'\)/, 'coupure réseau : la pastille quitte « en direct »')
})

test('L58 : déroulé Data Therapy en six phases, anciennes phases rattachées comme le serveur', () => {
  assert.deepEqual(PHASES, ['framing', 'discovery', 'draft_modeling', 'source_mapping', 'rules_capture', 'wrap_up'])
  assert.equal(normPhase('glossary'), 'discovery')
  assert.equal(normPhase('entities'), 'draft_modeling')
  assert.equal(normPhase('examples'), 'rules_capture')
  assert.equal(normPhase('prioritization'), 'wrap_up')
  assert.equal(normPhase('source_mapping'), 'source_mapping')
  assert.equal(normPhase('inconnue'), 'framing')
  assert.deepEqual(phaseOrder([{ id: 'framing' }, { id: 'discovery' }, { id: 'x' }]), ['framing', 'discovery'])
  assert.deepEqual(phaseOrder(null), PHASES)
  // même rattachement que le serveur (model.py::LEGACY_PHASES)
  const py = readFileSync(new URL('../../backend/ontoforge/workshop/model.py', import.meta.url), 'utf8')
  for (const [old, now] of Object.entries(LEGACY_PHASES)) assert.match(py, new RegExp(`"${old}": "${now}"`), old)
})
test('L58 : tous les types d\'événements publiés par le serveur sont écoutés', () => {
  const py = readFileSync(new URL('../../backend/ontoforge/workshop/events.py', import.meta.url), 'utf8')
  const block = py.slice(py.indexOf('TYPES ='), py.indexOf('\n)', py.indexOf('TYPES =')))
  const types = [...block.matchAll(/"([a-z_]+\.[a-z_]+)"/g)].map(m => m[1])
  assert.ok(types.length > 30)
  assert.deepEqual(types.filter(x => !EVENT_TYPES.includes(x)), [])
  assert.equal(scribeNeedsReload('note.added', true), true)
  assert.equal(scribeNeedsReload('group.added', true), false)
})

test('L58 : géométrie du mur (cadres, places libres, coordonnées négatives, cible du dépôt)', () => {
  const g0 = groupSize(0), g4 = groupSize(4)
  assert.ok(g4.h > g0.h && g4.w === g0.w, 'une rangée de plus au-delà de trois post-it')
  const taken = [{ x: 16, y: 16, w: 300, h: 200 }]
  const p = freeSpot(taken, NOTE_W, NOTE_H, 900)
  assert.ok(p.x >= 16 + 300 + 12 || p.y >= 16 + 200 + 12, JSON.stringify(p))
  const lay = layoutBoard([{ id: 'a', x: -50, y: 10, group_id: null }, { id: 'b', x: 0, y: 0, group_id: 'g' }], [{ id: 'g', x: 200, y: -20 }])
  assert.equal(lay.ox, -50); assert.equal(lay.oy, -20)
  const a = lay.notes.find(n => n.note.id === 'a'), b = lay.notes.find(n => n.note.id === 'b')
  assert.equal(a.x, 0); assert.equal(a.inGroup, false)
  assert.equal(b.inGroup, true); assert.ok(b.x > lay.groups[0].x && b.y > lay.groups[0].y)
  assert.equal(hitRect(lay.groups, lay.groups[0].x + 5, lay.groups[0].y + 5).group.id, 'g')
  assert.equal(hitRect(lay.groups, 0, 0), null)
  assert.equal(myDotOn([{ id: 'd1', target: { id: 'a' }, phase: 'discovery' }], 'a', 'discovery').id, 'd1')
  assert.equal(myDotOn([{ id: 'd1', target: { id: 'a' }, phase: 'discovery' }], 'a', 'draft_modeling'), null)
  assert.ok(NOTE_H > 0)
})

test('L58 : fiche de règle (opérateurs du contrat, clauses, mise à jour partielle, nom de fichier)', () => {
  const contract = readFileSync(new URL('../../journal/L58/rulecard-contrat.md', import.meta.url), 'utf8')
  for (const op of [...COND_OPS, ...ACTION_OPS]) assert.ok(contract.includes('`' + op + '`'), op)
  assert.equal(opArity('in'), 'values'); assert.equal(opArity('must_be_empty'), 'none'); assert.equal(opArity('becomes'), 'value')
  const c = { entity: 'Véhicule', attribute: 'statut', operator: 'equals', value: 'immobilisé', values: ['x'], term_id: '' }
  assert.equal(clauseComplete(c), true)
  assert.deepEqual(clauseOut(c), { entity: 'Véhicule', attribute: 'statut', operator: 'equals', value: 'immobilisé', values: [], term_id: null })
  assert.equal(clauseComplete({ ...c, operator: 'in', values: [] }), false)
  assert.equal(clauseOut({ entity: ' ', attribute: '', operator: '', value: '', values: [], term_id: null }), null)
  assert.deepEqual(splitValues('a ; b, c\n d'), ['a', 'b, c', 'd'])
  assert.equal(clauseText(c, op => op === 'equals' ? '=' : op), 'Véhicule . statut = immobilisé')
  assert.deepEqual(ruleDiff({ a: 1, b: { x: 1 } }, { a: 1, b: { x: 2 } }, ['a', 'b']), { b: { x: 2 } })
  assert.equal(cardFileName('BR-001'), 'rulecard-BR-001.json')
  assert.equal(cardFileName('../é'), 'rulecard-regle.json')
})
