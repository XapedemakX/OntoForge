// L81 : « Krakie unique » (actif par défaut depuis L85, coupable par ONTOFORGE_KRAKIE_UNIQUE=0). Règle de priorité (une seule présence), ancienneté à rang égal, post-it exemptés (« note »),
// logo sans Krakie quand le drapeau est allumé, repli sobre
// (même boîte, sens gardé), drapeau : seul { enabled: true } allume côté client (erreur = éteint, délai dépassé = défaut serveur allumé), rôles posés aux bons endroits, accessibilité (mouvement réduit, aucune annonce ajoutée).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { EXEMPT_ROLES, ROLE_RANK, createPresenceStore, fallbackIcon, fallbackIconPx, flagFrom, isExempt, pickWinner } from '../src/krakie/presenceRule.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')

test('priorités : visite / jeux > dialogue > retour d\'état > guide > état vide > bouton d\'accès > décor', () => {
  const order = ['modal', 'dialog', 'status', 'guide', 'empty', 'launcher', 'decor']
  for (let i = 1; i < order.length; i++) assert.ok(ROLE_RANK[order[i - 1]] > ROLE_RANK[order[i]], order[i - 1] + ' > ' + order[i])
  assert.equal(Object.keys(ROLE_RANK).length, order.length)
})

test('pickWinner : rang le plus haut, puis la plus ancienne ; les post-it (« note ») ne comptent pas', () => {
  assert.equal(pickWinner([]), null)
  assert.equal(pickWinner([{ id: 'postit', role: 'note', seq: 0 }]), null)
  const c = [{ id: 'fab', role: 'launcher', seq: 1 }, { id: 'vide', role: 'empty', seq: 2 }, { id: 'deco', role: 'decor', seq: 0 }]
  assert.equal(pickWinner(c).id, 'vide')
  assert.equal(pickWinner([...c, { id: 'tour', role: 'modal', seq: 9 }]).id, 'tour')
  assert.equal(pickWinner([{ id: 'b', role: 'empty', seq: 5 }, { id: 'a', role: 'empty', seq: 3 }]).id, 'a')
  assert.ok(isExempt('note')); assert.ok(!isExempt('decor'))
  assert.deepEqual([...EXEMPT_ROLES], ['note'], 'seule exemption : post-it et messages de l\'atelier (plus de rôle « brand »)')
  assert.equal(pickWinner([{ id: 'postit', role: 'note', seq: 0 }, { id: 'fab', role: 'launcher', seq: 1 }]).id, 'fab', 'un post-it ne prend pas la place')
})

test('magasin : une seule gagnante à la fois, retour à la précédente quand la plus forte part, ancienneté gardée', () => {
  const s = createPresenceStore()
  let calls = 0
  const off = s.subscribe(() => calls++)
  assert.equal(s.winner(), null)
  s.claim('fab', 'launcher'); assert.equal(s.winner(), 'fab')
  s.claim('vide', 'empty'); assert.equal(s.winner(), 'vide')
  s.claim('vide2', 'empty'); assert.equal(s.winner(), 'vide', 'une nouvelle venue de même rang ne vole pas la place')
  s.claim('tour', 'modal'); assert.equal(s.winner(), 'tour')
  s.release('tour'); assert.equal(s.winner(), 'vide', 'la visite finie, Krakie revient où elle était')
  s.claim('vide', 'decor'); assert.equal(s.winner(), 'vide2')
  s.claim('vide', 'empty'); assert.equal(s.winner(), 'vide', 'un changement de rôle garde l\'ancienneté')
  s.claim('postit', 'note'); assert.equal(s.size(), 3, 'un post-it ne réclame rien')
  const before = calls
  s.claim('vide', 'empty'); s.claim('deco', 'decor')
  assert.equal(calls, before, 'aucune notification si la gagnante ne change pas')
  s.release('inconnue'); s.release('vide'); s.release('vide2'); s.release('deco'); s.release('fab')
  assert.equal(s.winner(), null); assert.equal(s.size(), 0)
  off(); s.claim('x', 'decor'); assert.equal(calls, before + 3, 'vide2, puis fab, puis personne ; plus rien après le désabonnement')
})

