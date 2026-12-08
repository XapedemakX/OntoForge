// L61 : demandes des participants (src/screens/workshop/requests.ts) : ordre du volet du scribe, résumé sans prénom, texte d'une
// ligne, choix du sujet, étapes et changements annoncés, actions du scribe ; plus les clés i18n des libellés construits.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  activeTotal, canSend, cleanText, deskActions, filterKind, FREE_TOPIC, matchParticipant, minutesAgo, newActive, parseTopic,
  inflight, REQUEST_KINDS, sortForDesk, stepChanges, stepOf, summaryParts, topicOptions,
} from '../src/screens/workshop/requests.ts'
import { ERROR_CODES, errorKey, EVENT_TYPES } from '../src/screens/workshop/logic.ts'

const rq = (o = {}) => ({ id: 'rq-' + Math.random().toString(16).slice(2, 10), session_id: 's1', kind: 'raise_hand', resume: false, target: null, text: '', phase: 'discovery',
  status: 'open', cancelled: false, floor: false, created_at: '2026-12-07T10:00:00Z', rank: null, name: '', ...o })

test('volet du scribe : actives d\'abord (pause, parole, clarification, mains par rang), terminées ensuite, récentes d\'abord', () => {
  const h2 = rq({ id: 'h2', rank: 2, created_at: '2026-12-07T10:01:00Z' }), h1 = rq({ id: 'h1', rank: 1, created_at: '2026-12-07T10:02:00Z' })
  const c = rq({ id: 'c', kind: 'clarification', created_at: '2026-12-07T09:00:00Z' }), p = rq({ id: 'p', kind: 'pause', created_at: '2026-12-07T10:05:00Z' })
  const fl = rq({ id: 'fl', rank: 3, floor: true, status: 'acknowledged' })
  const d1 = rq({ id: 'd1', status: 'done', closed_at: '2026-12-07T10:03:00Z' }), d2 = rq({ id: 'd2', status: 'dismissed', closed_at: '2026-12-07T10:04:00Z' })
  assert.deepEqual(sortForDesk([d1, h2, c, d2, h1, fl, p]).map(r => r.id), ['p', 'fl', 'c', 'h1', 'h2', 'd2', 'd1'])
  assert.deepEqual(filterKind([h1, c, p], 'clarification').map(r => r.id), ['c'])
  assert.equal(filterKind([h1, c], 'all').length, 2)
})
test('résumé sans prénom : nombres non nuls seulement, mains levées d\'abord, singulier et pluriel', () => {
  const c = { pause: 1, resume: 0, clarification: 3, raise_hand: 2, open: 6 }
  assert.deepEqual(summaryParts(c), [{ key: 'rq.sum.raise_hand_other', n: 2 }, { key: 'rq.sum.pause_one', n: 1 }, { key: 'rq.sum.clarification_other', n: 3 }])
  assert.deepEqual(summaryParts({ pause: 0, resume: 0, clarification: 0, raise_hand: 0, open: 0 }), [])
  assert.deepEqual(summaryParts(null), [])
  assert.equal(activeTotal(c), 6)
  assert.equal(activeTotal({ pause: 0, resume: 0, clarification: 0, raise_hand: 0, open: 2 }), 2, 'repli sur open')
  assert.equal(activeTotal(undefined), 0)
})
test('texte : une ligne, caractères de contrôle et bidi retirés, 120 caractères au plus', () => {
  assert.equal(cleanText('  deux\nlignes\tici'), 'deux lignes ici')
  assert.equal(cleanText('a‮b‏c'), 'a b c')
  assert.equal(cleanText('x'.repeat(200)).length, 120)
  assert.equal(cleanText('abc', 2), 'ab')
})
test('sujet : le sujet en cours d\'abord, post-it au mur seulement, sujet libre en dernier ; valeur → cible', () => {
  const o = topicOptions({ focus: { kind: 'term', id: 't2' }, terms: [{ id: 't1', term: 'Alpha' }, { id: 't2', term: 'Beta' }], groups: [{ id: 'g1', name: 'G' }],
    notes: [{ id: 'n1', text: 'au mur', status: 'wall' }, { id: 'n2', text: 'au bac', status: 'pending' }], rules: [{ id: 'r1', text: 'Règle', code: 'R-1' }] })
  assert.deepEqual(o.map(x => x.value), ['cur:term:t2', 'term:t1', 'group:g1', 'note:n1', 'rule:r1', FREE_TOPIC])
  assert.equal(o[0].current, true)
  assert.equal(o[4].label, 'R-1 · Règle')
  assert.deepEqual(parseTopic('cur:term:t2'), { kind: 'term', id: 't2' })
  assert.deepEqual(parseTopic('note:n1'), { kind: 'note', id: 'n1' })
  assert.equal(parseTopic(FREE_TOPIC), null)
  assert.equal(parseTopic('bad:x'), null)
  assert.equal(topicOptions({ focus: { kind: 'question', id: 'q' }, terms: [{ id: 't', term: 'x'.repeat(100) }] })[0].label.length, 80)
})
test('envoi : une clarification veut un sujet ou un mot ; pause et main levée partent seules', () => {
  assert.equal(canSend(null, FREE_TOPIC, ''), false)
  assert.equal(canSend('clarification', FREE_TOPIC, '  '), false)
  assert.equal(canSend('clarification', FREE_TOPIC, 'pourquoi ?'), true)
  assert.equal(canSend('clarification', 'term:t1', ''), true)
  assert.equal(canSend('pause', FREE_TOPIC, ''), true)
  assert.equal(canSend('raise_hand', FREE_TOPIC, ''), true)
})
test('étapes du participant et changements annoncés (jamais l\'annulation qu\'il vient de faire)', () => {
  assert.equal(stepOf(rq()), 'sent')
  assert.equal(stepOf(rq({ status: 'acknowledged' })), 'seen')
  assert.equal(stepOf(rq({ status: 'acknowledged', floor: true })), 'floor')
  assert.equal(stepOf(rq({ status: 'done' })), 'done')
  assert.equal(stepOf(rq({ status: 'dismissed' })), 'dismissed')
  assert.equal(stepOf(rq({ status: 'dismissed', cancelled: true })), 'cancelled')
  const a = rq({ id: 'a', status: 'acknowledged', floor: true }), b = rq({ id: 'b', status: 'dismissed', cancelled: true })
  assert.deepEqual(stepChanges(new Map([['a', 'sent'], ['b', 'sent']]), [a, b]), [{ id: 'a', kind: 'raise_hand', step: 'floor' }])
  assert.deepEqual(stepChanges(null, [a]), [], 'première lecture : rien à annoncer')
  assert.deepEqual(newActive(new Set(['x']), [rq({ id: 'x' }), rq({ id: 'y' }), rq({ id: 'z', status: 'done' })]).map(r => r.id), ['y'])
  assert.deepEqual(newActive(null, [rq()]), [])
})
test('actions du scribe selon le type, l\'état et la séance', () => {
  assert.deepEqual(deskActions(rq({ kind: 'pause' }), 'live'), ['pause_session', 'acknowledge', 'done', 'dismiss'])
  assert.deepEqual(deskActions(rq({ kind: 'pause', resume: true }), 'paused'), ['resume_session', 'acknowledge', 'done', 'dismiss'])
  assert.deepEqual(deskActions(rq({ kind: 'pause' }), 'paused'), ['done', 'acknowledge', 'dismiss'], 'déjà en pause : la demande se clôt')
  assert.deepEqual(deskActions(rq(), 'live'), ['give_floor', 'acknowledge', 'done', 'dismiss'])
  assert.deepEqual(deskActions(rq({ status: 'acknowledged', floor: true }), 'live'), ['done', 'dismiss'])
  assert.deepEqual(deskActions(rq({ kind: 'clarification', status: 'acknowledged' }), 'paused'), ['done', 'dismiss'])
  assert.deepEqual(deskActions(rq({ status: 'done' }), 'live'), [])
  assert.deepEqual(deskActions(rq(), 'closed'), [])
})
test('divers : minutes écoulées, prénom → participant (sans casse ni accents, homonymes ignorés)', () => {
  assert.equal(minutesAgo('2026-12-07T10:00:00Z', Date.parse('2026-12-07T10:03:59Z')), 3)
  assert.equal(minutesAgo('pas une date', 0), 0)
  const people = [{ id: 'p1', first_name: 'Léa' }, { id: 'p2', first_name: 'Tom' }, { id: 'p3', first_name: 'Tom' }, { id: 'k', first_name: 'Krakie', kind: 'krakie' }]
  assert.equal(matchParticipant(' lea ', people), 'p1')
  assert.equal(matchParticipant('Tom', people), null)
  assert.equal(matchParticipant('Krakie', people), null)
  assert.equal(matchParticipant('', people), null)
})
test('contrat : codes d\'erreur traduits, événements écoutés, clés i18n construites présentes en fr et en en', () => {
  for (const c of ['request_not_found', 'request_target_not_found', 'request_subject_required', 'request_already_open', 'request_limit', 'request_rate', 'request_bad_transition', 'request_not_author']) {
    assert.ok(ERROR_CODES.includes(c), c); assert.equal(errorKey(c), 'ws.err.' + c)
  }
  assert.ok(EVENT_TYPES.includes('request.created') && EVENT_TYPES.includes('request.updated'))
  for (const lang of ['fr', 'en']) {
    const d = JSON.parse(readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), 'utf8'))
    const keys = [
      ...['pause', 'resume', 'clarification', 'raise_hand'].flatMap(k => ['rq.kind.' + k, 'rq.choice.' + k, 'rq.choiceHint.' + k]),
      ...['raise_hand', 'pause', 'resume', 'clarification'].flatMap(k => ['rq.sum.' + k + '_one', 'rq.sum.' + k + '_other']),
      ...REQUEST_KINDS.map(k => 'rq.textPh.' + k), ...['all', ...REQUEST_KINDS].map(k => 'rq.f.' + k),
      ...['cur', 'term', 'group', 'note', 'rule'].map(k => 'rq.topicGroup.' + k), ...['term', 'note', 'group', 'rule'].map(k => 'rq.tk.' + k),
      ...['open', 'acknowledged', 'done', 'dismissed', 'cancelled'].map(k => 'rq.status.' + k), ...['sent', 'seen', 'done', 'floor', 'dismissed'].map(k => 'rq.step.' + k),
      ...['seen', 'floor', 'done', 'dismissed'].map(k => 'rq.toast.' + k),
      ...['pause_session', 'resume_session', 'give_floor', 'acknowledge', 'done', 'dismiss'].map(k => 'rq.a.' + k),
    ]
    for (const k of keys) assert.ok(d[k], `${lang} : ${k}`)
  }
})
test('vocabulaire : « demander la parole » distinct de la pause de la séance et de la pause du minuteur', () => {
  const fr = JSON.parse(readFileSync(new URL('../src/i18n/fr.json', import.meta.url), 'utf8'))
  const vals = [fr['rq.choiceHint.raise_hand'], fr['rq.a.pause_session'], fr['ws.pause']]
  assert.equal(new Set(vals).size, vals.length, vals.join(' | '))
  assert.equal(fr['rq.a.pause_session'], fr['ses.pause'], 'même geste, mêmes mots que le bouton de la barre de séance')
  assert.match(fr['rq.choiceHint.raise_hand'], /parole/)
})

