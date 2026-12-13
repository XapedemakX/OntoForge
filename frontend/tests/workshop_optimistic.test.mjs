// L62 : mises à jour optimistes de l'atelier : correctifs sur la lecture du serveur (pas de clignotement), file par objet
// (ordre, fusion « dernier mot gagne »), retour arrière, correctifs du tableau et de la vue.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Overlay, Outbox, Superseded, SETTLED_TTL_MS } from '../src/screens/workshop/optimistic.ts'
import * as bp from '../src/screens/workshop/boardPatches.ts'
import * as vp from '../src/screens/workshop/viewPatches.ts'
import { boardOnlyEvent, isEchoOf } from '../src/screens/workshop/logic.ts'

const board = () => ({ session_id: 's', phase: 'discovery', notes: [{ id: 'n1', x: 10, y: 10, group_id: null, nature: 'thing', text: 'a' }], pending: [], groups: [{ id: 'g1', x: 0, y: 0, name: 'G' }], links: [],
  dots: { tallies: {}, tallies_all: {}, mine: [], per_person: 3, used: 0, remaining: 3 } })

test('Overlay : le correctif en cours s\'applique, l\'échec le retire', () => {
  const ov = new Overlay(); const id = ov.add('note:n1', bp.moveNote('n1', 200, 300))
  assert.equal(ov.view(board(), 0, 1).notes[0].x, 200)
  assert.deepEqual([...ov.pendingKeys()], ['note:n1'])
  ov.drop(id)
  assert.equal(ov.view(board(), 0, 1).notes[0].x, 10)   // retour arrière
  assert.equal(ov.pendingKeys().size, 0)
})
test('Overlay : une lecture partie AVANT le succès ne fait pas revenir l\'objet en arrière ; une lecture partie APRÈS le remplace', () => {
  const ov = new Overlay(); const id = ov.add('note:n1', bp.moveNote('n1', 200, 300)); ov.settle(id, 1000)
  assert.equal(ov.view(board(), 900, 1100).notes[0].x, 200)    // lecture démarrée à 900, avant le succès (1000)
  assert.equal(ov.view(board(), 1001, 1100).notes[0].x, 10)    // lecture démarrée après : le serveur fait foi
  assert.equal(ov.pendingKeys().size, 0)                        // réussi : plus « en cours d'enregistrement »
  assert.equal(ov.view(board(), 900, 1000 + SETTLED_TTL_MS + 1).notes[0].x, 10)   // filet : jamais éternel
})
test('Overlay : correctifs empilés dans l\'ordre, gc', () => {
  const ov = new Overlay(); ov.add('a', bp.moveNote('n1', 1, 1)); const b = ov.add('b', bp.moveNote('n1', 2, 2))
  assert.equal(ov.view(board(), 0, 1).notes[0].x, 2); ov.drop(b); assert.equal(ov.view(board(), 0, 1).notes[0].x, 1)
  let n = 0; ov.subscribe(() => n++); ov.gc(0, 1); ov.drop(99); assert.equal(n, 0)
})
test('Outbox : ordre par objet, objets indépendants en parallèle', async () => {
  const o = new Outbox(), log = []
  const job = (name, ms) => () => new Promise(r => setTimeout(() => { log.push(name); r(name) }, ms))
  const p = [o.push('a', job('a1', 30)), o.push('a', job('a2', 1)), o.push('b', job('b1', 5))]
  await Promise.all(p)
  assert.deepEqual(log, ['b1', 'a1', 'a2'])
  assert.equal(o.busy('a'), false)
})
test('Outbox : « dernier mot gagne » fusionne les écritures en attente (une seule requête de plus)', async () => {
  const o = new Outbox(), sent = []
  const job = v => () => new Promise(r => setTimeout(() => { sent.push(v); r(v) }, 10))
  const r1 = o.push('note:n1', job(1), true), r2 = o.push('note:n1', job(2), true)
  const seen = r2.then(() => 'ok', e => e)   // le correctif remplacé est rejeté dès l'arrivée du suivant
  const r3 = o.push('note:n1', job(3), true)
  assert.equal(await r1, 1)
  assert.ok((await seen) instanceof Superseded)
  assert.equal(await r3, 3)
  assert.deepEqual(sent, [1, 3])   // 2 n'est jamais parti
})
test('Outbox : un échec ne bloque pas la suite', async () => {
  const o = new Outbox()
  const bad = o.push('k', async () => { throw new Error('x') })
  const good = o.push('k', async () => 'ok')
  await assert.rejects(bad); assert.equal(await good, 'ok')
})
test('boardPatches : idempotents et absolus', () => {
  const b = board(), f = bp.moveNote('n1', 5, 6)
  assert.deepEqual(f(f(b)), f(b))
  const g = bp.upsertGroup({ id: 'g2', x: 1, y: 2, name: 'N', session_id: 's', phase: 'p', result: null }, ['n1'])
  assert.equal(g(b).notes[0].group_id, 'g2'); assert.equal(g(g(b)).groups.length, 2)
  assert.equal(bp.removeGroup('g1')(b).groups.length, 0)
  const l = bp.newLink('l1', 's', { kind: 'note', id: 'n1' }, { kind: 'group', id: 'g1' }, 'me')
  const withL = bp.upsertLink(l)(b); assert.equal(withL.links.length, 1)
  assert.equal(bp.setLinkEnds('l1', 'g1', 'n1', 'group', 'note')(withL).links[0].source, 'g1')
  assert.equal(bp.removeNote('n1')(withL).links.length, 0)   // les traits d'un post-it supprimé partent avec lui
})
test('boardPatches : gommettes, décompte et idempotence', () => {
  const b = board(), d = { id: 'd1', target: { kind: 'note', id: 'n1' }, phase: 'discovery' }
  const a = bp.addDot(d)(b)
  assert.equal(a.dots.tallies.n1, 1); assert.equal(a.dots.remaining, 2); assert.equal(a.dots.used, 1)
  assert.equal(bp.addDot({ ...d, id: 'real' })(a).dots.tallies.n1, 1)   // la réponse du serveur ne compte pas deux fois
  const r = bp.removeDot('n1', 'discovery')(a)
  assert.equal(r.dots.tallies.n1, 0); assert.equal(r.dots.remaining, 3); assert.equal(bp.removeDot('n1', 'discovery')(r).dots.remaining, 3)
})
test('viewPatches : interrupteur, phase, minuteur, listes', () => {
  const v = { sessions: [{ id: 's', phase: 'discovery', show_reactions: false, timer: { phase: 'discovery', running: false, started_at: null, server_time: '2026-12-08T10:00:00Z', phases: { discovery: { planned_min: 10, elapsed_s: 0, remaining_s: 600 } } } }],
    open_points: [{ id: 'o1', text: 't', status: 'open' }], questions: [{ id: 'q1', text: 'q', priority: 'must' }], glossary: [] }
  assert.equal(vp.setSessionFields('s', { show_reactions: true })(v).sessions[0].show_reactions, true)
  assert.equal(vp.setPhase('s', 'framing')(v).sessions[0].timer.phase, 'framing')
  const st = vp.setTimer('s', 'start', 0, Date.parse('2026-12-08T10:05:00Z'), 600)(v).sessions[0].timer
  assert.equal(st.running, true); assert.equal(st.server_time, '2026-12-08T10:05:00.000Z')
  const pa = vp.setTimer('s', 'pause', 0, 0, 420)(v).sessions[0].timer.phases.discovery
  assert.equal(pa.remaining_s, 420); assert.equal(pa.elapsed_s, 180)
  assert.equal(vp.setTimer('s', 'reset', 0, 0, null)(v).sessions[0].timer.phases.discovery.remaining_s, 600)
  assert.equal(vp.setOpenPointStatus('o1', 'resolved')(v).open_points[0].status, 'resolved')
  const tmp = { id: 'q-tmp-1', text: 'nouvelle', priority: 'should' }
  assert.equal(vp.upsertQuestion(tmp)(v).questions.length, 2)
  const seen = { ...v, questions: [...v.questions, { id: 'q9', text: 'nouvelle' }] }
  assert.equal(vp.upsertQuestion(tmp)(seen).questions.length, 2)   // déjà lue du serveur : pas de doublon
})
test('boardOnlyEvent : seul le tableau se relit, sauf promotion en terme', () => {
  for (const t of ['note.updated', 'note.added', 'group.updated', 'link.added', 'dots.changed']) assert.equal(boardOnlyEvent(t, { id: 'x' }), true, t)
  assert.equal(boardOnlyEvent('group.updated', { id: 'g', term_id: 't' }), false)
  assert.equal(boardOnlyEvent('note.updated', { id: 'n', result: {} }), false)
  for (const t of ['term.added', 'phase.changed', 'session.updated', 'votes.changed', 'tick']) assert.equal(boardOnlyEvent(t), false, t)
})
test('isEchoOf : l\'écho de son propre geste (même époque, rang inférieur ou égal) ne relit pas le tableau', () => {
  assert.equal(isEchoOf('ab12-5', 'ab12-7'), true); assert.equal(isEchoOf('ab12-7', 'ab12-7'), true)
  assert.equal(isEchoOf('ab12-8', 'ab12-7'), false)    // événement d'un autre, postérieur
  assert.equal(isEchoOf('cd34-1', 'ab12-7'), false)    // autre époque : le serveur a redémarré
  assert.equal(isEchoOf('ab12-5', null), false); assert.equal(isEchoOf(undefined, 'ab12-7'), false)
})

