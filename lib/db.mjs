import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { weekStart, weekEnd, yearStart, weekCount, yearOf, num, addDays, today } from './time.mjs'

let db, keyFile = ''
const cache = new Map()
const q = sql => { let s = cache.get(sql); if (!s) cache.set(sql, s = db.prepare(sql)); return s }
export const all = (sql, ...a) => q(sql).all(...a)
export const get = (sql, ...a) => q(sql).get(...a)
export const run = (sql, ...a) => q(sql).run(...a)

export function open(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  keyFile = join(dirname(file), 'tmdb-schluessel.txt')
  cache.clear()
  db = new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pw TEXT NOT NULL,
    letterboxd TEXT NOT NULL UNIQUE COLLATE NOCASE, is_admin INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS editions(year INTEGER PRIMARY KEY, live INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS months(m INTEGER PRIMARY KEY, title_de TEXT NOT NULL, title_en TEXT NOT NULL, vote TEXT NOT NULL DEFAULT 'auto');
  CREATE TABLE IF NOT EXISTS weeks(n INTEGER PRIMARY KEY, m INTEGER NOT NULL REFERENCES months, title_de TEXT NOT NULL, title_en TEXT NOT NULL, winner TEXT);
  CREATE TABLE IF NOT EXISTS films(id INTEGER PRIMARY KEY, week INTEGER NOT NULL REFERENCES weeks, slot TEXT NOT NULL,
    title_de TEXT, title_en TEXT, year INTEGER, hook TEXT, tmdb_id INTEGER, slug TEXT, sure INTEGER NOT NULL DEFAULT 0, de TEXT, en TEXT, UNIQUE(week, slot));
  CREATE TABLE IF NOT EXISTS votes(user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, week INTEGER NOT NULL REFERENCES weeks, slot TEXT NOT NULL, PRIMARY KEY(user_id, week));
  CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, film_id INTEGER NOT NULL REFERENCES films,
    url TEXT NOT NULL, rating REAL, quote TEXT, created TEXT NOT NULL, UNIQUE(user_id, film_id));
  CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);`)
  migrate()
  if (!get('SELECT 1 x FROM editions')) { addPlan(2027); run('UPDATE editions SET live=1 WHERE year=2027') }
  swapFilms()
  for (const e of editions(true)) if (hasPlan(e.year)) trimPlan(e.year)
}

export function tx(fn, kind = '') { db.exec('BEGIN ' + kind); try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e } }

// Die erste Version kannte nur 2027 und zählte Wochen und Monate ab 1.
function migrate() {
  if (!get('SELECT 1 x FROM weeks WHERE n<100')) return
  db.exec('PRAGMA foreign_keys=OFF')
  try {
    tx(() => db.exec(`UPDATE months SET m=m+202700; UPDATE weeks SET n=n+202700, m=m+202700; UPDATE films SET week=week+202700; UPDATE votes SET week=week+202700;
      INSERT INTO editions VALUES(2027,1);`))
  } finally { db.exec('PRAGMA foreign_keys=ON') }
  // Seit der ersten Version festgelegte Kandidaten nachtragen, aber nichts überschreiben
  tx(() => {
    for (const w of readPlan(2027)) if (w.films.length === 3 && !get('SELECT 1 x FROM films WHERE week=? AND title_de IS NOT NULL', w.id)) {
      run('UPDATE weeks SET title_de=?, title_en=? WHERE n=?', w.de, w.en, w.id)
      w.films.forEach((f, i) => setFilm(w.id, 'ABC'[i], f))
    }
  })
}

const own = name => new URL('./' + name, import.meta.url)
function readPlan(year) {
  const idFile = own(`tmdb-ids-${year}.json`), ids = existsSync(idFile) ? JSON.parse(readFileSync(idFile, 'utf8')) : {}
  const out = []; let month
  for (const line of readFileSync(own(`plan-${year}.txt`), 'utf8').split(/\r?\n/)) {
    if (!line || line[0] === '#') continue
    const p = line.split('|')
    if (p[0] === 'M') month = { m: +p[1], de: p[2], en: p[3] }
    else if (p[0] === 'W') out.push({ id: year * 100 + +p[1], month, de: p[2], en: p[3], films: [] })
    else {
      const w = out.at(-1), [id, slug] = ids[num(w.id) + 'ABC'[w.films.length]] || []
      w.films.push({ de: p[0], en: p[1], year: +p[2], hook: p[3], id, slug })
    }
  }
  return out
}
const setFilm = (week, slot, f) => run('UPDATE films SET title_de=?,title_en=?,year=?,hook=?,tmdb_id=?,slug=?,sure=?,de=NULL,en=NULL WHERE week=? AND slot=?',
  f.de, f.en || f.de, f.year, f.hook || null, f.id ?? null, f.slug ?? null, f.id ? 1 : 0, week, slot)

// Die Plandatei füllt nur neue Datenbanken. Später getauschte Filme (Woche, Platz, alte TMDB-Nummer) kommen hier einmalig an.
// Gibt es schon Stimmen, einen festgelegten Gewinner oder Reviews, bleibt der alte Film: Darüber entscheidet die Verwaltung.
export const SWAPS = [[202703, 'A', 505192], [202745, 'B', 5236], [202749, 'A', 252822],
  [202706, 'C', 77338], [202707, 'B', 773], [202711, 'A', 486947], [202716, 'A', 598], [202721, 'C', 817758], [202722, 'C', 11929],
  [202724, 'B', 6977], [202725, 'B', 87827], [202731, 'A', 17431], [202732, 'C', 9323], [202733, 'A', 59678], [202734, 'C', 78],
  [202736, 'A', 374475], [202745, 'C', 115], [202749, 'A', 1023], [202750, 'B', 289], [202751, 'C', 48395], [202752, 'C', 508442]]
function swapFilms() {
  for (const [week, slot, old] of SWAPS) tx(() => {
    const k = `swap-${week}${slot}-${old}`
    if (setting(k) || !get(`SELECT 1 x FROM films f JOIN weeks w ON w.n=f.week WHERE f.week=? AND f.slot=? AND f.tmdb_id=? AND w.winner IS NULL
      AND NOT EXISTS(SELECT 1 FROM votes WHERE week=f.week) AND NOT EXISTS(SELECT 1 FROM reviews WHERE film_id=f.id)`, week, slot, old)) return
    setFilm(week, slot, readPlan(Math.floor(week / 100)).find(w => w.id === week).films['ABC'.indexOf(slot)])
    setSetting(k, today())
  }, 'IMMEDIATE')
}

// --- Jahrgänge ---
export const editions = all_ => all(`SELECT * FROM editions ${all_ ? '' : 'WHERE live=1'} ORDER BY year DESC`)
export const edition = y => get('SELECT * FROM editions WHERE year=?', y)
// Vorbei ist ein Jahrgang nach seiner letzten angelegten Woche, das kann vor dem Ende des Kalenderjahres sein.
export const over = y => { const n = get('SELECT max(n) n FROM weeks WHERE n/100=?', y).n; return n ? today() > weekEnd(n) : today() >= yearStart(y + 1) }
// Der Jahrgang der Startseite: der laufende, sonst der nächste, sonst der letzte.
export function currentYear() {
  const ys = editions().map(e => e.year).reverse()
  return ys.find(y => !over(y)) ?? ys.at(-1) ?? yearOf(+today().slice(0, 4) * 100)
}
const monthAt = id => +addDays(weekStart(id), 3).slice(5, 7)
export function addEdition(year) {
  tx(() => {
    run('INSERT INTO editions VALUES(?,0)', year)
    for (let m = 1; m <= 12; m++) run('INSERT INTO months(m,title_de,title_en) VALUES(?,?,?)', year * 100 + m, '', '')
    for (let n = 1; n <= weekCount(year); n++) {
      const id = year * 100 + n
      run('INSERT INTO weeks(n,m,title_de,title_en) VALUES(?,?,?,?)', id, year * 100 + monthAt(id), '', '')
      for (const s of 'ABC') run('INSERT INTO films(week,slot) VALUES(?,?)', id, s)
    }
  })
}
export const used = y => !!(get('SELECT 1 x FROM votes WHERE week/100=?', y) || get('SELECT 1 x FROM reviews r JOIN films f ON f.id=r.film_id WHERE f.week/100=?', y))
export const removeEdition = y => tx(() => { run('DELETE FROM films WHERE week/100=?', y); run('DELETE FROM weeks WHERE n/100=?', y); run('DELETE FROM months WHERE m/100=?', y); run('DELETE FROM editions WHERE year=?', y) })
export function fillEdition(year, plan) {
  tx(() => {
    for (const w of plan) {
      if (w.month) run('UPDATE months SET title_de=?, title_en=? WHERE m=?', w.month.de, w.month.en || w.month.de, year * 100 + w.month.m)
      run('UPDATE weeks SET title_de=?, title_en=?, m=?, winner=? WHERE n=?', w.de, w.en || w.de, year * 100 + (w.month?.m || monthAt(w.id)), w.winner || null, w.id)
      for (let i = 0; i < 3; i++) w.films[i] ? setFilm(w.id, 'ABC'[i], w.films[i]) : run('UPDATE films SET title_de=NULL,title_en=NULL,year=NULL,hook=NULL,tmdb_id=NULL,slug=NULL,sure=0,de=NULL,en=NULL WHERE week=? AND slot=?', w.id, 'ABC'[i])
    }
  })
}
// Kalenderwochen nach dem Ende des Plans (2026 hätte 53, der Plan hat 52), aber nur, solange dort nichts eingetragen ist
function trimPlan(year) {
  const last = Math.max(...readPlan(year).map(w => w.id))
  for (const { n } of all(`SELECT n FROM weeks w WHERE n/100=? AND n>? AND title_de='' AND winner IS NULL AND NOT EXISTS(SELECT 1 FROM votes WHERE week=w.n)
    AND NOT EXISTS(SELECT 1 FROM films f WHERE f.week=w.n AND (f.title_de IS NOT NULL OR f.tmdb_id IS NOT NULL OR EXISTS(SELECT 1 FROM reviews WHERE film_id=f.id)))`, year, last)) tx(() => {
    run('DELETE FROM films WHERE week=?', n); run('DELETE FROM weeks WHERE n=?', n)
  }, 'IMMEDIATE')
}
export const hasPlan = year => existsSync(own(`plan-${year}.txt`))
export function addPlan(year) {
  if (!edition(year)) addEdition(year)
  // Nur ein Film in der Woche: dann ist er auch der Film der Woche
  fillEdition(year, readPlan(year).map(w => ({ ...w, winner: w.films.length === 1 ? 'A' : null })))
  trimPlan(year)
}
// Mitgelieferte Review-Links eines alten Jahrgangs dem Konto mit diesem Letterboxd-Profil zuordnen
export function addReviews(year) {
  const file = own(`reviews-${year}.json`)
  if (!existsSync(file) || !edition(year)) return 0
  const { letterboxd, reviews } = JSON.parse(readFileSync(file, 'utf8')), u = get('SELECT id FROM users WHERE letterboxd=?', letterboxd)
  let n = 0
  if (u) tx(() => { for (const [w, [slug, rating, date]] of Object.entries(reviews)) n += Number(run(`INSERT OR IGNORE INTO reviews(user_id,film_id,url,rating,quote,created)
    SELECT ?, id, ?, ?, NULL, ? FROM films WHERE week=? AND slot='A' AND slug=?`, u.id, `https://letterboxd.com/${letterboxd}/film/${slug}/`, rating, date, year * 100 + +w, slug).changes) })
  return n
}
// Dabei ist, wer in diesem Jahr abgestimmt oder eine Review verlinkt hat.
export const membersOf = y => all(`SELECT * FROM users WHERE id IN (SELECT user_id FROM votes WHERE week/100=?1 UNION SELECT r.user_id FROM reviews r JOIN films f ON f.id=r.film_id WHERE f.week/100=?1) ORDER BY name`, y)

