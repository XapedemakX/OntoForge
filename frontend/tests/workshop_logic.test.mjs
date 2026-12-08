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
  for (const e of ['link.added', 'link.updated', 'link.deleted']) assert.equal(scribeNeedsReload(e, true), true, e + ' : lien tracé par un participant')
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
  assert.equal(normPhase('prioritization'), 'discovery', 'décision du 06/12 : la priorisation va à la phase 1')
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

// ---- L58 : désaccords ---------------------------------------------------------------------------------------------------------
import { disagreements, disagreementBody } from '../src/screens/workshop/logic.ts'
test('désaccords : synonyme qui est un autre terme, doublon de nom, signalement, paire tranchée, point ouvert', () => {
  const T = [
    { id: 't1', term: 'Ordre de réparation', synonyms: ['bon de travaux'] },
    { id: 't2', term: 'Bon de travaux', synonyms: [] },
    { id: 't3', term: 'Véhicule', synonyms: [] },
    { id: 't4', term: 'Véhicules', synonyms: [] },
    { id: 't5', term: 'Clôture', synonyms: [] },
  ]
  let d = disagreements(T, [])
  assert.deepEqual(d.map(x => [x.kind, x.why, x.aId, x.bId]), [['two_words', 'same_name', 't3', 't4'], ['two_words', 'synonym', 't1', 't2']])
  // une seule entrée par paire, même repérée deux fois
  d = disagreements([...T.slice(0, 2), { id: 't2b', term: 'X', synonyms: ['Ordre de réparation'] }], [])
  assert.equal(d.filter(x => [x.aId, x.bId].includes('t1') && [x.aId, x.bId].includes('t2')).length, 1)
  // « deux choses » déjà tranché : chacun « à ne pas confondre avec » l'autre
  const settled = [{ ...T[0], not_confused_with: 'Bon de travaux' }, { ...T[1], not_confused_with: 'Pièce ; Ordre de réparation' }]
  assert.equal(disagreements(settled, []).length, 0)
  // point ouvert encore ouvert sur les deux termes
  d = disagreements(T.slice(0, 2), [{ id: 'o1', status: 'open', related_terms: ['t2', 't1'], owner: 'Karim' }, { id: 'o0', status: 'resolved', related_terms: ['t1', 't2'] }])
  assert.equal(d[0].point?.id, 'o1')
  // signalement à la main : même mot, autre définition (ignoré sans définition ou terme inconnu)
  d = disagreements(T, [], [{ key: 'm1', kind: 'same_word', aId: 't5', definition: 'Facture réglée', author: 'Léa' }, { key: 'm2', kind: 'same_word', aId: 't5', definition: ' ' }, { key: 'm3', kind: 'same_word', aId: 'zz', definition: 'x' }])
  assert.deepEqual(d.filter(x => x.kind === 'same_word').map(x => [x.key, x.aId, x.bId, x.definition]), [['m1', 't5', null, 'Facture réglée']])
})
test('désaccords : corps de la requête selon l\'issue', () => {
  const tw = { kind: 'two_words', aId: 't1', bId: 't2' }
  assert.deepEqual(disagreementBody(tw, 'keep_both', { session_id: 's1' }), { termId: 't1', body: { kind: 'two_words', outcome: 'keep_both', session_id: 's1', other_term_id: 't2' } })
  assert.deepEqual(disagreementBody(tw, 'merge', { keep: 'b' }), { termId: 't2', body: { kind: 'two_words', outcome: 'merge', other_term_id: 't1' } })
  assert.deepEqual(disagreementBody(tw, 'open_point', { owner: ' Karim ', due: '2026-12-20', definition: 'ignorée' }).body, { kind: 'two_words', outcome: 'open_point', other_term_id: 't2', owner: 'Karim', due: '2026-12-20' })
  const sw = { kind: 'same_word', aId: 't5', bId: null }
  assert.deepEqual(disagreementBody(sw, 'keep_both', { term: ' Clôture comptable ', definition: 'Facture réglée' }).body, { kind: 'same_word', outcome: 'keep_both', term: 'Clôture comptable', definition: 'Facture réglée' })
  assert.deepEqual(disagreementBody(sw, 'merge', { definition: 'Fin des travaux' }).body, { kind: 'same_word', outcome: 'merge', definition: 'Fin des travaux' })
  assert.deepEqual(disagreementBody(sw, 'open_point', { definition: 'Facture réglée' }).body, { kind: 'same_word', outcome: 'open_point', definition: 'Facture réglée' })
})

