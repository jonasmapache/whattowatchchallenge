import { translator } from './i18n.mjs'
import * as db from './db.mjs'
import { range, day, weekday, currentWeek, weekCount, yearStart, yearOf, num, today } from './time.mjs'
import { status } from './tmdb.mjs'

// --- HTML-Bausteine: alles Eingesetzte wird maskiert, außer es ist selbst html`` ---
class Raw { constructor(s) { this.s = s } toString() { return this.s } }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const put = v => v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : esc(v)
export const html = (s, ...v) => new Raw(s.reduce((o, x, i) => o + put(v[i - 1]) + x))

const hue = m => (245 + (m - 1) * 30) % 360
const t_ = (o, lang, k = 'title') => o[`${k}_${lang}`] || o[k + '_de'] || translator(lang)('open')
const wk = id => `/${yearOf(id)}/week/${num(id)}`

export function info(f, lang) {
  const d = f[lang]
  return { title: d?.title || f['title_' + lang] || '', original: d?.original, year: d?.year || f.year, runtime: d?.runtime,
    overview: d?.overview || '', hook: lang === 'de' ? f.hook : d?.tagline, poster: d?.poster, backdrop: d?.backdrop, directors: d?.directors || [], genres: d?.genres || [] }
}

const poster = (f, c, { size = 'w342', hero = false, lazy = true } = {}) => {
  if (!f?.title_de) return html`<span class="poster blank"><span class="ph"><b>?</b></span></span>`
  const i = info(f, c.lang)
  return html`<span class="poster" ${hero ? html`data-hero` : ''}>${i.poster
    ? html`<img src="/img/${size}${i.poster}" alt="${i.title}" ${lazy ? html`loading="lazy"` : ''} width="342" height="513">`
    : html`<span class="ph ph${f.id % 4}"><b>${i.title}</b><i>${i.year}</i></span>`}</span>`
}
const meta = (i, t) => html`<p class="meta">${[i.year, i.runtime && t('min', { n: i.runtime }), i.directors.length && t('by', { x: i.directors.join(', ') }), i.genres.join(', ')].filter(Boolean).map((x, k) => html`${k ? html`<span aria-hidden="true">·</span>` : ''}<span>${x}</span>`)}</p>`
const backdrop = i => i.backdrop ? html`<div class="backdrop" aria-hidden="true"><img src="/img/w1280${i.backdrop}" alt=""></div>` : html`<div class="backdrop glow" aria-hidden="true"></div>`
const stars = r => r ? html`<span class="stars" aria-label="${String(r).replace('.', ',')} / 5">${'★'.repeat(Math.floor(r))}${r % 1 ? '½' : ''}</span>` : ''
const href = f => '/film/' + f.id
const count = (n, t) => n === 1 ? t('votes1') : t('votesN', { n })

// --- Rahmen ---
export function page(c, { title, body, m: m_ = 1, cls = '' }) {
  const { t, user, path } = c, cur = db.currentYear()
  c.year ??= cur
  const m = num(m_)
  const nav = (to, label) => html`<a href="${to}" ${path === to ? html`aria-current="page"` : ''}>${label}</a>`
  const other = c.lang === 'de' ? 'en' : 'de'
  const langLink = html`<a class="lang" href="/lang/${other}?to=${encodeURIComponent(path)}" hreflang="${other}" lang="${other}">${other === 'en' ? 'English' : 'Deutsch'}</a>`
  return '<!DOCTYPE html>' + html`<html lang="${c.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title ? title + ' · ' : ''}${t('brand')}</title><meta name="description" content="${t('intro')}"><meta name="color-scheme" content="dark">
<link rel="icon" href="/static/icon.svg" type="image/svg+xml"><link rel="preload" href="/static/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/static/style.css"><script src="/static/app.js" defer></script></head>
<body class="${cls} hue${m}">
${c.demo ? html`<p class="demo">${t('demo', { d: day(today(), c.lang) })}</p>` : ''}
<header class="top"><a class="logo" href="/"><b>What to Watch</b> <span>${c.year}</span></a>
<nav>${nav('/' + c.year, t('year'))}${nav('/vote', t('vote'))}${nav('/people', t('people'))}</nav>
<div class="me">${langLink}
${user ? html`${user.is_admin ? nav('/admin', t('admin')) : ''}${nav('/account', user.name)}` : html`${nav('/login', t('login'))}<a class="btn small" href="/register">${t('register')}</a>`}</div></header>
<main>${body}</main>
<footer>${langLink}<p class="legal">${db.setting('imprint') ? html`<a href="/imprint">${t('imprint')}</a>` : ''}<a href="/privacy">${t('privacy')}</a></p><p><a href="https://www.themoviedb.org" rel="noopener" target="_blank"><img src="/static/tmdb.svg" alt="TMDB" width="108" height="14"></a></p><p>${t('tmdb')}</p></footer></body></html>`
}

const note = (c) => c.msg ? html`<p class="note ${c.bad ? 'bad' : ''}" role="status">${c.msg}</p>` : ''