export const setting = k => get('SELECT v FROM settings WHERE k=?', k)?.v || ''
export const setSetting = (k, v) => run('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, v)
// Der TMDB-Schlüssel liegt als Datei neben den Datenbanken, damit Demo und echte Seite ihn teilen.
export const tmdbKey = () => existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : ''
export const setTmdbKey = v => writeFileSync(keyFile, v, { mode: 0o600 })

// --- Konten ---
export const hashPw = pw => { const s = randomBytes(16); return s.toString('hex') + ':' + scryptSync(pw, s, 64).toString('hex') }
export function checkPw(pw, stored) {
  const [s, h] = stored.split(':')
  return timingSafeEqual(scryptSync(pw, Buffer.from(s, 'hex'), 64), Buffer.from(h, 'hex'))
}
const sha = t => createHash('sha256').update(t).digest('hex')
export function newSession(uid) {
  const t = randomBytes(32).toString('base64url')
  run('DELETE FROM sessions WHERE expires<?', Date.now())
  run('INSERT INTO sessions VALUES(?,?,?)', sha(t), uid, Date.now() + 60 * 864e5)
  return t
}
export const sessionUser = t => t ? get('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>?', sha(t), Date.now()) : undefined
export const endSession = t => t && run('DELETE FROM sessions WHERE hash=?', sha(t))

// --- Ablauf einer Runde ---
// Ein Monat steht ab drei Wochen vor seiner ersten Woche zur Wahl und schließt an deren Montag.
export const VOTE_DAYS = 21
export function monthPhase(m) {
  const n = get('SELECT min(n) n FROM weeks WHERE m=?', m).n
  if (!n) return { phase: 'later', mode: 'auto' }
  const first = weekStart(n), live = edition(yearOf(m))?.live
  const opens = addDays(first, -VOTE_DAYS)
  const mode = get('SELECT vote FROM months WHERE m=?', m).vote
  const t = today()
  const phase = !live && t < first ? 'later' : mode !== 'auto' ? mode : t < opens ? 'later' : t < first ? 'open' : 'closed'
  return { phase, opens, closes: first, last: addDays(first, -1), mode }
}

export function tally(n) {
  const t = { A: 0, B: 0, C: 0 }
  for (const r of all('SELECT slot, count(*) c FROM votes WHERE week=? GROUP BY slot', n)) t[r.slot] = r.c
  return t
}

const unpack = f => f && { ...f, de: f.de ? JSON.parse(f.de) : null, en: f.en ? JSON.parse(f.en) : null }
export const film = id => unpack(get('SELECT * FROM films WHERE id=?', id))
export const filmsOf = n => all('SELECT * FROM films WHERE week=? ORDER BY slot', n).map(unpack)

export function week(n) {
  const w = get('SELECT w.*, m.title_de month_de, m.title_en month_en FROM weeks w JOIN months m ON m.m=w.m WHERE n=?', n)
  if (!w) return
  const films = filmsOf(n), votes = tally(n), { phase, ...times } = monthPhase(w.m)
  const ready = films.every(f => f.title_de)
  // Meiste Stimmen gewinnt, bei Gleichstand der frühere Buchstabe (also A).
  let slot = w.winner
  if (!slot && phase === 'closed' && ready) slot = ['A', 'B', 'C'].reduce((best, s) => votes[s] > votes[best] ? s : best)
  const started = today() >= weekStart(n)
  return { ...w, num: num(n), year: yearOf(n), themeOnly: started && !films.some(f => f.title_de), films, votes, phase, ...times, ready, decided: slot || null, film: films.find(f => f.slot === slot && f.title_de) || null, start: weekStart(n), started }
}
export const hasWeek = n => !!get('SELECT 1 x FROM weeks WHERE n=?', n)
export const weeks = y => all('SELECT n FROM weeks WHERE n/100=? ORDER BY n', y).map(r => week(r.n))

const REV = `SELECT r.*, u.name, u.letterboxd, f.week FROM reviews r JOIN users u ON u.id=r.user_id JOIN films f ON f.id=r.film_id JOIN editions e ON e.year=f.week/100 AND e.live=1`
export const reviewsOfFilm = id => all(REV + ' WHERE r.film_id=? ORDER BY r.id', id)
export const reviewsOfUser = id => all(REV + ' WHERE r.user_id=? ORDER BY f.week DESC', id)
export const latestReviews = (y, k) => all(REV + ' WHERE f.week/100=? ORDER BY r.id DESC LIMIT ?', y, k)