// ---- L63 : écritures lourdes (glossaire, désaccords, fiches de règle, sources, participants, rattachement) ----
const wv = () => ({
  sessions: [{ id: 's1', participants: [{ id: 'p1', first_name: 'Ana', role: '', kind: 'human' }, { id: 'k', first_name: 'Krakie', kind: 'krakie' }] }],
  glossary: [{ id: 't1', term: 'Ordre', definition: '', synonyms: [], not_confused_with: '', origin: { session_id: 's1' } }, { id: 't2', term: 'Commande', definition: 'x', synonyms: [], not_confused_with: '', origin: { session_id: null } }],
  questions: [{ id: 'q1', text: '?', origin: { session_id: 'gone' } }], open_points: [], rules: [{ id: 'r1', text: 'R', related_terms: [], origin: { session_id: 's1' } }],
  disagreements: [{ id: 'd1', status: 'open', outcome: null, kind: 'two_words', term_id: 't1', other_term_id: 't2' }], orphans: { count: 2 },
})
test('L63 terme provisoire : ajouté, pas de doublon avec la lecture du serveur, retiré par removeTerm', () => {
  const tmp = vp.tmpTerm('t-tmp-1', 'Nouveau', 's1')
  assert.equal(vp.upsertTerm(tmp)(wv()).glossary.length, 3)
  const withSrv = vp.upsertTerm({ ...tmp, id: 't9' })(wv())   // la lecture du serveur porte déjà « Nouveau » sous son vrai identifiant
  assert.equal(vp.upsertTerm(tmp)({ ...withSrv }).glossary.length, 3)
  assert.equal(vp.removeTerm('t1')(wv()).glossary.length, 1)
})
test('L63 désaccord : fusion (l\'autre devient synonyme), distinction (à ne pas confondre), signalement tranché, point ouvert listé', () => {
  const merge = vp.applyDisagreement({ kind: 'two_words', outcome: 'merge', termId: 't1', body: { other_term_id: 't2', definition: 'def' }, reported: 'd1', tmpId: 'x-tmp-1' })(wv())
  assert.deepEqual(merge.glossary.map(g => g.id), ['t1']); assert.deepEqual(merge.glossary[0].synonyms, ['Commande']); assert.equal(merge.glossary[0].definition, 'def')
  assert.equal(merge.disagreements[0].status, 'resolved')
  const both = vp.applyDisagreement({ kind: 'two_words', outcome: 'keep_both', termId: 't1', body: { other_term_id: 't2' }, reported: null, tmpId: 'x-tmp-1' })(wv())
  assert.match(both.glossary[0].not_confused_with, /Commande/); assert.match(both.glossary[1].not_confused_with, /Ordre/)
  const op = vp.applyDisagreement({ kind: 'two_words', outcome: 'open_point', termId: 't1', body: { other_term_id: 't2', owner: 'Ana', session_id: 's1' }, reported: 'd1', tmpId: 'o-tmp-1' })(wv())
  assert.equal(op.open_points.length, 1); assert.equal(op.open_points[0].owner, 'Ana')
  assert.equal(vp.applyDisagreement({ kind: 'two_words', outcome: 'open_point', termId: 't1', body: {}, tmpId: 'o-tmp-1' })(op).open_points.length, 1)   // idempotent
})
test('L63 désaccord : la réponse du serveur remplace les provisoires', () => {
  const eff = vp.applyDisagreement({ kind: 'same_word', outcome: 'keep_both', termId: 't1', body: { term: 'Ordre (2)', definition: 'd' }, tmpId: 't-tmp-9' })(wv())
  assert.ok(eff.glossary.some(g => g.id === 't-tmp-9'))
  const ov = new Overlay(); const a = ov.add('k', eff2 => eff(eff2)); const b = ov.add('k:real', vp.reconcileDisagreement({ term: wv().glossary[0], other: null, created: { id: 't7', term: 'Ordre (2)' }, deleted: null, open_point: null }))
  ov.settle(b, 5); ov.drop(a)
  assert.deepEqual(ov.view(wv(), 0, 6).glossary.map(g => g.id), ['t1', 't2', 't7'])
})
test('L63 fiche de règle : champs, création provisoire, liens termes, suppression', () => {
  assert.equal(vp.setRuleFields('r1', { severity: 'critical' })(wv()).rules[0].severity, 'critical')
  assert.equal(vp.upsertRule(vp.tmpRule('r-tmp-1', { text: 'N' }, 's1'))(wv()).rules.length, 2)
  assert.deepEqual(vp.setRuleTerms('r1', ['t1'])(wv()).rules[0].related_terms, ['t1'])
  assert.equal(vp.removeRule('r1')(wv()).rules.length, 0)
})
test('L63 matrice des sources : cellule (colonne vide recalculée), ajout, suppression', () => {
  const m = () => ({ rows: [{ term_id: 't1', concept: 'Ordre', sources: [{ id: 'ds1', concept: 'Ordre', term_id: 't1', system: '', pivot_id: '', owner: '', classification: null, gaps: ['system', 'pivot_id', 'owner', 'classification'] }], covered: false, missing_pivot: true }], unlinked: [] })
  const a = vp.setSourceField('ds1', 'system', 'SAP')(m()); assert.equal(a.rows[0].sources[0].system, 'SAP'); assert.ok(!a.rows[0].sources[0].gaps.includes('system'))
  assert.ok(vp.setSourceField('ds1', 'system', '')(a).rows[0].sources[0].gaps.includes('system'))
  assert.equal(vp.upsertSource(vp.tmpSource('s-tmp-1', 'Ordre', 't1'))(m()).rows[0].sources.length, 2)
  assert.equal(vp.upsertSource(vp.tmpSource('s-tmp-2', 'Libre', null))(m()).unlinked.length, 1)
  assert.equal(vp.removeSource('ds1')(m()).rows[0].sources.length, 0)
})
test('L63 participants : la liste humaine est remplacée, Krakie reste', () => {
  const v = vp.setParticipants('s1', [{ id: 'p1', first_name: 'Ana', role: 'BA' }, { id: 'p-tmp-1', first_name: 'Bob', role: '' }])(wv())
  assert.deepEqual(v.sessions[0].participants.map(p => p.id), ['p1', 'p-tmp-1', 'k'])
  assert.equal(v.sessions[0].participants.filter(p => p.kind === 'krakie').length, 1); assert.equal(v.sessions[0].participants.length, 3)
})
test('L63 rattachement des orphelins : sans séance ou séance supprimée, puis réponse du serveur', () => {
  const a = vp.attachOrphans('s1')(wv())
  assert.equal(a.glossary[1].origin.session_id, 's1'); assert.equal(a.questions[0].origin.session_id, 's1'); assert.equal(a.orphans.count, 0)
  const r = vp.attachOrphans('s1', { session_id: 's1', count: 1, attached: { glossary: ['t2'], questions: [], open_points: [], rules: [] }, skipped: [], orphans: { count: 1 } })(wv())
  assert.equal(r.glossary[1].origin.session_id, 's1'); assert.equal(r.questions[0].origin.session_id, 'gone'); assert.equal(r.orphans.count, 1)
})
test('L63 groupe → terme : le groupe porte tout de suite son résultat', () => {
  const b = { notes: [], pending: [], groups: [{ id: 'g1', name: 'G', result: null }], links: [{ id: 'l1', result: null }], dots: {} }
  assert.equal(bp.setGroupResult('g1', { kind: 'term', id: 't-tmp-1', at: '' })(b).groups[0].result.id, 't-tmp-1')
  assert.equal(bp.setLinkResult('l1', { kind: 'term', id: 't-tmp-2', at: '' })(b).links[0].result.kind, 'term')
})
