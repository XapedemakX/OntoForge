/* Maquettes L58 : données de l'exemple automaint et petit moteur local (tableau, file, Krakie).
   Tout reste dans la page : pas de réseau, pas de ressource tierce. Le « direct » est simulé par scenario() (atelier.js).
   Prénoms seulement, données fictives. */
(function () {
  const KK = '../../../../frontend/public/krakie/'
  const $ = (s, r = document) => r.querySelector(s)
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  window.$ = $; window.esc = esc; window.KK = KK

  /* ——— personnes ——— */
  const PEOPLE = {
    Camille: { role: 'BA, tient la saisie', color: '#3d4f6b' },
    Sophie: { role: 'responsable atelier', color: '#0b6e6e' },
    Karim: { role: "chef d'équipe", color: '#8a5a00' },
    'Léa': { role: 'garanties', color: '#2c4f8f' },
    Marc: { role: 'planification', color: '#7a3e9d' },
    Nadia: { role: 'comptabilité', color: '#b42318' },
  }
  window.PEOPLE = PEOPLE
  window.avatar = (name, cls = '') => name === 'Krakie'
    ? `<span class="av kk ${cls}" title="Krakie, collègue virtuel"><img src="${KK}accueil.svg" alt=""></span>`
    : `<span class="av ${cls}" style="background:${PEOPLE[name].color}" title="${esc(name)}">${esc(name[0])}</span>`

  /* ——— natures de post-it : couleur + icône + mot ——— */
  const NAT = {
    chose: { label: 'chose', icon: 'fa-cube', help: 'ce que le métier suit et compte' },
    evenement: { label: 'événement', icon: 'fa-bolt', help: "ce qui s'est passé, au passé" },
    regle: { label: 'règle', icon: 'fa-scale-balanced', help: 'ce qui doit toujours être vrai' },
    question: { label: 'question', icon: 'fa-circle-question', help: 'ce que le système doit savoir dire' },
    irritant: { label: 'irritant', icon: 'fa-fire', help: 'ce qui coince aujourd’hui' },
  }
  window.NAT = NAT

  /* ——— le mur, phase 2 de l'atelier « Les ordres de réparation » ——— */
  const N = (id, nat, tx, by, extra = {}) => ({ id, nat, tx, by, dots: [], ...extra })
  window.BOARD = {
    groups: [
      { id: 'g1', title: 'Ordre de réparation', x: 1.4, y: 2.4, w: 36.5, term: { name: 'Ordre de réparation', st: 'defined', at: '10:38' },
        notes: [N('n1', 'chose', 'Ordre de réparation', 'Sophie', { dots: ['Sophie', 'Karim', 'Marc'] }), N('n2', 'chose', 'OR', 'Karim'),
          N('n3', 'chose', 'Bon de travaux', 'Karim'), N('n4', 'chose', 'Dossier atelier', 'Marc'),
          N('n5', 'question', 'Comment reconnaît-on un ordre ? Un numéro ?', 'Krakie', { ai: true, ok: 'Camille' })] },
      { id: 'g2', title: 'Véhicule', x: 50, y: 2.4, w: 24.4,
        notes: [N('n6', 'chose', 'Véhicule', 'Sophie', { dots: ['Sophie', 'Karim', 'Léa', 'Marc'] }), N('n7', 'chose', 'VIN', 'Léa'),
          N('n8', 'chose', 'Immatriculation', 'Marc', { dots: ['Karim'] }),
          N('n9', 'question', 'Un véhicule de prêt fait-il partie du parc ?', 'Krakie', { ai: true, ok: 'Camille' })] },
      { id: 'g4', title: 'Clôture', x: 1.4, y: 39, w: 36.5, conflict: true,
        notes: [N('n14', 'evenement', 'Ordre clôturé : le mécano a fini', 'Sophie', { flag: true }),
          N('n15', 'evenement', 'Clôture = facture réglée', 'Léa', { flag: true })] },
      { id: 'g3', title: 'Pièce', x: 50, y: 39, w: 24.4,
        notes: [N('n10', 'chose', 'Pièce', 'Karim'), N('n11', 'chose', 'Référence de pièce', 'Léa'),
          N('n12', 'irritant', 'Rupture : personne ne relance le fournisseur', 'Karim', { dots: ['Sophie', 'Léa'] }),
          N('n13', 'regle', 'Pièce sous garantie : jamais facturée', 'Léa')] },
    ],
    loose: [
      N('n16', 'irritant', 'On ressaisit tout dans le logiciel du garage', 'Marc', { x: 76.4, y: 2.4, dots: ['Léa'] }),
      N('n17', 'question', 'Qui valide la clôture ?', 'Marc', { x: 87.8, y: 2.4 }),
      N('n18', 'evenement', 'Véhicule restitué au client', 'Sophie', { x: 76.4, y: 21 }),
    ],
    tray: [N('p1', 'chose', 'Devis : le client l’accepte-t-il avant l’ordre ?', 'Krakie', { ai: true, pending: true })],
    links: [{ a: 'g1', b: 'g2', label: 'concerne', state: 'candidate' }],
  }

  /* ——— un post-it ——— */
  window.noteHTML = function (n, mode) {
    const nat = NAT[n.nat]
    const isKK = n.by === 'Krakie'
    let by = ''
    if (isKK) by = `<img src="${KK}accueil.svg" alt="">Krakie${n.ok && mode === 'ba' ? ' · accepté par ' + n.ok : ''}`
    else if (mode !== 'projection') by = esc(n.by)
    const dots = n.dots.length
      ? `<span class="dots" title="${mode === 'ba' ? 'Gommettes : ' + n.dots.join(', ') : n.dots.length + ' gommette(s)'}">${n.dots.slice(0, 4).map(d => `<i class="${mode === 'participant' && d === window.ME ? 'me' : ''}"></i>`).join('')}${n.dots.length}</span>` : ''
    const label = `Post-it ${nat.label} : ${n.tx}${isKK ? ', proposé par Krakie' : mode !== 'projection' ? ', par ' + n.by : ''}${n.dots.length ? ', ' + n.dots.length + ' gommette(s)' : ''}${n.pending ? ', en attente du scribe' : ''}`
    return `<div class="pi ${n.nat}${isKK ? ' kk' : ''}${n.pending ? ' pending' : ''}${n.x !== undefined && !n.pending ? ' loose' : ''}" data-id="${n.id}" tabindex="0" role="button" aria-label="${esc(label)}"
      ${n.x !== undefined && !n.pending ? `style="left:${n.x}%;top:${n.y}%"` : ''}>
      ${n.pending ? '<span class="waiting">en attente</span>' : ''}
      <span class="nt"><i class="fa-solid ${nat.icon}"></i>${nat.label}${isKK ? (n.ai ? ' · <span title="proposé avec IA">IA</span>' : '') : ''}</span>
      <span class="tx">${esc(n.tx)}</span>
      <span class="ft"><span class="by">${by}</span>${dots}</span>
      ${n.flag ? '<span class="flag" title="Désaccord : même mot, deux sens"><i class="fa-solid fa-not-equal"></i></span>' : ''}
    </div>`
  }

  /* ——— le tableau ——— */
  window.renderBoard = function (board, mode) {
    const B = window.BOARD
    const grp = g => {
      const n = g.notes.length
      let right = ''
      if (g.term) right = `<button class="termchip" type="button" data-prov="${g.id}" title="D'où vient ce terme ?"><i class="fa-solid fa-book-open"></i>${mode === 'projection' ? 'au glossaire' : 'Terme · ' + (g.term.st === 'validated' ? 'validé' : 'défini')}</button>`
      else if (g.conflict) right = mode === 'projection' ? '<span class="dischip"><i class="fa-solid fa-not-equal"></i>deux sens</span>' : `<a class="dischip" href="4-desaccords.html" title="Voir le désaccord"><i class="fa-solid fa-not-equal"></i>même mot, deux sens</a>`
      else if (mode === 'ba') right = `<button class="btn sm" type="button" data-toterm="${g.id}" title="Crée le terme « ${esc(g.title)} » au glossaire, avec ses ${n} post-it comme origine"><i class="fa-solid fa-book-open"></i>En faire un terme</button>`
      return `<section class="grp${g.term ? ' term' : ''}${g.conflict ? ' conflict' : ''}" data-g="${g.id}" style="left:${g.x}%;top:${g.y}%;width:${g.w}%" aria-label="Groupe ${esc(g.title)}">
        <div class="grp-hd"><h3>${esc(g.title)}</h3><span class="n">${n}</span><span class="grow"></span>${right}</div>
        <div class="grp-notes">${g.notes.map(x => noteHTML(x, mode)).join('')}</div></section>`
    }
    board.innerHTML = `<svg class="links" aria-hidden="true"></svg>
      ${B.groups.map(grp).join('')}
      ${B.loose.map(x => noteHTML(x, mode)).join('')}
      ${mode === 'projection' && !B.tray.length ? '' : `<div class="tray" aria-label="Arrivées en attente du scribe"><b><i class="fa-solid fa-inbox"></i>Arrivées · en attente du scribe</b>
        <div class="grp-notes" id="trayNotes">${B.tray.map(x => noteHTML(x, mode)).join('')}</div></div>`}`
    requestAnimationFrame(() => layoutLinks(board, mode))
    if (!board._ro) { board._ro = new ResizeObserver(() => layoutLinks(board, mode)); board._ro.observe(board) }
  }

  /* traits entre groupes : relation candidate, nommée par une question */
  function edge(r, cx, cy, tx, ty) {
    const dx = tx - cx, dy = ty - cy
    const sx = dx ? (r.width / 2) / Math.abs(dx) : Infinity, sy = dy ? (r.height / 2) / Math.abs(dy) : Infinity
    const s = Math.min(sx, sy)
    return [cx + dx * s, cy + dy * s]
  }
  window.layoutLinks = function (board, mode) {
    const svg = board.querySelector('svg.links'); if (!svg) return
    board.querySelectorAll('.lnk').forEach(e => e.remove())
    const br = board.getBoundingClientRect()
    let paths = ''
    for (const l of window.BOARD.links) {
      const A = board.querySelector(`[data-g="${l.a}"]`), Bq = board.querySelector(`[data-g="${l.b}"]`)
      if (!A || !Bq) continue
      const ra = A.getBoundingClientRect(), rb = Bq.getBoundingClientRect()
      const ax = ra.left + ra.width / 2 - br.left, ay = ra.top + ra.height / 2 - br.top
      const bx = rb.left + rb.width / 2 - br.left, by = rb.top + rb.height / 2 - br.top
      const [x1, y1] = edge(ra, ax, ay, bx, by), [x2, y2] = edge(rb, bx, by, ax, ay)
      paths += `<path class="${l.fresh ? 'draw fresh-l' : ''}" d="M${x1},${y1} L${x2},${y2}"/>`
      const lab = document.createElement('div'); lab.className = 'lnk'
      lab.style.left = (x1 + x2) / 2 + 'px'; lab.style.top = (y1 + y2) / 2 + 'px'
      if (mode === 'ba') lab.innerHTML = `<i class="fa-solid fa-link" style="color:var(--muted);font-size:10px"></i><em>${esc(l.label)}</em> ?<button class="btn sm" type="button" title="Relation candidate : l'ajouter au glossaire comme lien entendu" aria-label="Ajouter le lien « ${esc(l.label)} » au glossaire"><i class="fa-solid fa-book-open"></i></button>`
      else lab.innerHTML = `<em>${esc(l.label)}</em> ?`
      board.appendChild(lab)
    }
    svg.innerHTML = paths
  }

  window.findNote = function (id) {
    const B = window.BOARD
    for (const g of B.groups) { const i = g.notes.findIndex(n => n.id === id); if (i >= 0) return { list: g.notes, i, g } }
    for (const k of ['loose', 'tray']) { const i = B[k].findIndex(n => n.id === id); if (i >= 0) return { list: B[k], i, k } }
    return null
  }

  /* ——— glisser un post-it dans un groupe (poste du BA seulement) ——— */
  window.enableDrag = function (board, onDrop) {
    let drag = null
    board.addEventListener('pointerdown', e => {
      const el = e.target.closest('.pi'); if (!el || el.classList.contains('pending') || e.button) return
      drag = { el, x0: e.clientX, y0: e.clientY, on: false }
      el.setPointerCapture(e.pointerId)
    })
    board.addEventListener('pointermove', e => {
      if (!drag) return
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0
      if (!drag.on && Math.hypot(dx, dy) < 5) return
      if (!drag.on) {
        drag.on = true
        const r = drag.el.getBoundingClientRect(); drag.r = r
        drag.el.classList.add('dragging'); drag.el.style.position = 'fixed'; drag.el.style.left = r.left + 'px'; drag.el.style.top = r.top + 'px'; drag.el.style.margin = 0
      }
      drag.el.style.left = drag.r.left + dx + 'px'; drag.el.style.top = drag.r.top + dy + 'px'
      board.querySelectorAll('.grp').forEach(g => g.classList.remove('droptarget'))
      const under = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList && x.classList.contains('grp'))
      if (under) under.classList.add('droptarget')
    })
    const end = e => {
      if (!drag) return
      const d = drag; drag = null
      board.querySelectorAll('.grp').forEach(g => g.classList.remove('droptarget'))
      if (!d.on) return
      const under = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList && x.classList.contains('grp'))
      const br = board.getBoundingClientRect()
      onDrop(d.el.dataset.id, under ? under.dataset.g : null,
        { x: (e.clientX - br.left - 50) / br.width * 100, y: (e.clientY - br.top - 30) / br.height * 100 })
    }
    board.addEventListener('pointerup', end); board.addEventListener('pointercancel', end)
  }
  window.moveNote = function (id, gid, pos) {
    const f = findNote(id); if (!f) return
    const [n] = f.list.splice(f.i, 1)
    if (gid) { delete n.x; delete n.y; window.BOARD.groups.find(g => g.id === gid).notes.push(n) }
    else { n.x = Math.max(0, Math.min(90, pos.x)); n.y = Math.max(0, Math.min(70, pos.y)); window.BOARD.loose.push(n) }
    return n
  }

  /* ——— chrome de l'appli ——— */
  window.mountChrome = function ({ role = 'ba', view = 'tableau', phase = 2, timer = [14 * 60 + 32, 25 * 60], who = 'Camille' }) {
    const rail = document.createElement('nav'); rail.className = 'rail'; rail.setAttribute('aria-label', 'Menu de l’appli')
    rail.innerHTML = `<img src="${KK}accueil.svg" alt="OntoForge">
      <span class="ri"><i class="fa-solid fa-folder-open"></i></span><span class="ri"><i class="fa-solid fa-gauge-simple-high"></i></span>
      <span class="step">1</span><span class="ri on" title="Atelier métier"><i class="fa-solid fa-people-group"></i></span><span class="ri"><i class="fa-solid fa-sitemap"></i></span><span class="ri"><i class="fa-solid fa-list"></i></span>
      <span class="step">2</span><span class="ri"><i class="fa-solid fa-clipboard-check"></i></span><span class="ri"><i class="fa-solid fa-shield-halved"></i></span>
      <span class="step">3</span><span class="ri"><i class="fa-solid fa-diagram-project"></i></span>
      <span class="step">4</span><span class="ri"><i class="fa-solid fa-file-export"></i></span>
      <span class="grow"></span><span class="ri"><i class="fa-solid fa-gear"></i></span><span class="ri"><i class="fa-solid fa-angles-right"></i></span>`
    const col = document.createElement('div'); col.className = 'appcol'
    const faces = ['Sophie', 'Karim', 'Léa', 'Marc', 'Nadia'].map(n => avatar(n)).join('') + avatar('Krakie')
    const views = role === 'ba' ? `<span class="views" role="navigation" aria-label="Vue du mur">
        <a href="1-tableau-ba.html" ${view === 'tableau' ? 'aria-current="page"' : ''}><i class="fa-solid fa-note-sticky"></i>Tableau</a>
        <a href="3-frise.html" ${view === 'frise' ? 'aria-current="page"' : ''}><i class="fa-solid fa-timeline"></i>Frise</a>
        <a href="4-desaccords.html" ${view === 'desaccords' ? 'aria-current="page"' : ''}><i class="fa-solid fa-not-equal"></i>Désaccords <span class="count hot">3</span></a></span>` : ''
    const P = ['Cadrage', 'Glossaire', "Cas d'usage et questions", 'Choses et liens', 'Exemples', 'Règles', 'Priorités', 'Restitution']
    col.innerHTML = `<header class="apphead">
        <span class="crumb"><b>Maintenance parc</b> <span>/ Atelier métier</span></span><span class="grow"></span>
        ${role === 'participant' ? '<span class="chip contrib"><i class="fa-solid fa-hand-point-up"></i>Participant</span>' : ''}
        <button class="btn sm" type="button"><i class="fa-solid fa-user-group"></i>Partager</button>
        <span class="who"><i class="fa-solid fa-circle-user"></i>${esc(who)}</span>
      </header>
      <div class="wsbar">
        <div class="sess"><small>Maintenance parc · mode atelier</small><b>Les ordres de réparation · 2026-12-03</b></div>
        <span class="live">En direct · 5 participants + Krakie</span><span class="faces" aria-label="Participants">${faces}</span>
        <span class="grow"></span>
        <div class="timer" id="timer" role="timer"><svg class="ring" viewBox="0 0 30 30" aria-hidden="true"><circle class="bgc" cx="15" cy="15" r="12"/><circle class="fg" cx="15" cy="15" r="12"/></svg>
          <div><div class="clock">--:--</div><small>phase ${phase} · ${Math.round(timer[1] / 60)} min prévues</small></div></div>
        ${role === 'ba' ? '<button class="btn sm" type="button"><i class="fa-solid fa-pause"></i>Pause</button><span class="seat"><i class="fa-solid fa-pen"></i>Vous tenez la saisie</span>' : '<span class="seat" style="background:transparent;border:1px solid var(--side-line)"><i class="fa-solid fa-pen"></i>Camille tient la saisie</span>'}
        <a class="btn primary" href="5-projection.html" style="text-decoration:none"><i class="fa-solid fa-display"></i>${role === 'ba' ? 'Ouvrir la vue projetée' : 'Voir l’écran de la salle'}</a>
      </div>
      <nav class="phases" aria-label="Phases de l'atelier">
        ${P.map((p, i) => `<button type="button" class="${i + 1 < phase ? 'done' : ''}" ${i + 1 === phase ? 'aria-current="step"' : ''}><span class="n">${i + 1 < phase ? '' : '<span>' + (i + 1) + '</span>'}</span>${p}</button>`).join('')}
        <div class="grow"></div>${views}
      </nav>`
    document.body.classList.add('app')
    const main = document.querySelector('main')
    document.body.prepend(rail); rail.after(col); col.appendChild(main)
    startTimer(document.getElementById('timer'), timer[0], timer[1])
  }

  /* ——— file « à décider » : humains et Krakie au même endroit ——— */
  window.kbadge = it => it.by !== 'Krakie' ? '' : it.ai
    ? `<span class="kb ia" title="Proposé avec le modèle de langue choisi par le BA"><i class="fa-solid fa-wand-magic-sparkles"></i>avec IA</span>`
    : `<span class="kb calc" title="Calculé sur les objets de la séance, sans modèle de langue"><i class="fa-solid fa-calculator"></i>sans IA</span>`
  window.queueItemHTML = function (it) {
    const nat = it.nat ? `<span class="sw ${it.nat}" title="${NAT[it.nat].label}"></span>` : ''
    return `<li class="qi${it.by === 'Krakie' ? ' kk' + (it.ai ? ' ia' : '') : ''}${it.fresh ? ' anim-in fresh' : ''}" data-q="${it.id}">
      <div class="who">${avatar(it.by)}<b>${esc(it.by)}</b>${kbadge(it)}<span class="k">· ${esc(it.kind)}</span><span class="grow"></span><span>${esc(it.when || 'à l’instant')}</span></div>
      <div class="what">${nat}<span>${it.html || esc(it.tx)}</span></div>
      ${it.det ? `<div class="det">${it.det}</div>` : ''}
      <div class="acts">${(it.acts || ['Accepter', 'Rejeter']).map((a, i) => `<button class="btn sm ${i === 0 ? 'ok' : a === 'Rejeter' || a === 'Ignorer' ? 'no' : ''}" type="button" data-act="${i === 0 ? 'ok' : a === 'Rejeter' || a === 'Ignorer' ? 'no' : 'other'}">${i === 0 ? '<i class="fa-solid fa-check"></i>' : a === 'Rejeter' || a === 'Ignorer' ? '<i class="fa-solid fa-xmark"></i>' : ''}${a}</button>`).join('')}</div>
    </li>`
  }

  /* ——— Krakie : volume ——— */
  window.VOLUME = {
    silencieux: { icon: 'fa-volume-xmark', label: 'Silencieux', desc: 'Krakie ne dit rien tant que vous ne lui demandez pas son avis. Rien sur l’écran projeté.' },
    discret: { icon: 'fa-volume-low', label: 'Discret', desc: 'Ses idées arrivent dans votre file, sur votre poste seulement. Rien sur l’écran projeté.' },
    actif: { icon: 'fa-volume-high', label: 'Actif', desc: 'Il parle aussi à la salle : avatar et bulles sur l’écran projeté, post-it visibles des participants.' },
  }
})()
