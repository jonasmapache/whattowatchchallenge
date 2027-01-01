// Prüft Letterboxd-Namen und Review-Links.
export const profileName = s => {
  const m = String(s || '').trim().match(/^(?:(?:https?:\/\/)?(?:www\.)?letterboxd\.com\/|@)?([A-Za-z0-9_]{2,15})\/?$/i)
  return m ? m[1] : null
}
const full = (s, name) => {
  let u; try { u = new URL(s) } catch { return { error: 'url' } }
  if (!/^(www\.)?letterboxd\.com$/i.test(u.hostname)) return { error: 'url' }
  const m = u.pathname.match(/^\/([A-Za-z0-9_]+)\/film\/([a-z0-9-]+)(?:\/(\d+))?\/?$/i)
  if (!m) return { error: 'url' }
  if (m[1].toLowerCase() !== name.toLowerCase()) return { error: 'owner' }
  return { slug: m[2].toLowerCase(), url: `https://letterboxd.com/${m[1]}/film/${m[2]}/${m[3] ? m[3] + '/' : ''}` }
}
export async function reviewUrl(raw, name) {
  let s = String(raw || '').trim()
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s
  // Kurzlinks aus der App: nur der Zieladresse folgen, nichts laden.
  const short = s.match(/^https?:\/\/boxd\.it\/([A-Za-z0-9]+)\/?$/i)
  if (!short) return full(s, name)
  const url = 'https://boxd.it/' + short[1]
  try {
    const r = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(6000) })
    const to = r.headers.get('location')
    if (to) return full(new URL(to, url).href, name)
  } catch {}
  return { url }
}