test('repli : icône de même sens, taille lisible et bornée', () => {
  assert.equal(fallbackIcon('forge'), 'hammer'); assert.equal(fallbackIcon('loupe'), 'magnifying-glass')
  assert.equal(fallbackIcon('trophee'), 'trophy'); assert.equal(fallbackIcon('inconnue'), 'comment')
  assert.equal(fallbackIconPx(13), 14); assert.equal(fallbackIconPx(44), 20); assert.equal(fallbackIconPx(144), 40)
})

test('drapeau : seul { enabled: true } allume ; erreur = éteint ; délai dépassé = défaut serveur (allumé, L85)', () => {
  assert.equal(flagFrom({ enabled: true }), true)
  for (const j of [null, undefined, {}, { enabled: 'true' }, { enabled: 1 }, { enabled: false }, 'x']) assert.equal(flagFrom(j), false)
  const p = src('krakie/Presence.tsx')
  assert.match(p, /\/api\/features\/krakie-unique/)
  assert.match(p, /createContext<Ctx>\(\{ enabled: false/)
  assert.match(p, /catch\(\(\) => false\)/)
  assert.match(p, /setEnabled\(e => e \?\? true\)/, 'au-delà de 800 ms : valeur par défaut du serveur (allumé), pas de Krakie multiple puis repliée')
  assert.match(p, /if \(enabled == null\) return <div className="auth-boot"/, 'enfants rendus seulement quand le drapeau est connu (pas de clignotement)')
  assert.match(p, /Promise\.all\(\[fetchKrakieUnique\(\), fetchAkinatorFlag\(\)\]\)/, 'drapeau de la Devinette lu pendant la même attente')
  assert.match(p, /return managed \? win : true/, 'éteint ou exemptée : la Krakie s\'affiche comme avant')
  assert.match(p, /!isExempt\(role\)/)
  assert.match(p, /useLayoutEffect/, 'décision avant la première peinture (pas de flash)')
  assert.match(src('App.tsx'), /<AuthGate><KrakiePresenceProvider>/)
})

test('repli : même boîte, libellé accessible gardé, aucune annonce ajoutée, mouvement réduit', () => {
  const k = src('krakie/Krakie.tsx')
  const off = k.slice(k.indexOf('export function KrakieOff'), k.indexOf('// ---------------------------------------------------------------- forge'))
  assert.match(off, /width: size, height: size/)
  assert.match(off, /aria-label=\{title\}/)
  assert.doesNotMatch(off, /aria-live|role="status"|role=\{'status'\}/)
  assert.match(k, /if \(!shown\) return <KrakieOff/)
  assert.match(k, /presence="status"/, 'KrakieStatus garde son role="status" et son texte ; seule l\'image se replie')
  const css = src('styles.css')
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.krakie-off \{ animation: none/)
  const dock = src('assistant-global/dock.css')
  assert.match(dock, /\.ag-fab\.off \{ width: 56px; height: 56px/)
  assert.match(dock, /prefers-reduced-motion: reduce\) \{ \.ag-fab\.off \{ animation: none/)
})

test('rôles posés : post-it exemptés, visite, dialogue, retour d\'état, état vide, bouton d\'accès', () => {
  assert.doesNotMatch(src('shell/Logo.tsx'), /presence="brand"/)
  assert.match(src('screens/workshop/common.tsx'), /presence = 'note' \}/, 'avatar de Krakie sur les post-it et messages : exempté par défaut')
  assert.match(src('screens/workshop/common.tsx'), /<Avatar key=\{i\} who=\{p\} size=\{22\} presence="decor" \/>/, 'liste des participants : soumise à la règle')
  assert.match(src('screens/workshop/Krakie.tsx'), /data-testid="kk-row"><Avatar who=\{\{ kind: 'krakie' \}\} presence="decor" \/>/, '« Dans la salle » : soumise à la règle')
  assert.match(src('screens/workshop/Board.tsx'), /size=\{13\} float=\{false\} animated=\{false\} presence="note"/, 'signature des post-it : exemptée')
  assert.doesNotMatch(src('screens/workshop/Board.tsx'), /offIcon="robot"/, 'signature : plus d\'icône robot à la place de Krakie')
  assert.match(src('tour/Overlay.tsx'), /presence="modal"/)
  assert.match(src('tour/Overlay.tsx'), /krakie-fab'\) \? 'decor' : 'modal'/, 'étape du bouton de Krakie : la bulle cède la place')
  assert.match(src('screens/queries/akinator/Akinator.tsx'), /presence="dialog"/)
  assert.match(src('kit/index.tsx'), /size=\{72\} presence="empty"/)
  assert.match(src('ui.tsx'), /size=\{64\} presence="empty"/)
  assert.match(src('screens/Dashboard.tsx'), /presence="guide"/)
  const dock = src('assistant-global/AssistantDock.tsx')
  assert.match(dock, /useKrakiePresence\('launcher', !ui\.open && !mobile\)/)
  assert.match(dock, /presence="launcher" offIcon="comments"/)
  assert.match(dock, /data-testid="krakie-fab-off"[^>]*aria-label=\{t\('ag\.open\.label'\)\}|aria-label=\{t\('ag\.open\.label'\)\}[^>]*data-testid="krakie-fab-off"|krakie-fab-off[\s\S]{0,200}aria-label=\{t\('ag\.open\.label'\)\}/)
})

test('plus aucune image de Krakie en dur : tout passe par <Krakie> (donc par la règle)', () => {
  const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
  const root = new URL('../src/', import.meta.url).pathname
  const bad = walk(root).filter(p => /\.tsx$/.test(p)).filter(p => /<img[^>]*src="\/krakie\//.test(readFileSync(p, 'utf8')))
  assert.deepEqual(bad, [])
  // chaque <Krakie …> porte un rôle explicite (sauf le composant lui-même)
  const missing = walk(root).filter(p => /\.tsx$/.test(p)).flatMap(p => {
    const s = readFileSync(p, 'utf8'); return [...s.matchAll(/<Krakie\s[^>]*?\/>/g)].filter(m => !/presence=/.test(m[0])).map(m => p.slice(root.length) + ' : ' + m[0])
  })
  assert.deepEqual(missing, [])
})

test('logo : sans Krakie quand le drapeau est allumé (mot-symbole, monogramme dans la même boîte), inchangé sinon', () => {
  const l = src('shell/Logo.tsx')
  assert.match(l, /useKrakieUniqueEnabled\(\)/)
  assert.match(l, /\{!unique && <span className="logo-mark"[^>]*><Krakie /, 'drapeau éteint : la tête de Krakie, comme avant')
  assert.match(l, /unique && variant === 'mark' && <span className="logo-mark logo-mono"/, 'barre repliée et en-tête mobile : monogramme à la place de la tête')
  assert.match(l, /variant === 'full' && <span className="logo-word">/)
  const css = src('shell/shell.css')
  assert.match(css, /\.logo-strut \{ width: 0; margin-right: -8px; \}/, 'même hauteur que la tête : la barre latérale ne bouge pas')
  assert.match(css, /\.topbar \.logo-mono \.o \{ color: var\(--ink\); \}/, 'monogramme lisible sur l\'en-tête clair')
})

test('visite : la dernière étape ne dit plus « Krakie est partout » quand le drapeau est allumé', () => {
  const fr = JSON.parse(readFileSync(new URL('../src/i18n/fr.json', import.meta.url), 'utf8'))
  const en = JSON.parse(readFileSync(new URL('../src/i18n/en.json', import.meta.url), 'utf8'))
  assert.equal(fr['tour.s.fab.t.unique'], "Krakie t'attend ici"); assert.equal(en['tour.s.fab.t.unique'], 'Krakie waits for you here')
  assert.match(src('tour/steps.ts'), /krakieUnique \? \{ title: t\('tour\.s\.fab\.t\.unique'\) \}/)
  assert.match(src('tour/TourHost.tsx'), /buildSteps\(t, krakieUnique\)/)
})