// ---- revue L60 (DF-L60-02, 04) ----
test('garde d\'action : un double clic ne lance qu\'un appel par demande ; la clé se libère, même après une erreur', async () => {
  const g = inflight()
  let n = 0
  const slow = () => new Promise(res => setTimeout(() => { n++; res('ok') }, 10))
  const [a, b] = await Promise.all([g.run('rq-1', slow), g.run('rq-1', slow)])
  assert.equal(n, 1); assert.equal(a, 'ok'); assert.equal(b, undefined)
  const c = await g.run('rq-2', slow); assert.equal(c, 'ok')   // une autre demande n'est pas gênée
  await assert.rejects(g.run('rq-1', async () => { throw new Error('x') }))
  assert.equal(g.has('rq-1'), false)
  assert.equal(await g.run('rq-1', async () => 'again'), 'again')
})
test('couches : les toasts passent au-dessus des tiroirs et dialogues, le volet des demandes (non modal) sous le fond des tiroirs', () => {
  const css = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')
  const z = (src, sel) => { const m = src.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{[^}]*z-index:\\s*(\\d+)')); assert.ok(m, sel); return Number(m[1]) }
  const toasts = z(css('styles.css'), '.toasts'), desk = z(css('screens/workshop/requests.css'), '.rq-desk'), back = z(css('screens/workshop/board.css'), '.kk-backdrop')
  const ask = z(css('screens/workshop/workshop.css'), '.ws-ask-back'), sheet = z(css('kit/sheet.css'), '.sheet')
  assert.ok(toasts > Math.max(ask, sheet, back), 'toasts visibles au-dessus des fonds et tiroirs (sinon « Enregistré » reste caché)')
  assert.ok(desk < back, 'le volet des demandes ne recouvre pas un tiroir modal')
})
test('contraste : le contour ≠ de la projection suit le jeton clair/sombre (--lost), pas --alerte fixe', () => {
  const w = readFileSync(new URL('../src/screens/workshop/workshop.css', import.meta.url), 'utf8')
  assert.match(w, /\.wsp-node\.ne rect \{ stroke: var\(--lost\)/)
})
