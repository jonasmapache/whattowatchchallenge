import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, extname, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { exec } from 'node:child_process'
import * as db from './lib/db.mjs'
import * as v from './lib/views.mjs'
import * as tmdb from './lib/tmdb.mjs'
import { profileName, reviewUrl } from './lib/letterboxd.mjs'
import { setToday, today, weekCount, yearOf } from './lib/time.mjs'
import { readTable } from './lib/import.mjs'
import { fillDemo, DEMO_DAY } from './lib/demo.mjs'
import { firstCode, backup } from './lib/hosting.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const DEMO = process.argv.includes('--demo')
// Ohne --local, --open oder --demo gelten die sicheren Regeln für das Netz, egal über welche Datei die Seite startet.
// Der Datenordner liegt dann neben dem App-Ordner, weil Plesk den App-Ordner beim Vorbereiten leert.
const HOSTED = !['--local', '--open', '--demo'].some(x => process.argv.includes(x))
const DATA = process.env.WTW_DATA || join(ROOT, '..', HOSTED ? 'wtw-data' : 'data')
const PORT = +(process.env.PORT || (DEMO ? 2028 : 2027)), HOST = process.env.HOST || '127.0.0.1'
const SECURE = process.env.WTW_HTTPS ? process.env.WTW_HTTPS === '1' : HOSTED
// Im Netz bleibt die Seite geschlossen, bis unter Verwaltung ein Impressum steht.
const closed = () => HOSTED && !db.setting('imprint')
if (DEMO) setToday(process.env.WTW_TODAY || DEMO_DAY)
else if (process.env.WTW_TODAY) setToday(process.env.WTW_TODAY)
db.open(join(DATA, DEMO ? 'demo.db' : 'wtw.db'))
if (DEMO) fillDemo()
if (HOSTED) { firstCode(DATA); backup(DATA); setInterval(backup, 36e5, DATA).unref() }
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }
const HEAD = { 'content-security-policy': "default-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' }

const cookies = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)] }))
const cookie = (k, val, age) => `${k}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${SECURE ? '; Secure' : ''}`
const SID = DEMO ? 'wtwdemo' : 'wtw'
async function body(req, max) {
  const parts = []; let size = 0
  for await (const x of req) { parts.push(x); if ((size += x.length) > max) throw Object.assign(new Error('zu groß'), { code: 413 }) }
  return Object.fromEntries(new URLSearchParams(Buffer.concat(parts).toString('utf8')))
}
const safeTo = to => /^\/(?![\/\\])[\w\-\/#%.]*$/.test(to || '') ? to : '/'

// Bremse gegen Passwortraten: 8 Fehlversuche pro Name in 10 Minuten
const fails = new Map()
const tooMany = k => { const f = (fails.get(k) || []).filter(x => x > Date.now() - 6e5); f.length ? fails.set(k, f) : fails.delete(k); return f.length >= 8 }
const fail = k => fails.set(k, [...(fails.get(k) || []), Date.now()])

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path; try { path = decodeURIComponent(url.pathname) } catch { path = '/404' }
  const send = (s, code = 200, h = {}) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...HEAD, ...(closed() && { 'x-robots-tag': 'noindex, nofollow' }), ...h }); res.end(req.method === 'HEAD' ? undefined : s) }
  const go = (to, h = {}) => { res.writeHead(303, { location: encodeURI(decodeURI(to)), ...h }); res.end() }
  const jar = cookies(req)
  const lang = ['de', 'en'].includes(jar.lang) ? jar.lang : /^\s*(de|$)/i.test(req.headers['accept-language'] || '') ? 'de' : 'en'
  let c = v.context({ lang, path, demo: DEMO })
  try {
    let m
    if ((m = path.match(/^\/static\/((?:fonts\/)?[\w-]+\.\w+)$/))) {
      const f = await readFile(join(ROOT, 'public', m[1])).catch(() => null)
      return f ? send(f, 200, { 'content-type': TYPES[extname(m[1])] || 'application/octet-stream', 'cache-control': m[1].startsWith('fonts') ? 'max-age=604800' : 'no-cache' }) : send('', 404)
    }
    if ((m = path.match(/^\/img\/(w185|w342|w500|w1280)\/([\w-]+\.(jpg|png|webp))$/))) {
      try { const s = await tmdb.image(join(DATA, 'bilder'), m[1], m[2]); res.writeHead(200, { 'content-type': TYPES['.' + m[3]], 'cache-control': 'public, max-age=2592000', ...HEAD }); return s.pipe(res) } catch { return send('', 404) }
    }
    c.user = db.sessionUser(jar[SID])
    if (closed() && !c.user && ['GET', 'HEAD'].includes(req.method) && !/^\/(login|register|privacy|lang\/(de|en))$/.test(path)) return go(path === '/' ? '/login' : '/login?to=' + safeTo(path))
    const say = (msg, extra = {}) => ({ ...c, msg, ...extra }), bad = (k, x, form) => say(c.t(k, { x }), { bad: true, form })
    const visible = e => e && (e.live || c.user?.is_admin), at = w => `/${w.year}/week/${w.num}`
    const ok = url.searchParams.has('ok') ? say(c.t('saved')) : c

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (path === '/') return send(v.home(c))
      if (path === '/year') return go('/' + db.currentYear())
      if ((m = path.match(/^\/week\/(\d+)$/))) return go(`/${db.currentYear()}/week/${m[1]}`)
      if ((m = path.match(/^\/(\d{4})\/?$/))) { const e = db.edition(+m[1]); if (visible(e)) return send(v.year(c, e)) }
      if (path === '/vote') return send(v.vote(ok))
      if (path === '/people') return send(v.people(c))
      if (path === '/imprint' && db.setting('imprint')) return send(v.imprint(c))
      if (path === '/privacy') return send(v.privacy(c))
      if (path === '/login') return c.user ? go('/') : send(v.login(c, safeTo(url.searchParams.get('to'))))
      if (path === '/register') return c.user ? go('/') : send(v.register(c))
      if (path === '/account') return c.user ? send(v.account(ok)) : go('/login?to=/account')
      if ((m = path.match(/^\/lang\/(de|en)$/))) return go(safeTo(url.searchParams.get('to')), { 'set-cookie': cookie('lang', m[1], 31536000) })
      if ((m = path.match(/^\/(\d{4})\/week\/(\d{1,2})$/))) { const w = visible(db.edition(+m[1])) && db.week(m[1] * 100 + +m[2]); if (w) return send(v.week(ok, w)) }
      if ((m = path.match(/^\/film\/(\d+)$/))) {
        const f = db.film(+m[1])
        if (f?.title_de && visible(db.edition(yearOf(f.week)))) { const w = db.week(f.week); return w.film?.id === f.id ? go(at(w)) : send(v.film(c, f, w)) }
      }
      if ((m = path.match(/^\/people\/(.+)$/))) { const u = db.get('SELECT * FROM users WHERE name=?', m[1]); if (u) return send(v.person(c, u)) }
      if (path.startsWith('/admin')) {
        if (!c.user) return go('/login?to=/admin')
        if (c.user.is_admin) {
          if (path === '/admin') return send(v.admin(ok))
          if (path === '/admin/status') return send(JSON.stringify({ text: v.syncText(), running: tmdb.status.running }), 200, { 'content-type': 'application/json' })
          if ((m = path.match(/^\/admin\/(\d{4})$/))) { const e = db.edition(+m[1]); if (e) return send(v.adminYear(ok, e)) }
          if ((m = path.match(/^\/admin\/(\d{4})\/week\/(\d{1,2})$/))) { const w = db.week(m[1] * 100 + +m[2]); if (w) return send(v.adminWeek(ok, w)) }
        }
      }
      return send(v.error(c, c.t('notFound')), 404)
    }
    if (req.method !== 'POST') return send('', 405)

    // Formulare nur von der eigenen Seite annehmen
    const origin = req.headers.origin
    if (origin ? (() => { try { return new URL(origin).host !== req.headers.host } catch { return true } })() : req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return send('', 403)
    const b = await body(req, c.user?.is_admin ? 1e6 : 2e4)

    if (path === '/login') {
      const k = String(b.name || '').trim().toLowerCase()
      if (tooMany(k)) return send(v.login(bad('e_slow', '', b), safeTo(b.to)), 429)
      const u = db.get('SELECT * FROM users WHERE name=?', k)
      if (!u || !db.checkPw(b.password || '', u.pw)) { fail(k); return send(v.login(bad('e_login', '', b), safeTo(b.to)), 401) }
      return go(safeTo(b.to), { 'set-cookie': cookie(SID, db.newSession(u.id), 60 * 86400) })
    }
    if (path === '/register') {
      const name = (b.name || '').trim().replace(/\s+/g, ' '), lb = profileName(b.letterboxd)
      const err = k => send(v.register(bad(k, '', b)), 400)
      if (db.setting('code') && (b.code || '').trim() !== db.setting('code')) return err('e_code')
      if (!/^[\p{L}\p{N}][\p{L}\p{N} .\-]{1,23}$/u.test(name)) return err('e_name')
      if (!lb) return err('e_lb')
      if ((b.password || '').length < 8) return err('e_pw')
      if (db.get('SELECT 1 x FROM users WHERE name=? OR letterboxd=?', name, lb)) return err('e_taken')
      // Das erste Konto verwaltet die Seite.
      const first = !db.get('SELECT 1 x FROM users')
      const { lastInsertRowid } = db.run('INSERT INTO users(name,pw,letterboxd,is_admin,created) VALUES(?,?,?,?,?)', name, db.hashPw(b.password), lb, first ? 1 : 0, today())
      return go(first ? '/admin' : '/vote', { 'set-cookie': cookie(SID, db.newSession(Number(lastInsertRowid)), 60 * 86400) })
    }
    if (path === '/logout') { db.endSession(jar[SID]); return go('/', { 'set-cookie': cookie(SID, '', 0) }) }
    if (!c.user) return go('/login')

    if (path === '/vote') {
      const w = db.week(+b.week)
      if (!w || w.phase !== 'open' || !w.ready || !['A', 'B', 'C'].includes(b.slot)) return send(v.vote(bad('e_closed')), 409)
      db.run('INSERT INTO votes VALUES(?,?,?) ON CONFLICT(user_id,week) DO UPDATE SET slot=excluded.slot', c.user.id, w.n, b.slot)
      if (req.headers['x-part']) return send(JSON.stringify({ html: v.ballotPart(w.n, c), m: w.m, count: v.voteStatus(c, w.m) }), 200, { 'content-type': 'application/json' })
      return go('/vote#w' + w.n)
    }
    if (path === '/review') {
      const w = db.week(+b.week)
      if (!w?.film || !w.started || !db.edition(w.year).live) return send(v.error(c, c.t('notFound')), 404)
      if (b.delete) { db.run('DELETE FROM reviews WHERE user_id=? AND film_id=?', c.user.id, w.film.id); return go(at(w)) }
      const r = await reviewUrl(b.url, c.user.letterboxd)
      if (r.error) return send(v.week(bad('e_' + r.error, c.user.letterboxd, b), w), 400)
      // Link zu einem anderen Film der Liste: wohl verwechselt
      const other = r.slug && r.slug !== w.film.slug && db.get('SELECT 1 x FROM films WHERE slug=?', r.slug)
      if (other) return send(v.week(bad('e_film', '', b), w), 400)
      const rating = [.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].includes(+b.rating) ? +b.rating : null
      db.run('INSERT INTO reviews(user_id,film_id,url,rating,quote,created) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,film_id) DO UPDATE SET url=excluded.url, rating=excluded.rating, quote=excluded.quote',
        c.user.id, w.film.id, r.url, rating, (b.quote || '').trim().slice(0, 280) || null, today())
      return go(at(w) + '?ok#review')
    }
    if (path === '/account/delete') {
      if (!db.checkPw(b.current || '', c.user.pw)) return send(v.account(bad('e_login')), 400)
      if (c.user.is_admin && db.get('SELECT count(*) n FROM users WHERE is_admin=1').n < 2) return send(v.account(bad('e_lastAdmin')), 409)
      db.run('DELETE FROM users WHERE id=?', c.user.id)
      return go('/', { 'set-cookie': cookie(SID, '', 0) })
    }
    if (path === '/account') {
      const lb = profileName(b.letterboxd)
      if (!db.checkPw(b.current || '', c.user.pw)) return send(v.account(bad('e_login')), 400)
      if (!lb) return send(v.account(bad('e_lb')), 400)
      if (b.password && b.password.length < 8) return send(v.account(bad('e_pw')), 400)
      if (db.get('SELECT 1 x FROM users WHERE letterboxd=? AND id<>?', lb, c.user.id)) return send(v.account(bad('e_taken')), 400)
      db.run('UPDATE users SET letterboxd=? WHERE id=?', lb, c.user.id)
      const h = {}
      if (b.password) { db.run('UPDATE users SET pw=? WHERE id=?', db.hashPw(b.password), c.user.id); db.run('DELETE FROM sessions WHERE user_id=?', c.user.id); h['set-cookie'] = cookie(SID, db.newSession(c.user.id), 60 * 86400) }
      return go('/account?ok', h)
    }

    if (!path.startsWith('/admin') || !c.user.is_admin) return send(v.error(c, c.t('notFound')), 404)
    if (path === '/admin/key') { db.setTmdbKey((b.key || '').trim()); tmdb.syncAll(); return go('/admin') }
    if (path === '/admin/sync') { tmdb.syncAll(!!b.force); return go('/admin') }
    if (path === '/admin/imprint') { db.setSetting('imprint', (b.imprint || '').trim().slice(0, 1000)); db.setSetting('contact', (b.contact || '').trim().slice(0, 200)); return go('/admin?ok') }
    if (path === '/admin/code') { db.setSetting('code', (b.code || '').trim()); return go('/admin?ok') }
    if (path === '/admin/year') {
      const y = +b.year
      if (!Number.isInteger(y) || y < 2000 || y > 2099) return send(v.admin(say('Bitte ein Jahr zwischen 2000 und 2099 eingeben.', { bad: true })), 400)
      if (!db.edition(y)) { if (db.hasPlan(y)) { db.addPlan(y); db.addReviews(y); if (db.tmdbKey()) tmdb.syncAll() } else db.addEdition(y) }
      return go('/admin/' + y)
    }
    if ((m = path.match(/^\/admin\/(\d{4})\/(live|delete|import|months)$/)) && db.edition(+m[1])) {
      const y = +m[1], e = db.edition(y), draft = !e.live && !db.used(y)
      if (m[2] === 'live') db.run('UPDATE editions SET live=? WHERE year=?', b.live === '1' ? 1 : 0, y)
      if (m[2] === 'delete') { if (draft) db.removeEdition(y); return go('/admin') }
      if (m[2] === 'import') {
        if (!draft) return send(v.adminYear(say('Füllen geht nur im Entwurf und ohne Stimmen oder Reviews.', { bad: true }), e), 409)
        const t = readTable(b.table || '', y, weekCount(y))
        if (t.error) return send(v.adminYear(say(t.error, { bad: true, form: b }), e), 400)
        db.fillEdition(y, t.plan)
        if (db.tmdbKey()) tmdb.syncAll()
        return send(v.adminYear(say([`${t.plan.length} Wochen übernommen.`, ...t.notes].join(' ') + (t.notes.length ? '.' : '')), e))
      }
      if (m[2] === 'months') for (let i = 1; i <= 12; i++) if (Object.hasOwn(b, 'vote' + i)) {
        const de = (b['de' + i] || '').trim(), mode = ['auto', 'open', 'closed', 'later'].includes(b['vote' + i]) ? b['vote' + i] : 'auto'
        db.run('UPDATE months SET title_de=?, title_en=?, vote=? WHERE m=?', de, (b['en' + i] || '').trim() || de, mode, y * 100 + i)
      }
      return go(`/admin/${y}?ok`)
    }
    if (path === '/admin/user') {
      const u = db.get('SELECT * FROM users WHERE id=?', +b.id)
      if (!u) return go('/admin')
      if (b.do === 'reset') { const pw = randomBytes(6).toString('base64url'); db.run('UPDATE users SET pw=? WHERE id=?', db.hashPw(pw), u.id); if (u.id !== c.user.id) db.run('DELETE FROM sessions WHERE user_id=?', u.id); return send(v.admin(say(`Neues Passwort für ${u.name}: ${pw}`))) }
      if (u.id !== c.user.id && b.do === 'admin') db.run('UPDATE users SET is_admin=1-is_admin WHERE id=?', u.id)
      if (u.id !== c.user.id && b.do === 'delete') db.run('DELETE FROM users WHERE id=?', u.id)
      return go('/admin?ok')
    }
    if ((m = path.match(/^\/admin\/(\d{4})\/week\/(\d{1,2})\/(winner|title)$/)) && db.week(m[1] * 100 + +m[2])) {
      const n = m[1] * 100 + +m[2]
      if (m[3] === 'winner') {
        const old = db.week(n).film
        db.run('UPDATE weeks SET winner=? WHERE n=?', ['A', 'B', 'C'].includes(b.winner) ? b.winner : null, n)
        const now = db.week(n).film
        if (old && old.id !== now?.id && db.reviewsOfFilm(old.id).length) { db.run('UPDATE weeks SET winner=? WHERE n=?', old.slot, n); return send(v.adminWeek(say('Zu diesem Film gibt es schon Reviews, deshalb bleibt er der Gewinner.', { bad: true }), db.week(n)), 409) }
      } else if (b.de?.trim()) db.run('UPDATE weeks SET title_de=?, title_en=? WHERE n=?', b.de.trim(), b.en?.trim() || b.de.trim(), n)
      return go(`/admin/${m[1]}/week/${+m[2]}?ok`)
    }
    if ((m = path.match(/^\/admin\/film\/(\d+)$/))) {
      const f = db.film(+m[1]), id = +((b.tmdb || '').match(/(?:\/movie\/|^\s*)(\d+)/)?.[1] || 0)
      if (!f) return go('/admin')
      const err = s => send(v.adminWeek(say(s, { bad: true }), db.week(f.week)), 400)
      const swap = !f.title_de || b.swap
      if (!id) return err('Darin steckt keine TMDB-Nummer.')
      if (swap && db.reviewsOfFilm(f.id).length) return err('Zu diesem Film gibt es schon Reviews, er lässt sich nicht mehr austauschen.')
      let d; try { d = await tmdb.load(f.id, id, true) } catch (e) { return err(e.message === 'KEY' ? 'Zuerst einen gültigen TMDB-Schlüssel eintragen.' : 'TMDB kennt diesen Film nicht oder ist gerade nicht erreichbar.') }
      db.run('UPDATE films SET hook=? WHERE id=?', (b.hook || '').trim() || null, f.id)
      if (swap) { db.run('UPDATE films SET title_de=?, title_en=?, year=?, slug=NULL WHERE id=?', d.de.title, d.en.title, d.de.year, f.id); db.run('DELETE FROM votes WHERE week=?', f.week) }
      return go(`/admin/${yearOf(f.week)}/week/${f.week % 100}?ok`)
    }
    send(v.error(c, c.t('notFound')), 404)
  } catch (e) {
    if (!e.code || e.code !== 413) console.error(e)
    if (!res.headersSent) send('Fehler', e.code === 413 ? 413 : 500)
    else res.end()
  }
})
const browser = () => process.argv.includes('--open') && process.platform === 'win32' && exec(`start "" http://localhost:${PORT}`)
server.on('error', e => { if (e.code === 'EADDRINUSE') browser(); console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} ist schon belegt. Läuft die Seite vielleicht schon? http://localhost:${PORT}` : e); setTimeout(() => process.exit(1), 500) })
server.listen(PORT, HOST, () => { browser(); console.log(`\n  What to Watch Challenge läuft: http://localhost:${PORT}\n  Dieses Fenster offen lassen. Beenden mit Strg+C.\n`) })
if (db.tmdbKey()) tmdb.syncAll()