// --- Start ---
export function home(c) {
  const { t, lang, user } = c, y = db.currentYear(), weeks = db.weeks(y), cw = currentWeek(y)
  c.year = y
  if (!weeks.length) return page(c, { body: html`<div class="wrap head"><h1>${t('brand')}</h1><p class="lead">${t('intro')}</p></div>` })
  const w = weeks[Math.min(Math.max(cw, 1), weeks.length) - 1]
  const open = openWeeks().filter(x => x.ready)
  const label = cw < 1 ? t('startsSoon', { d: weekday(w.start, lang) }) : cw > weeks.length ? t('over') : t('thisWeek')
  const i = w.film && info(w.film, lang)
  const hero = html`<section class="hero">${i ? backdrop(i) : html`<div class="backdrop glow" aria-hidden="true"></div>`}
  <div class="wrap hero-in ${i ? '' : 'undecided'}"><div class="hero-text"><p class="when">${label}</p>
  ${i ? html`<h1>${i.title}</h1>${meta(i, t)}<p class="lead">${i.hook || i.overview}</p><p class="theme">${t('week')} ${w.num}: ${t_(w, lang)}</p><p class="acts"><a class="btn" href="${wk(w.n)}">${t('toWeek')}</a>${open.length ? html`<a class="link" href="/vote">${t('voteNow')}</a>` : ''}</p>`
    : html`<h1>${t_(w, lang)}</h1><p class="lead">${t('intro')}</p><p class="acts">${w.phase === 'open' ? html`<a class="btn" href="/vote">${t('voteNow')}</a>` : ''}<a class="link" href="${wk(w.n)}">${t('toTheme')}</a></p>${w.phase === 'open' ? html`<p class="dim">${t('voteUntil', { d: weekday(w.last, lang) })}</p>` : ''}`}</div>
  ${i ? html`<a class="hero-poster" href="${wk(w.n)}">${poster(w.film, c, { size: 'w500', hero: true, lazy: false })}</a>` : w.themeOnly ? html`<a class="hero-poster" href="${wk(w.n)}">${themePoster(w, c)}</a>` : html`<div class="fan big">${w.films.map(f => html`<a href="${f.title_de ? href(f) : wk(w.n)}">${poster(f, c, { size: 'w500', lazy: false })}</a>`)}</div>`}</div></section>`
  const strip = html`<section class="strip-sec"><div class="wrap row"><h2>${t('year')}</h2><a class="link" href="/${y}">${t('seeYear')}</a></div>
  <div class="strip" tabindex="0" role="region" aria-label="${t('year')}">${weeks.map(x => card(x, c, x.n === w.n))}</div></section>`
  const revs = db.latestReviews(y, 6)
  const latest = revs.length ? html`<section class="wrap"><h2>${t('latest')}</h2><div class="revs">${revs.map(r => review(r, c, true))}</div></section>` : ''
  return page(c, { m: w.m, cls: 'home', body: html`${hero}${strip}${latest}${i ? html`<section class="wrap about"><p>${t('intro')}</p>${user ? '' : html`<a class="btn" href="/register">${t('register')}</a>`}</section>` : ''}` })
}

const openWeeks = () => db.editions().flatMap(e => db.weeks(e.year)).filter(w => w.phase === 'open').sort((a, b) => a.n - b.n)
const themePoster = (w, c) => html`<span class="poster"><span class="ph ph${w.num % 4}"><b>${t_(w, c.lang)}</b><i>${c.t('week')} ${w.num}</i></span></span>`

function card(w, c, now) {
  const { lang, t } = c
  return html`<a class="card hue${num(w.m)} ${w.film || w.themeOnly ? '' : 'undecided'}" href="${wk(w.n)}" ${now ? html`data-now` : ''}>
  ${w.film ? poster(w.film, c) : w.themeOnly ? themePoster(w, c) : html`<span class="fan">${w.films.map(f => poster(f, c, { size: 'w185' }))}</span>`}
  <span class="card-t"><small>${t('week')} ${w.num}, ${range(w.n, lang)}</small><b>${t_(w, lang)}</b>${w.film ? html`<span>${info(w.film, lang).title}</span>` : ''}</span></a>`
}

// --- Jahr ---
export function year(c, e) {
  const { t, lang } = c, y = e.year, weeks = db.weeks(y), cw = currentWeek(y), now = cw >= 1 && cw <= weeks.length ? cw : 0
  c.year = y
  const months = db.all('SELECT * FROM months WHERE m/100=? ORDER BY m', y), all = db.editions(), folk = db.membersOf(y)
  const films = weeks.filter(w => w.film && w.started).length, revs = db.get('SELECT count(*) n FROM reviews r JOIN films f ON f.id=r.film_id WHERE f.week/100=?', y).n
  return page(c, { title: String(y), m: weeks[(now || 1) - 1].m, cls: 'yearp', body: html`
  <div class="wrap head">${e.live ? '' : html`<p class="note">Entwurf: Diesen Jahrgang sieht nur die Verwaltung. <a href="/admin/${y}">Bearbeiten</a></p>`}
  ${all.length > 1 ? html`<nav class="years" aria-label="${t('years')}">${all.map(x => html`<a href="/${x.year}" ${x.year === y ? html`aria-current="page"` : ''}>${x.year}</a>`)}</nav>` : ''}
  <h1>${all.length > 1 ? t('challengeY', { y }) : t('year')}</h1><p class="lead">${films ? t('yearSum', { f: films, r: revs }) : t('yearLead')}</p>
  ${folk.length ? html`<p class="crew">${t('with')} ${folk.map(u => html`<a href="/people/${encodeURIComponent(u.name)}">${avatar(u)}${u.name}</a>`)}</p>` : ''}
  <nav class="jump">${months.map(m => html`<a class="hue${num(m.m)}" href="#m${num(m.m)}">${t_(m, lang)}</a>`)}</nav></div>
  ${months.map(m => html`<section class="month hue${num(m.m)}" id="m${num(m.m)}" data-m="${num(m.m)}"><div class="wrap"><header><p class="when">${monthName(num(m.m), lang)}</p><h2>${t_(m, lang)}</h2></header>
  <div class="grid">${weeks.filter(w => w.m === m.m && (w.title_de || w.film || !w.started)).map(w => card(w, c, w.num === now))}</div></div></section>`)}` })
}
const monthName = (m, lang) => new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2027, m - 1, 15)))

