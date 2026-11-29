// Applies the theme before first paint: stored choice, else system preference. Only the theme choice is stored.
(function () {
  var t = null
  try { t = localStorage.getItem('of-site-theme') } catch (e) {}
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.setAttribute('data-theme', t)
})()
