// Seitenwechsel: das angeklickte Poster gleitet an seinen neuen Platz.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
document.addEventListener('click', e => {
  const a = e.target.closest('a[href]'), p = a?.querySelector('.poster')
  if (!p || still) return
  document.querySelectorAll('.poster[data-hero]').forEach(x => x.removeAttribute('data-hero'))
  p.setAttribute('data-hero', '')
})

// Filmstreifen: bei der aktuellen Woche beginnen, mit der Maus ziehen
const strip = document.querySelector('.strip')
if (strip) {
  const now = strip.querySelector('[data-now]')
  if (now) strip.scrollLeft = now.offsetLeft - strip.offsetLeft - Math.min(innerWidth * .06, 80)
  let x = null, from = 0, moved = false
  strip.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { x = e.clientX; from = strip.scrollLeft; moved = false } })
  addEventListener('pointermove', e => { if (x === null) return; const d = e.clientX - x; if (Math.abs(d) > 5) { moved = true; strip.classList.add('drag') } if (moved) strip.scrollLeft = from - d })
  addEventListener('pointerup', () => { x = null; strip.classList.remove('drag') })
  strip.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation() } moved = false }, true)
  strip.addEventListener('dragstart', e => e.preventDefault())
}

// Jahresseite: die Grundfarbe wandert mit dem Monat mit
const months = document.querySelectorAll('.month')
if (months.length) {
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return
    document.body.className = document.body.className.replace(/\bhue\d+\b/, 'hue' + e.target.dataset.m)
    document.querySelectorAll('.jump a').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + e.target.id))
  }), { rootMargin: '-45% 0px -50% 0px' })
  months.forEach(m => io.observe(m))
}

// Abstimmen ohne Neuladen
document.addEventListener('submit', async e => {
  const f = e.target.closest('.ballot'), b = e.submitter
  if (!f || !b) return
  e.preventDefault()
  const body = new URLSearchParams(new FormData(f)); body.set('slot', b.value)
  try {
    const r = await fetch('/vote', { method: 'POST', headers: { 'x-part': '1' }, body })
    if (!r.ok || r.redirected) return location.reload()
    const d = await r.json()
    f.outerHTML = d.html
    document.querySelector(`#${f.id} button[value="${b.value}"]`)?.focus({ preventScroll: true })
    const c = document.querySelector(`[data-month="${d.m}"]`); if (c) c.textContent = d.count
  } catch { location.reload() }
})

// Löschen braucht zwei Klicks
document.addEventListener('click', e => {
  const b = e.target.closest('[data-confirm]')
  if (b && !b.dataset.armed) { e.preventDefault(); b.dataset.armed = 1; b.textContent = b.dataset.confirm }
})

// Fortschritt beim Laden der Filmdaten
const sync = document.querySelector('[data-sync="1"]')
if (sync) {
  const id = setInterval(async () => {
    const d = await fetch('/admin/status').then(r => r.json()).catch(() => null)
    if (!d) return
    sync.textContent = d.text
    if (!d.running) { clearInterval(id); location.reload() }
  }, 1000)
}