// --- Woche ---
export function week(c, w) {
  const { t, lang } = c
  c.year = w.year
const at = (k, rel, label) => k >= 1 && k <= weekCount(w.year) ? html`<a href="/${w.year}/week/${k}" rel="${rel}">${label}</a>` : html`<span></span>`
  const around = html`<nav class="wrap around">${at(w.num - 1, 'prev', `← ${t('week')} ${w.num - 1}`)}<a href="/${w.year}#m${num(w.m)}">${t_(w, lang, 'month')} ${w.year}</a>${at(w.num + 1, 'next', `${t('week')} ${w.num + 1} →`)}</nav>`
  if (!w.film) return page(c, { title: t_(w, lang), m: w.m, body: html`<div class="wrap head"><p class="when">${t('week')} ${w.num}, ${range(w.n, lang)}</p><h1>${t_(w, lang)}</h1>
    <p class="lead">${w.themeOnly ? t('themeOnly') : !w.ready ? t('openText') : w.phase === 'open' ? t('voteUntil', { d: weekday(w.last, lang) }) : w.phase === 'later' ? t('laterVotes', { d: day(w.opens, lang) }) : ''}</p></div>
    ${w.ready ? ballot(w, c) : w.themeOnly ? '' : html`<div class="wrap"><div class="fan big">${w.films.map(f => poster(f, c))}</div></div>`}${around}` })
  const rest = w.films.filter(f => f.id !== w.film.id && f.title_de)
  return page(c, { title: info(w.film, lang).title, m: w.m, body: html`${filmHero(w.film, w, c)}
  <div class="wrap two"><section><h2>${t('reviews')}</h2>${reviewsFor(w, c)}</section>${reviewForm(w, c)}</div>
  ${rest.length ? html`<section class="wrap"><h2>${t('others')}</h2><div class="rest">${rest.map(f => { const i = info(f, lang); return html`<a href="${href(f)}">${poster(f, c, { size: 'w185' })}<span><b>${i.title}</b><small>${i.year}, ${count(w.votes[f.slot], t)}</small></span></a>` })}</div></section>` : ''}${around}` })
}

function filmHero(f, w, c) {
  const { t, lang } = c, i = info(f, lang), won = w.film?.id === f.id
  return html`<section class="hero film">${backdrop(i)}<div class="wrap hero-in"><div class="hero-poster">${poster(f, c, { size: 'w500', hero: true, lazy: false })}</div>
  <div class="hero-text"><p class="when"><a href="${wk(w.n)}">${t('week')} ${w.num}: ${t_(w, lang)}</a></p><h1>${i.title}</h1>${meta(i, t)}
  ${i.original && i.original !== i.title ? html`<p class="dim">${t('originalTitle', { x: i.original })}</p>` : ''}
  ${i.hook ? html`<p class="lead">${i.hook}</p>` : ''}<p class="syn">${i.overview || t('noSynopsis')}</p>
  <p class="acts">${f.tmdb_id ? html`<a class="link" href="https://www.themoviedb.org/movie/${f.tmdb_id}?language=${lang}" rel="noopener" target="_blank">${t('onTmdb')}</a><a class="link" href="https://letterboxd.com/tmdb/${f.tmdb_id}" rel="noopener" target="_blank">${t('onLetterboxd')}</a>` : ''}${won && w.phase === 'closed' ? html`<span class="dim">${range(w.n, lang)}</span>` : ''}</p></div></div></section>`
}
export const film = (c, f, w) => page(Object.assign(c, { year: w.year }), { title: info(f, c.lang).title, m: w.m, body: html`${filmHero(f, w, c)}
  <section class="wrap"><h2><a href="${wk(w.n)}">${c.t('week')} ${w.num}: ${t_(w, c.lang)}</a></h2><div class="rest">${w.films.filter(x => x.id !== f.id && x.title_de).map(x => { const i = info(x, c.lang); return html`<a href="${href(x)}">${poster(x, c, { size: 'w185' })}<span><b>${i.title}</b><small>${i.year}</small></span></a>` })}</div></section>` })