// ---- L58 : liens nommés entre cartes, géométrie ---------------------------------------------------------------------------------
import { linkEnds, rectEdge, linkGeom, hitCard, cardRect, sameEnd } from '../src/screens/workshop/logic.ts'
test('liens : extrémités (ancien lien = groupe), bord du cadre, trait et milieu, carte touchée, glisser suivi', () => {
  assert.deepEqual(linkEnds({ source: 'g1', target: 'g2' }), { s: { kind: 'group', id: 'g1' }, t: { kind: 'group', id: 'g2' } })
  assert.deepEqual(linkEnds({ source: 'n1', source_kind: 'note', target: 'g2', target_kind: 'group' }).s, { kind: 'note', id: 'n1' })
  assert.ok(sameEnd({ kind: 'note', id: 'a' }, { kind: 'note', id: 'a' }) && !sameEnd({ kind: 'note', id: 'a' }, { kind: 'group', id: 'a' }))
  const r = { x: 0, y: 0, w: 100, h: 50 }
  assert.deepEqual(rectEdge(r, { x: 500, y: 25 }), { x: 100, y: 25 }, 'vers la droite : bord droit')
  assert.deepEqual(rectEdge(r, { x: 50, y: -300 }), { x: 50, y: 0 }, 'vers le haut : bord haut')
  assert.deepEqual(rectEdge(r, { x: 50, y: 25 }), { x: 50, y: 25 }, 'centre : centre')
  const g = linkGeom(r, { x: 300, y: 0, w: 100, h: 50 })
  assert.deepEqual([g.x1, g.y1, g.x2, g.y2, g.mx, g.my, g.angle], [100, 25, 300, 25, 200, 25, 0])
  assert.equal(Math.round(linkGeom({ x: 0, y: 300, w: 100, h: 50 }, r).angle), -90, 'flèche vers le haut')
  const inner = linkGeom({ x: 20, y: 60, w: 40, h: 30 }, { x: 0, y: 20, w: 200, h: 100 })
  assert.deepEqual([inner.x1, inner.y1, inner.x2, inner.y2], [40, 60, 40, 20], 'post-it relié à son groupe : vers le haut du cadre')
  const lay = { notes: [{ note: { id: 'n1', group_id: 'g1' }, x: 20, y: 60, w: 40, h: 30 }, { note: { id: 'n2', group_id: null }, x: 400, y: 0, w: 40, h: 30 }], groups: [{ group: { id: 'g1' }, x: 0, y: 20, w: 200, h: 100 }] }
  assert.deepEqual(hitCard(lay.notes, lay.groups, 30, 70), { kind: 'note', id: 'n1' }, 'post-it au-dessus du cadre')
  assert.deepEqual(hitCard(lay.notes, lay.groups, 150, 110), { kind: 'group', id: 'g1' })
  assert.equal(hitCard(lay.notes, lay.groups, 900, 900), null)
  assert.deepEqual(cardRect({ kind: 'note', id: 'n1' }, lay, { kind: 'group', id: 'g1', x: 100, y: 120 }), { note: { id: 'n1', group_id: 'g1' }, x: 120, y: 160, w: 40, h: 30 }, 'le post-it suit son groupe glissé')
  assert.equal(cardRect({ kind: 'note', id: 'n2' }, lay, { kind: 'note', id: 'n2', x: 5, y: 6 }).x, 5)
  assert.equal(cardRect({ kind: 'group', id: 'zz' }, lay), null)
})

// ---- L58 : méta de la fiche de règle lue du serveur (revue devfront C6) ---------------------------------------------------------
import { sheetMeta } from '../src/screens/workshop/logic.ts'
test('fiche de règle : listes et longueurs du serveur, constantes en repli', () => {
  const d = sheetMeta(null)
  assert.deepEqual(d.cond, [...COND_OPS]); assert.deepEqual(d.action, [...ACTION_OPS]); assert.equal(d.maxAnd, 5); assert.equal(d.len.code, 40)
  assert.equal(d.arity('in'), 'values'); assert.equal(d.arity('is_empty'), 'none'); assert.equal(d.arity('equals'), 'value')
  const m = sheetMeta({ operators: { condition: ['equals', 'between'], action: ['becomes'] }, no_value_operators: ['is_empty'], list_operators: ['between'], severities: ['low', 'high'], limits: { and_conditions: 3 } }, { code: 30, entity: 90 })
  assert.deepEqual(m.cond, ['equals', 'between']); assert.deepEqual(m.severities, ['low', 'high']); assert.equal(m.maxAnd, 3)
  assert.equal(m.len.code, 30); assert.equal(m.len.entity, 90); assert.equal(m.len.remarks, 2000)
  assert.equal(m.arity('between'), 'values', 'opérateur nouveau du serveur'); assert.equal(m.arity('in'), 'value', 'liste du serveur, pas la locale')
  // le serveur envoie bien ces clés (contrat journal/L58/rulecard-contrat.md)
  const py = readFileSync(new URL('../../backend/ontoforge/workshop/service.py', import.meta.url), 'utf8')
  for (const k of ['"operators"', '"no_value_operators"', '"list_operators"', '"severities"', '"and_conditions"', '"rule_sheet"']) assert.ok(py.includes(k), k)
})

