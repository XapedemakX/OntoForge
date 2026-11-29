// Theme toggle, mobile menu, header border on scroll. No dependency, no network call.
(function () {
  var root = document.documentElement
  var themeBtn = document.getElementById('theme-btn')
  function setPressed() {
    if (themeBtn) themeBtn.setAttribute('aria-pressed', root.getAttribute('data-theme') === 'dark' ? 'true' : 'false')
  }
  setPressed()
  if (themeBtn) themeBtn.addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'
    root.setAttribute('data-theme', next)
    try { localStorage.setItem('of-site-theme', next) } catch (e) {}
    setPressed()
  })

  var menuBtn = document.getElementById('menu-btn')
  var nav = document.getElementById('nav')
  if (menuBtn && nav) {
    menuBtn.addEventListener('click', function () {
      var open = nav.classList.toggle('open')
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false')
    })
    document.addEventListener('click', function (e) {
      if (nav.classList.contains('open') && !nav.contains(e.target) && !menuBtn.contains(e.target)) {
        nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false')
      }
    })
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) {
        nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.focus()
      }
    })
  }

  var top = document.querySelector('.top')
  function onScroll() { if (top) top.classList.toggle('scrolled', window.scrollY > 8) }
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})()