// --- Reviews ---
function review(r, c, withFilm) {
  const f = withFilm && db.film(r.film_id)
  return html`<article class="rev hue${withFilm ? num(db.get('SELECT m FROM weeks WHERE n=?', r.week).m) : ''}">${f ? html`<a class="rev-p" href="${wk(r.week)}">${poster(f, c, { size: 'w185' })}</a>` : ''}<div>
  <p class="rev-h"><a href="/people/${encodeURIComponent(r.name)}">${r.name}</a> ${stars(r.rating)}</p>${f ? html`<p class="dim"><a href="${wk(r.week)}">${info(f, c.lang).title}</a>${yearOf(r.week) === c.year ? '' : html`<br>${c.t('challengeY', { y: yearOf(r.week) })}`}</p>` : ''}
  ${r.quote ? html`<blockquote>${r.quote}</blockquote>` : ''}<a class="link" href="${r.url}" target="_blank" rel="noopener nofollow ugc">${c.t('readOn')}</a></div></article>`
}
function reviewsFor(w, c) {
  const list = db.reviewsOfFilm(w.film.id)
  return list.length ? html`<div class="revs one">${list.map(r => review(r, c))}</div>` : html`<p class="dim">${c.t('noReviews')} ${w.started ? c.t('beFirst') : ''}</p>`
}
function reviewForm(w, c) {
  const { t, user, lang } = c
  if (!w.started) return html`<aside class="panel"><h3>${t('myReview')}</h3><p>${t('reviewFrom', { d: day(w.start, lang) })}</p></aside>`
  if (!user) return html`<aside class="panel"><h3>${t('myReview')}</h3><p>${t('reviewLogin')}</p><a class="btn" href="/login?to=${wk(w.n)}">${t('login')}</a></aside>`
  const r = db.get('SELECT * FROM reviews WHERE user_id=? AND film_id=?', user.id, w.film.id)
  const v = c.form || r || {}
  return html`<aside class="panel" id="review"><h3>${t('myReview')}</h3>${note(c)}<form method="post" action="/review"><input type="hidden" name="week" value="${w.n}">
  <label>${t('reviewUrl')}<input name="url" inputmode="url" required value="${v.url}" placeholder="letterboxd.com/${user.letterboxd}/film/…"></label>
  <label>${t('rating')}<select name="rating"><option value="">${t('noRating')}</option>${[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, .5].map(x => html`<option value="${x}" ${+v.rating === x ? html`selected` : ''}>${'★'.repeat(Math.floor(x))}${x % 1 ? '½' : ''}</option>`)}</select></label>
  <label>${t('quote')}<textarea name="quote" rows="3" maxlength="280">${v.quote}</textarea></label>
  <button class="btn">${t(r ? 'updateReview' : 'saveReview')}</button>${r ? html`<button class="link" name="delete" value="1" formnovalidate>${t('delReview')}</button>` : ''}</form></aside>`
}

// --- Abstimmung ---
export function ballot(w, c) {
  const { t, lang, user } = c
  const mine = user && db.get('SELECT slot FROM votes WHERE user_id=? AND week=?', user.id, w.n)?.slot
  const show = w.phase === 'closed' || mine
  const max = Math.max(1, ...Object.values(w.votes))
  return html`<form class="ballot wrap hue${num(w.m)}" method="post" action="/vote" id="w${w.n}"><input type="hidden" name="week" value="${w.n}">
  <div class="cands">${w.films.map(f => { const i = info(f, lang); return html`<div class="cand ${mine === f.slot ? 'mine' : ''} ${mine && mine !== f.slot ? 'not' : ''}">
  <a href="${href(f)}">${poster(f, c)}</a><div class="cand-t"><h3><a href="${href(f)}">${i.title}</a></h3>${meta({ ...i, directors: [], genres: [] }, t)}<p>${i.hook || i.overview.slice(0, 160)}</p>
  ${show ? html`<p class="bar"><span><i class="w${Math.round(w.votes[f.slot] / max * 10)}"></i></span>${count(w.votes[f.slot], t)}</p>` : ''}
  ${w.phase === 'open' && user ? html`<button class="btn ${mine === f.slot ? 'on' : 'ghost'}" name="slot" value="${f.slot}" aria-pressed="${mine === f.slot ? 'true' : 'false'}">${mine === f.slot ? t('yourVote') : t('voteFor')}</button>` : ''}</div></div>` })}</div>
  ${w.phase === 'open' && !show ? html`<p class="dim">${user ? t('hidden') : html`<a href="/login?to=/vote">${t('voteLogin')}</a>`}</p>` : ''}</form>`
}
export const ballotPart = (n, c) => String(ballot(db.week(n), c))
export function voteStatus(c, ms) {
  const open = openWeeks().filter(w => w.ready && (!ms || w.m === ms))
  const a = c.user ? open.filter(w => db.get('SELECT 1 x FROM votes WHERE user_id=? AND week=?', c.user.id, w.n)).length : 0
  return c.t('voteDone', { a, b: open.length })
}
export function vote(c) {
  const { t, lang } = c, open = openWeeks()
  if (!open.length) {
    const next = db.editions().reverse().flatMap(e => db.weeks(e.year)).find(w => w.phase === 'later')
    return page(c, { title: t('vote'), m: next?.m || 12, body: html`<div class="wrap head"><h1>${t('voteNone')}</h1>${next ? html`<p class="lead">${t('voteNoneText', { d: day(next.opens, lang), t: t_(next, lang, 'month') })}</p>` : ''}<p><a class="btn" href="/${db.currentYear()}">${t('seeYear')}</a></p></div>` })
  }
  const ms = [...new Set(open.map(w => w.m))]
  return page(c, { title: t('vote'), m: ms[0], body: html`${note(c)}${ms.map((m, k) => { const list = open.filter(w => w.m === m), w0 = list[0]; return html`<section class="hue${num(m)}"><div class="wrap head"><p class="when">${t_(w0, lang, 'month')}</p>${k ? html`<h2 class="h1">${t('voteTitle', { m: monthName(num(m), lang) })}</h2>` : html`<h1>${t('voteTitle', { m: monthName(num(m), lang) })}</h1>`}
  <p class="lead">${t('voteLead', { d: weekday(w0.last, lang) })}</p>${c.user ? html`<p class="count" data-month="${m}">${voteStatus(c, m)}</p>` : html`<p><a class="btn" href="/login?to=/vote">${t('login')}</a> <a class="link" href="/register">${t('register')}</a></p>`}</div>
  ${list.map(w => html`<section class="vw"><div class="wrap vw-h"><h2>${t_(w, lang)}</h2><p class="dim">${t('week')} ${w.num}, ${range(w.n, lang)}</p></div>${w.ready ? ballot(w, c) : html`<p class="wrap dim">${t('openText')}</p>`}</section>`)}</section>` })}` })
}