// ---- L58 : désaccords signalés enregistrés sur le serveur (revue scout B1) ------------------------------------------------------
import { reportedToManual, fmtDay } from '../src/screens/workshop/logic.ts'
test('désaccords signalés : ouverts seulement, un signalement remplace le repérage de Krakie, identifiant envoyé à la décision', () => {
  const srv = [
    { id: 'd-1', kind: 'two_words', term_id: 't1', other_term_id: 't2', definition: '', said_by: 'Léa', reason: 'même exemple', status: 'open' },
    { id: 'd-2', kind: 'same_word', term_id: 't5', other_term_id: null, definition: 'Facture réglée', said_by: '', reason: '', status: 'open' },
    { id: 'd-3', kind: 'same_word', term_id: 't5', other_term_id: null, definition: 'x', said_by: '', reason: '', status: 'resolved' },
    { id: 'd-4', kind: 'same_word', term_id: null, other_term_id: null, definition: 'x', said_by: '', reason: '', status: 'open' },
  ]
  const man = reportedToManual(srv)
  assert.deepEqual(man.map(m => m.key), ['d-1', 'd-2'])
  const T = [{ id: 't1', term: 'Ordre de réparation', synonyms: ['bon de travaux'] }, { id: 't2', term: 'Bon de travaux', synonyms: [] }, { id: 't5', term: 'Clôture', synonyms: [] }]
  const d = disagreements(T, [], man)
  assert.equal(d.filter(x => x.kind === 'two_words').length, 1, 'une seule entrée pour la paire')
  assert.equal(d.find(x => x.kind === 'two_words').reported, 'd-1')
  assert.equal(d.find(x => x.kind === 'two_words').reason, 'même exemple')
  assert.equal(disagreementBody(d.find(x => x.reported === 'd-2'), 'merge', { definition: 'Fin des travaux' }).body.disagreement_id, 'd-2')
  assert.equal(disagreementBody({ kind: 'two_words', aId: 't1', bId: 't2' }, 'keep_both').body.disagreement_id, undefined, 'repéré par Krakie : pas d\'identifiant')
})
test('date d\'échéance au format de la langue', () => {
  assert.equal(fmtDay('2026-12-20', 'fr'), '20 déc. 2026')
  assert.equal(fmtDay('2026-12-20', 'en'), '20 Dec 2026')
  assert.equal(fmtDay('', 'fr'), ''); assert.equal(fmtDay('demain', 'fr'), 'demain')
})

// ---- L60 : déroulé souple, cycle de vie, marqueur ≠ (journal/L60/contrat.md) ----------------------------------------------
import {
  activeOrder, agendaBody, agendaMinutes, agendaProblem, builtinOf, defaultAgenda, isCustomPhase, isPhantom, lifecycleBody, lifecycleForEdit,
  lifecycleProblem, markerIds, moveItem, phaseName,
} from '../src/screens/workshop/logic.ts'

