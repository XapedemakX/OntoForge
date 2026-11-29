/* Maquettes de l'atelier métier : simulation locale du « direct ».
   Rien ne sort de la page : pas de réseau, pas de ressource tierce. Les événements sont rejoués
   à partir d'un petit scénario (setTimeout), comme le ferait le flux de séance (Server-Sent Events, CONTRACTS §21).
   Paramètres d'URL : ?theme=dark|light, ?capture=1 (masque la bascule de thème). */
(function () {
  const q = new URLSearchParams(location.search)
  const root = document.documentElement
  const sys = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  root.dataset.theme = q.get('theme') || sys
  window.REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches

  addEventListener('DOMContentLoaded', () => {
    if (q.get('capture')) document.body.classList.add('capture')
    const sw = document.createElement('button')
    sw.className = 'btn sm theme-sw'
    sw.type = 'button'
    const label = () => { sw.textContent = root.dataset.theme === 'dark' ? 'Thème clair' : 'Thème sombre' }
    label()
    sw.onclick = () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; label() }
    document.body.appendChild(sw)
  })

  /* Minuteur : le serveur donne remaining_s ; ici on part d'une valeur et on recalcule à chaque seconde depuis l'heure de départ
     (pas d'accumulation de setInterval). Dépassement affiché en « +mm:ss ». */
  window.startTimer = function (el, remainingS, plannedS) {
    const t0 = Date.now()
    const clock = el.querySelector('.clock'), fg = el.querySelector('.ring .fg')
    const C = fg ? 2 * Math.PI * Number(fg.getAttribute('r')) : 0
    if (fg) fg.style.strokeDasharray = C
    const fmt = s => { const a = Math.abs(s), m = Math.floor(a / 60), r = Math.floor(a % 60); return (s < 0 ? '+' : '') + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0') }
    const tick = () => {
      const rem = remainingS - (Date.now() - t0) / 1000
      clock.textContent = fmt(Math.ceil(rem))
      el.classList.toggle('late', rem < 0)
      if (fg) fg.style.strokeDashoffset = C * (1 - Math.max(0, rem) / plannedS)
      el.setAttribute('aria-label', 'Temps restant ' + fmt(Math.ceil(rem)))
    }
    tick(); setInterval(tick, 1000)
  }

  window.toast = function (html, ms = 4200) {
    let box = document.querySelector('.toasts')
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box) }
    const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = html
    box.appendChild(t); setTimeout(() => t.remove(), ms)
  }

  window.bump = function (el, value) {
    if (value !== undefined) el.textContent = value
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump')
  }

  /* Rejoue un scénario : [[délai ms, fonction], …] */
  window.scenario = function (steps) { steps.forEach(([ms, fn]) => setTimeout(fn, ms)) }
})()