// --- Leute ---
const nRev = (n, t) => n === 1 ? t('oneReview') : t('nReviews', { n })
const avatar = u => html`<span class="av av${u.id % 6}" aria-hidden="true">${[...u.name][0].toUpperCase()}</span>`
export function people(c) {
  const { t } = c, us = db.all('SELECT u.*, count(r.id) n, avg(r.rating) a FROM users u LEFT JOIN reviews r ON r.user_id=u.id GROUP BY u.id ORDER BY n DESC, name')
  return page(c, { title: t('people'), m: 5, body: html`<div class="wrap head"><h1>${t('people')}</h1><p class="lead">${us.length ? t('peopleLead') : t('noPeople')}</p></div>
  <ul class="wrap folk">${us.map(u => html`<li><a href="/people/${encodeURIComponent(u.name)}">${avatar(u)}<span><b>${u.name}</b><small>${nRev(u.n, t)}${u.a ? ', ' + t('avg', { n: u.a.toFixed(1).replace('.', c.lang === 'de' ? ',' : '.') }) : ''}</small></span></a></li>`)}</ul>` })
}
export function person(c, u) {
  const { t } = c, rs = db.reviewsOfUser(u.id)
  return page(c, { title: u.name, m: 5, body: html`<div class="wrap head person">${avatar(u)}<div><h1>${u.name}</h1><p>${nRev(rs.length, t)} <a class="link" href="https://letterboxd.com/${u.letterboxd}/" target="_blank" rel="noopener nofollow ugc">${t('profile')}</a></p></div></div>
  <section class="wrap">${rs.length ? html`<div class="revs">${rs.map(r => review(r, c, true))}</div>` : html`<p class="dim">${t('noReviews')}</p>`}</section>` })
}

// --- Konto ---
const field = (label, name, o = {}) => html`<label>${label}<input name="${name}" type="${o.type || 'text'}" value="${o.value}" autocomplete="${o.ac || 'off'}" ${o.opt ? '' : html`required`}>${o.hint ? html`<small>${o.hint}</small>` : ''}</label>`
const formPage = (c, title, lead, inner, m = 1) => page(c, { title, m, body: html`<div class="wrap narrow"><h1>${title}</h1>${lead ? html`<p class="lead">${lead}</p>` : ''}${note(c)}${inner}</div>` })
export const login = (c, to) => formPage(c, c.t('login'), c.demo ? c.t('demoLogin') : '', html`<form method="post" action="/login"><input type="hidden" name="to" value="${to}">
  ${field(c.t('name'), 'name', { value: c.form?.name, ac: 'username' })}${field(c.t('password'), 'password', { type: 'password', ac: 'current-password' })}<button class="btn">${c.t('login')}</button></form><p><a class="link" href="/register">${c.t('noAccount')}</a></p><p class="dim">${c.t('forgot')}</p>`)
export const register = c => formPage(c, c.t('register'), c.t('registerLead'), html`<form method="post" action="/register">
  ${field(c.t('name'), 'name', { value: c.form?.name, ac: 'username' })}${field(c.t('lbName'), 'letterboxd', { value: c.form?.letterboxd, hint: c.t('lbHint') })}${field(c.t('password'), 'password', { type: 'password', ac: 'new-password', hint: c.t('pwHint') })}${db.setting('code') ? field(c.t('code'), 'code', { value: c.form?.code }) : ''}<button class="btn">${c.t('createAccount')}</button></form><p><a class="link" href="/login">${c.t('haveAccount')}</a></p>`, 3)