test('L60 déroulé : ordre des phases actives, phase personnalisée, libellés', () => {
  const ag = defaultAgenda({ phases: { framing: { planned_min: 10 } } })
  assert.equal(ag.length, 6); assert.equal(ag[0].planned_min, 10); assert.equal(ag[1].planned_min, 45)
  assert.deepEqual(activeOrder({ timer: { order: ['discovery', 'x-1a2b3c4d'] } }), ['discovery', 'x-1a2b3c4d'], 'timer.order du serveur')
  const custom = [...ag.map(a => (a.builtin === 'source_mapping' ? { ...a, enabled: false } : a)), { id: 'x-1a2b3c4d', builtin: null, label: 'Jeu de rôle', enabled: true, planned_min: 20, instruction: 'Rejouer' }]
  assert.deepEqual(activeOrder({ agenda: custom }), ['framing', 'discovery', 'draft_modeling', 'rules_capture', 'wrap_up', 'x-1a2b3c4d'])
  assert.ok(isCustomPhase('x-1a2b3c4d')); assert.ok(!isCustomPhase('framing'))
  assert.equal(normPhase('x-1a2b3c4d'), 'x-1a2b3c4d', 'une phase personnalisée reste telle quelle')
  assert.equal(builtinOf('x-1a2b3c4d', custom), null); assert.equal(builtinOf('framing', custom), 'framing'); assert.equal(builtinOf('glossary'), 'discovery')
  const fb = b => 'D:' + b
  assert.equal(phaseName('x-1a2b3c4d', custom, fb), 'Jeu de rôle')
  assert.equal(phaseName('framing', custom, fb), 'D:framing')
  assert.equal(phaseName('framing', [{ ...custom[0], label: 'Accueil' }], fb), 'Accueil', 'phase intégrée renommée')
  assert.equal(phaseName('x-dead0000', custom, fb, 'retirée'), 'retirée')
  assert.equal(agendaMinutes(custom), 10 + 45 + 30 + 45 + 20 + 20)
})
test('L60 déroulé : contrôles avant envoi (mêmes règles que le serveur), corps, déplacement', () => {
  const ag = defaultAgenda()
  assert.equal(agendaProblem(ag, 'framing'), null)
  assert.equal(agendaProblem(ag.map(a => ({ ...a, enabled: false })), null), 'agenda_empty')
  assert.equal(agendaProblem(ag.map(a => (a.id === 'discovery' ? { ...a, enabled: false } : a)), 'discovery'), 'agenda_current_phase')
  const four = [...ag, ...[1, 2, 3, 4].map(i => ({ builtin: null, label: 'P' + i, enabled: true, planned_min: 5, instruction: '' }))]
  assert.equal(agendaProblem(four, 'framing'), 'agenda_too_many_custom')
  assert.equal(agendaProblem([...ag, { builtin: null, label: ' ', enabled: true, planned_min: 5, instruction: '' }], 'framing'), 'agenda_label')
  assert.equal(agendaProblem(ag.map((a, i) => (i ? a : { ...a, planned_min: 0 })), 'framing'), 'agenda_minutes')
  assert.equal(agendaProblem(ag.map((a, i) => (i ? a : { ...a, planned_min: 481 })), 'framing'), 'agenda_minutes')
  const body = agendaBody([...ag, { builtin: null, label: ' Atelier ', enabled: true, planned_min: 5, instruction: ' Faire ' }])
  assert.equal(body.length, 7); assert.equal(body[6].id, undefined, 'nouvelle phase : sans id'); assert.equal(body[6].label, 'Atelier'); assert.equal(body[6].instruction, 'Faire')
  assert.equal(body[0].id, 'framing'); assert.equal(body[0].instruction, '')
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b'])
  assert.deepEqual(moveItem(['a', 'b'], 5, 0), ['a', 'b'])
})
test('L60 cycle de vie : entité fantôme, contrôles, corps par libellé, retour à l\'édition', () => {
  const promoted = { promoted: { kind: 'class' }, promotion_state: 'active' }
  assert.ok(isPhantom(promoted)); assert.ok(isPhantom({ ...promoted, lifecycle: { states: [], transitions: [] } }))
  assert.ok(!isPhantom({ ...promoted, lifecycle: { states: [{ label: 'Ouvert' }], transitions: [] } }))
  assert.ok(!isPhantom({ promoted: { kind: 'attribute' }, promotion_state: 'active' }), 'un attribut n\'est pas une entité')
  assert.ok(!isPhantom({ promoted: { kind: 'class' }, promotion_state: 'undone' }))
  assert.ok(!isPhantom({ promoted: null }))
  const lc = { states: [{ label: 'Ouvert' }, { label: 'Clos' }], transitions: [{ name: 'clore', source: 'ouvert', target: 'Clos' }] }
  assert.equal(lifecycleProblem(lc), null, 'libellé comparé sans casse')
  assert.equal(lifecycleProblem({ states: [], transitions: [] }), 'lc_state_required')
  assert.equal(lifecycleProblem({ states: [{ label: 'A' }, { label: 'a' }], transitions: [] }), 'duplicate_state')
  assert.equal(lifecycleProblem({ ...lc, transitions: [{ name: '', source: 'Ouvert', target: 'Clos' }] }), 'lc_transition_name')
  assert.equal(lifecycleProblem({ ...lc, transitions: [{ name: 'x', source: 'Ouvert', target: 'Ailleurs' }] }), 'lc_transition_ends')
  assert.equal(lifecycleProblem({ states: Array.from({ length: 13 }, (_, i) => ({ label: 'S' + i })), transitions: [] }), 'too_many')
  const b = lifecycleBody({ states: [{ id: 'st-1', label: ' Ouvert ' }, { label: 'Clos' }], transitions: [{ name: ' clore ', source: 'Ouvert', target: 'Clos' }] }, 's1')
  assert.deepEqual(b, { session_id: 's1', states: [{ id: 'st-1', label: 'Ouvert' }, { label: 'Clos' }], transitions: [{ name: 'clore', source: 'Ouvert', target: 'Clos' }] })
  const ed = lifecycleForEdit({ states: [{ id: 'st-1', label: 'Ouvert' }, { id: 'st-2', label: 'Clos' }], transitions: [{ id: 'tr-1', name: 'clore', source: 'st-1', target: 'st-2' }] })
  assert.equal(ed.transitions[0].source, 'Ouvert'); assert.equal(ed.transitions[0].target, 'Clos')
  assert.deepEqual(lifecycleForEdit(null), { states: [], transitions: [] })
})
test('L60 marqueur ≠ : termes et cartes séparés ; codes d\'erreur et événements connus', () => {
  const m = markerIds([{ kind: 'term', id: 't1' }, { kind: 'note', id: 'n1' }, { kind: 'group', id: 'g1' }])
  assert.deepEqual([...m.term], ['t1']); assert.deepEqual([...m.card].sort(), ['g1', 'n1'])
  assert.equal(markerIds(undefined).term.size, 0)
  for (const c of ['session_paused', 'session_closed', 'ai_owner_only', 'agenda_current_phase', 'lifecycle_disabled', 'snapshot_protected']) assert.equal(errorKey(c), 'ws.err.' + c)
  for (const e of ['session.paused', 'session.closed', 'snapshot.created', 'markers.changed', 'term.lifecycle_changed']) assert.ok(EVENT_TYPES.includes(e), e)
})
import { passportView, guideOutKey, PASSPORT_QUESTIONS } from '../src/screens/workshop/logic.ts'
test('L60 (D-L60-06) : questions « passeport ou tampon » absentes option cycle de vie éteinte, inchangées allumée', () => {
  const g = { lifecycle: false, independent_links: true, decision: null, attribute_of: null }
  assert.deepEqual(passportView(g, false), { questions: [], suggestion: null })
  assert.deepEqual(passportView(g, true), { questions: PASSPORT_QUESTIONS, suggestion: 'attribute' })
  assert.equal(passportView({ lifecycle: null, independent_links: true }, true).suggestion, 'concept')
  assert.equal(passportView({ decision: 'concept' }, true).suggestion, null, 'réponses masquées par le serveur : pas de suggestion inventée')
  assert.equal(passportView(null, true).suggestion, null)
  assert.equal(guideOutKey('discovery', false), 'ws.guide.discovery.outNoLc')
  assert.equal(guideOutKey('discovery', true), 'ws.guide.discovery.out')
  assert.equal(guideOutKey('rules_capture', false), 'ws.guide.rules_capture.out')
  for (const lang of ['fr', 'en']) {
    const d = JSON.parse(readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), 'utf8'))
    assert.ok(d['ws.guide.discovery.outNoLc'] && d['ws.pp.titleNoLc'], lang)
    assert.ok(!/passeport|passport|tampon|stamp/i.test(d['ws.guide.discovery.outNoLc'] + d['ws.pp.titleNoLc']), lang)
  }
  const desk = readFileSync(new URL('../src/screens/workshop/BaDesk.tsx', import.meta.url), 'utf8')
  assert.ok(/passportView\(g, lc\)/.test(desk) && !/\{yn\('lifecycle'\)\}/.test(desk), 'le poste du BA passe par passportView')
  const guide = readFileSync(new URL('../src/screens/workshop/Workshop.tsx', import.meta.url), 'utf8')
  assert.ok(/guideOutKey\(phase, lifecycle\)/.test(guide), 'le guide de séance suit l\'option')
})
