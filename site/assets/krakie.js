// Krakie, very limited: a bubble with a few fixed questions and pre-written answers (from #kk-data, built by _src/build.mjs).
// No model call, no free text input, nothing collected or stored.
(function () {
  var data = document.getElementById('kk-data')
  if (!data) return
  var T = JSON.parse(data.textContent)
  var img = T.img

  function el(tag, attrs, html) {
    var n = document.createElement(tag)
    for (var k in attrs) n.setAttribute(k, attrs[k])
    if (html != null) n.innerHTML = html
    return n
  }
  function text(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML }

  var box = el('div', { class: 'kk' })
  var panel = el('div', { class: 'kk-panel', id: 'kk-panel', role: 'region', 'aria-label': T.title, hidden: '' })
  var head = el('div', { class: 'kk-head' })
  head.appendChild(el('img', { src: img + 'accueil.svg', alt: '', width: '48', height: '48' }))
  head.appendChild(el('p', {}, '<strong>' + text(T.title) + '</strong><br>' + text(T.hello)))
  var closeBtn = el('button', { type: 'button', class: 'icon-btn kk-close', 'aria-label': T.close }, '×')
  head.appendChild(closeBtn)
  panel.appendChild(head)

  var list = el('ul', { class: 'kk-qs' })
  // live region rendered (empty) from the start so screen readers announce each answer
  var answer = el('div', { class: 'kk-answer', id: 'kk-answer', 'aria-live': 'polite', 'aria-atomic': 'true' })
  var toggle = el('button', { type: 'button', class: 'kk-toggle', 'aria-expanded': 'false', 'aria-controls': 'kk-panel', 'aria-label': T.title + ' : ' + T.open })
  var kkImg = el('img', { src: img + 'accueil.svg', alt: '', width: '40', height: '40' })
  var faces = ['contente.svg', 'reflechit.svg', 'loupe.svg', 'contente.svg', 'lit.svg']
  var buttons = []
  T.qa.forEach(function (item, i) {
    var li = el('li')
    // q and a are pre-escaped by the build (French no-break spaces as entities)
    var b = el('button', { type: 'button', 'aria-pressed': 'false', 'aria-controls': 'kk-answer' }, item.q)
    b.addEventListener('click', function () {
      buttons.forEach(function (o) { o.setAttribute('aria-pressed', 'false') })
      b.setAttribute('aria-pressed', 'true')
      answer.innerHTML = ''
      answer.appendChild(el('p', {}, item.a))
      var a = el('a', { href: item.href }); a.textContent = item.label + ' →'
      answer.appendChild(a)
      kkImg.src = img + faces[i % faces.length]
      var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches
      answer.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
    })
    buttons.push(b); li.appendChild(b); list.appendChild(li)
  })
  panel.appendChild(list)
  panel.appendChild(answer)
  panel.appendChild(el('p', { class: 'kk-note' }, text(T.note)))
  toggle.appendChild(kkImg)
  toggle.appendChild(el('span', {}, text(T.open)))

  function setOpen(open) {
    panel.hidden = !open
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false')
    if (open) buttons[0].focus(); else toggle.focus()
  }
  toggle.addEventListener('click', function () { setOpen(panel.hidden) })
  closeBtn.addEventListener('click', function () { setOpen(false) })
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false) })

  box.appendChild(panel)
  box.appendChild(toggle)
  document.body.appendChild(box)
})()