export const account = c => formPage(c, c.t('account'), '', html`<form method="post" action="/account">${field(c.t('lbName'), 'letterboxd', { value: c.user.letterboxd, hint: c.t('lbHint') })}
  ${field(c.t('newPassword'), 'password', { type: 'password', ac: 'new-password', opt: 1, hint: c.t('pwHint') })}${field(c.t('curPassword'), 'current', { type: 'password', ac: 'current-password' })}<button class="btn">${c.t('save')}</button></form>
  <p><a class="link" href="/people/${encodeURIComponent(c.user.name)}">${c.t('reviews')}</a></p><form method="post" action="/logout"><button class="btn ghost">${c.t('logout')}</button></form>
  <details><summary>${c.t('delAccount')}</summary><form method="post" action="/account/delete"><p>${c.t('delAccountInfo')}</p>${field(c.t('curPassword'), 'current', { type: 'password', ac: 'current-password' })}<button class="btn ghost">${c.t('delAccount')}</button></form></details>`, 5)

// --- Verwaltung (nur Deutsch, sieht nur Jonas) ---
const missing = () => db.get('SELECT count(*) n FROM films WHERE title_de IS NOT NULL AND de IS NULL').n
export const syncText = () => status.running ? `Lädt … ${status.done} von ${status.total} Filmen` : status.error === 'KEY' ? 'TMDB hat den Schlüssel abgelehnt. Bitte prüfen und neu eintragen.' : !db.tmdbKey() ? 'Noch kein Schlüssel eingetragen.' : missing() ? `${missing()} Filme ohne Daten.${status.error ? ' Letzter Fehler: ' + status.error : ''}` : 'Alle Filme haben Daten.'
const modes = { auto: 'Automatisch', open: 'Offen', closed: 'Geschlossen', later: 'Noch nicht' }
export function admin(c) {
  const unsure = db.all("SELECT * FROM films WHERE title_de IS NOT NULL AND ((de IS NOT NULL AND sure=0) OR de IS NULL) ORDER BY week, slot").map(f => db.film(f.id))
  const key = db.tmdbKey(), eds = db.editions(true), cur = db.currentYear(), next = Math.max(...eds.map(e => e.year)) + 1
  return page(c, { title: 'Verwaltung', m: 7, body: html`<div class="wrap head"><h1>Verwaltung</h1>${note(c)}</div><div class="wrap admin">
  <section class="panel"><h2>Jahrgänge</h2><ul class="plain">${eds.map(e => html`<li class="inline"><a href="/admin/${e.year}"><b>${e.year}</b></a><small>${!e.live ? 'Entwurf' : e.year === cur ? 'Auf der Startseite' : 'Veröffentlicht'}</small></li>`)}</ul>
  <form method="post" action="/admin/year"><label>Neuer Jahrgang<input name="year" type="number" min="2000" max="2099" value="${next}" required><small>Beginnt als Entwurf, den nur die Verwaltung sieht. Geht auch für vergangene Jahre.</small></label><button class="btn">Anlegen</button></form></section>
  <section class="panel"><h2>Filmdaten von TMDB</h2><p data-sync="${status.running ? 1 : 0}">${syncText()}</p>
  <form method="post" action="/admin/key"><label>${key ? 'Schlüssel ersetzen' : 'API-Schlüssel oder Lesezugriffstoken'}<input name="key" type="password" autocomplete="off" required><small>Kostenlos im TMDB-Konto unter Einstellungen, API. Er bleibt auf diesem Rechner.</small></label><button class="btn">Eintragen und Filme laden</button></form>
  ${key ? html`<form method="post" action="/admin/sync"><button class="btn ghost" name="force" value="">Fehlende laden</button> <button class="btn ghost" name="force" value="1">Alle auffrischen</button></form>` : ''}</section>
  ${key && unsure.length && !status.running ? html`<section class="panel"><h2>Bitte prüfen (${unsure.length})</h2><p>Hier passen Titel oder Jahr nicht sicher zusammen, oder die Daten fehlen.</p><ul class="plain">${unsure.map(f => html`<li><a href="/admin${wk(f.week)}">${yearOf(f.week)}, Woche ${num(f.week)} ${f.slot}: ${f.title_de} (${f.year})</a> ${f.de ? html`→ ${f.de.title} (${f.de.year})` : '→ nichts gefunden'}</li>`)}</ul></section>` : ''}
  <section class="panel"><h2>Impressum</h2><form method="post" action="/admin/imprint"><label>Name und Anschrift<textarea name="imprint" rows="4" maxlength="1000">${db.setting('imprint')}</textarea><small>Eine Zeile pro Angabe. Erscheint öffentlich unter „Impressum“ und in der Datenschutzerklärung. Solange das Feld leer ist, bleibt die Seite im Internet ohne Anmeldung verborgen.</small></label>${field('E-Mail-Adresse für Anfragen', 'contact', { type: 'email', value: db.setting('contact') })}<button class="btn">Speichern</button></form></section>
  <section class="panel"><h2>Leute</h2><form method="post" action="/admin/code"><label>Einladungscode<input name="code" value="${db.setting('code')}"><small>Leer lassen, dann kann sich jeder registrieren.</small></label><button class="btn ghost">Speichern</button></form>
  <ul class="plain">${db.all('SELECT * FROM users ORDER BY id').map(u => html`<li><form method="post" action="/admin/user" class="inline"><span>${u.name} <small>${u.letterboxd}${u.is_admin ? ', Verwaltung' : ''}</small></span><input type="hidden" name="id" value="${u.id}"><span><button class="link" name="do" value="reset">Neues Passwort</button>${u.id !== c.user.id ? html` <button class="link" name="do" value="admin">${u.is_admin ? 'Rechte entziehen' : 'Zur Verwaltung'}</button> <button class="link" name="do" value="delete" data-confirm="Nochmal klicken zum Löschen">Löschen</button>` : ''}</span></form></li>`)}</ul></section></div>` })
}
export function adminYear(c, e) {
  const y = e.year, weeks = db.weeks(y), months = db.all('SELECT * FROM months WHERE m/100=? ORDER BY m', y)
  const named = weeks.filter(w => w.title_de).length, full = weeks.filter(w => w.ready).length, past = today() >= yearStart(y + 1)
  c.year = y
  return page(c, { title: 'Jahrgang ' + y, m: 7, body: html`<div class="wrap head"><p class="when"><a href="/admin">Verwaltung</a></p><h1>Jahrgang ${y}</h1>${note(c)}
  <p>${named} von ${weeks.length} Themen und ${full} von ${weeks.length} Wochen mit drei Filmen. <a class="link" href="/${y}">Seite ansehen</a></p></div><div class="wrap admin">
  <section class="panel"><h2>${e.live ? 'Veröffentlicht' : 'Entwurf'}</h2><p>${e.live ? `Alle Besucher sehen diesen Jahrgang unter /${y}.` : `Nur die Verwaltung sieht diesen Jahrgang. Nach dem Veröffentlichen steht er unter /${y}${past ? ' im Archiv' : ', und die Startseite wechselt nach der letzten Woche des Vorjahres von selbst'}.`}</p>
  <form method="post" action="/admin/${y}/live"><button class="btn ${e.live ? 'ghost' : ''}" name="live" value="${e.live ? 0 : 1}">${e.live ? 'Zurück in den Entwurf' : 'Veröffentlichen'}</button></form>
  ${!e.live && !db.used(y) ? html`<form method="post" action="/admin/${y}/delete"><button class="link" data-confirm="Nochmal klicken zum Löschen">Entwurf löschen</button></form>` : ''}</section>
  ${!e.live && !db.used(y) ? html`<section class="panel"><h2>Aus Tabelle füllen</h2><p>Lade den Jahresplan als CSV-Datei herunter, öffne sie im Editor und füge alles hier ein. Gebraucht werden die Spalten KW und Wochenthema, dazu wie 2027 Monat, Film A, Film B, Film C und Gewinner. Die Themen auf Englisch kannst du in einer Spalte „Englisch“ mitgeben.</p>
  <form method="post" action="/admin/${y}/import"><label>Inhalt der Tabelle<textarea name="table" rows="8" required>${c.form?.table}</textarea><small>Ersetzt, was für die enthaltenen Wochen schon eingetragen ist.</small></label><button class="btn">Übernehmen</button></form></section>` : ''}
  <section class="panel"><h2>Monate</h2><p>Abstimmung automatisch heißt: drei Wochen vor Monatsstart offen, zu ab dem ersten Montag.</p><form method="post" action="/admin/${y}/months">${months.map(m => { const p = db.monthPhase(m.m), k = num(m.m); return html`<fieldset><legend>${monthName(k, 'de')} <small>Abstimmung: ${modes[p.phase]}</small></legend><input name="de${k}" value="${m.title_de}" aria-label="Thema auf Deutsch" placeholder="Thema auf Deutsch"><input name="en${k}" value="${m.title_en}" aria-label="Thema auf Englisch" placeholder="Thema auf Englisch"><select name="vote${k}" aria-label="Abstimmung">${Object.entries(modes).map(([v, l]) => html`<option value="${v}" ${v === p.mode ? html`selected` : ''}>${l}</option>`)}</select></fieldset>` })}<button class="btn">Speichern</button></form></section>
  <section class="panel"><h2>Wochen</h2><ul class="plain">${weeks.map(w => html`<li><a href="/admin${wk(w.n)}">${w.num}: ${w.title_de || 'Noch offen'}</a> <small>${w.film ? info(w.film, 'de').title : w.ready ? 'drei Filme' : w.films.some(f => f.title_de) ? 'Filme unvollständig' : 'ohne Filme'}</small></li>`)}</ul></section></div>` })
}
export function adminWeek(c, w) {
  const to = '/admin' + wk(w.n)
  c.year = w.year
  return page(c, { title: 'Woche ' + w.num, m: w.m, body: html`<div class="wrap head"><p class="when"><a href="/admin/${w.year}">Jahrgang ${w.year}</a></p><h1>Woche ${w.num}: ${w.title_de || 'Noch offen'}</h1>${note(c)}<p>${range(w.n, 'de')} <a class="link" href="${wk(w.n)}">Seite ansehen</a></p></div><div class="wrap admin">
  <section class="panel"><h2>Gewinner</h2><p>Stand: ${w.films.filter(f => f.title_de).map(f => `${f.slot} ${w.votes[f.slot]}`).join(', ') || 'keine Kandidaten'}</p><form method="post" action="${to}/winner"><label>Gewählter Film<select name="winner"><option value="">Nach Abstimmung</option>${w.films.filter(f => f.title_de).map(f => html`<option value="${f.slot}" ${w.winner === f.slot ? html`selected` : ''}>${f.slot}: ${f.title_de}</option>`)}</select><small>Gab es in einem alten Jahrgang nur einen Film, trag ihn als Film A ein und wähle ihn hier.</small></label><button class="btn">Speichern</button></form></section>
  <section class="panel"><h2>Thema</h2><form method="post" action="${to}/title">${field('Deutsch', 'de', { value: w.title_de })}${field('Englisch', 'en', { value: w.title_en, opt: 1 })}<button class="btn">Speichern</button></form></section>
  ${w.films.map(f => html`<section class="panel"><h2>Film ${f.slot}</h2><p>${f.title_de ? html`${f.title_de} (${f.year})` : 'Noch offen'}${f.de ? html`, auf TMDB: <a href="https://www.themoviedb.org/movie/${f.tmdb_id}" target="_blank" rel="noopener">${f.de.title} (${f.de.year})</a>` : ''}</p>
  <form method="post" action="/admin/film/${f.id}">${field('TMDB-Link oder -Nummer', 'tmdb', { value: f.tmdb_id })}${field('Ein Satz zum Film', 'hook', { value: f.hook, opt: 1 })}${f.title_de ? html`<label class="check"><input type="checkbox" name="swap" value="1"> Das ist ein anderer Film (löscht die Stimmen dieser Woche)</label>` : ''}<button class="btn">Übernehmen</button></form></section>`)}</div>` })
}
export const error = (c, text) => page(c, { title: text, m: 1, body: html`<div class="wrap narrow"><h1>${text}</h1><p><a class="btn" href="/">${c.t('home')}</a></p></div>` })
export const context = (base) => ({ ...base, t: translator(base.lang) })

// --- Rechtliches ---
const lines = s => s.split(/\r?\n/).map((x, i) => html`${i ? html`<br>` : ''}${x}`)
const contact = () => db.setting('contact') ? html`<p>E-Mail: <a href="mailto:${db.setting('contact')}">${db.setting('contact')}</a></p>` : ''
const legalPage = (c, title, body) => page(c, { title, body: html`<div class="wrap legal-text"><h1>${title}</h1>${c.lang === 'de' ? '' : html`<p class="dim">This page is available in German only.</p>`}<div lang="de">${body}</div></div>` })
export const imprint = c => legalPage(c, c.t('imprint'), html`<h2>Anbieter</h2><p>${lines(db.setting('imprint'))}</p>${contact()}<p>Dies ist ein privates, nicht kommerzielles Projekt.</p>`)
export const privacy = c => legalPage(c, c.t('privacy'), html`
  <h2>Verantwortlich</h2>${db.setting('imprint') ? html`<p>${lines(db.setting('imprint'))}</p>${contact()}` : html`<p>Die Angaben folgen, bevor die Seite öffentlich wird.</p>`}
  <h2>Besuch der Seite</h2><p>Die Seite liegt bei der netcup GmbH in Deutschland. Beim Aufruf verarbeitet der Server technisch nötige Angaben wie IP-Adresse, Zeitpunkt und aufgerufene Adresse und kann sie in Protokollen speichern. Das dient dem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO).</p>
  <h2>Konto</h2><p>Gespeichert werden Name, Letterboxd-Profil, das Passwort in verschlüsselter Form (als Hash), der Tag der Registrierung, Stimmen sowie Links, Wertungen und Kommentare zu Reviews. Das ist nötig, um an der Challenge teilzunehmen (Art. 6 Abs. 1 lit. b DSGVO).</p>
  <p>Für alle sichtbar sind Name, Letterboxd-Profil, Reviews, Wertungen und Kommentare. Von Abstimmungen erscheint nur das Gesamtergebnis, bei kleinen Gruppen lässt sich daraus unter Umständen auf einzelne Stimmen schließen.</p>
  <h2>Cookies</h2><p>Es gibt nur zwei Cookies: eines hält die Anmeldung bis zu 60 Tage, das andere merkt sich eine gewählte Sprache bis zu einem Jahr. Es gibt keine Statistik, keine Werbung und kein Tracking.</p>
  <h2>Andere Dienste</h2><p>Filmdaten und Poster stammen von TMDB. Der Server lädt sie selbst, beim Stöbern entsteht dadurch keine Verbindung zu TMDB. Trägt jemand einen Kurzlink von Letterboxd ein, prüft der Server dessen Ziel. Links zu Letterboxd und TMDB führen auf fremde Seiten mit eigenen Datenschutzregeln.</p>
  <h2>Löschen</h2><p>Unter „Konto“ lässt sich das eigene Konto samt Stimmen und Reviews jederzeit löschen. In Sicherungskopien bleiben die Daten für kurze Zeit erhalten, bis diese turnusmäßig überschrieben werden.</p>
  <h2>Rechte</h2><p>Es besteht das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Außerdem ist eine Beschwerde bei einer Datenschutz-Aufsichtsbehörde möglich.</p>`)
