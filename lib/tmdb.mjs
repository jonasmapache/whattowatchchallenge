// Filmdaten von The Movie Database: Suche, Abgleich, deutsche und englische Fassung.
import { mkdirSync, existsSync, createReadStream } from 'node:fs'
import { writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import * as db from './db.mjs'

const API = process.env.TMDB_API || 'https://api.themoviedb.org/3'
const IMG = process.env.TMDB_IMG || 'https://image.tmdb.org/t/p'
export const status = { running: false, done: 0, total: 0, error: '' }

export async function api(path, params = {}, key = db.tmdbKey()) {
  const u = new URL(API + path)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  const headers = { accept: 'application/json' }
  if (key.length > 60) headers.authorization = 'Bearer ' + key
  else u.searchParams.set('api_key', key)
  for (let i = 0; ; i++) {
    const r = await fetch(u, { headers, signal: AbortSignal.timeout(15000) })
    if (r.status === 429 && i < 4) { await new Promise(s => setTimeout(s, 1000 * (i + 1))); continue }
    if (r.status === 401) throw new Error('KEY')
    if (!r.ok) throw new Error('TMDB ' + r.status)
    return r.json()
  }
}

const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '')

export async function match(f) {
  const names = [norm(f.title_de), norm(f.title_en)]
  const seen = new Map()
  for (const [query, language] of [[f.title_de, 'de-DE'], [f.title_en, 'en-US']]) {
    for (const extra of [{ primary_release_year: f.year }, {}]) {
      const { results = [] } = await api('/search/movie', { query, language, include_adult: 'false', ...extra })
      for (const r of results) {
        const off = Math.abs(+(r.release_date || '0').slice(0, 4) - f.year)
        if (off > 1) continue
        const exact = names.includes(norm(r.title)) || names.includes(norm(r.original_title))
        const score = (exact ? 1000 : 0) - off * 100 + Math.min(r.popularity || 0, 90)
        if (!seen.has(r.id) || seen.get(r.id).score < score) seen.set(r.id, { id: r.id, score, sure: exact })
      }
      if ([...seen.values()].some(x => x.sure)) break
    }
    if ([...seen.values()].some(x => x.sure)) break
  }
  return [...seen.values()].sort((a, b) => b.score - a.score)[0]
}

const pick = d => ({
  title: d.title, original: d.original_title, year: +(d.release_date || '').slice(0, 4) || null, runtime: d.runtime || null,
  overview: d.overview || '', tagline: d.tagline || '', poster: d.poster_path, backdrop: d.backdrop_path,
  genres: (d.genres || []).slice(0, 3).map(g => g.name), directors: (d.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name)
})

export async function load(filmId, tmdbId, sure) {
  const [de, en] = await Promise.all(['de-DE', 'en-US'].map(language => api('/movie/' + tmdbId, { language, append_to_response: 'credits' })))
  db.run('UPDATE films SET tmdb_id=?, sure=?, de=?, en=? WHERE id=?', tmdbId, sure ? 1 : 0, JSON.stringify(pick(de)), JSON.stringify(pick(en)), filmId)
  return { de: pick(de), en: pick(en) }
}

export async function syncAll(force = false) {
  if (status.running) return
  const todo = db.all(`SELECT * FROM films WHERE title_de IS NOT NULL ${force ? '' : 'AND de IS NULL'}`)
  Object.assign(status, { running: true, done: 0, total: todo.length, error: '' })
  const worker = async () => {
    for (let f; (f = todo.shift());) {
      try {
        const hit = f.tmdb_id ? { id: f.tmdb_id, sure: f.sure } : await match(f)
        if (hit) {
          const d = await load(f.id, hit.id, hit.sure)
          if (Math.abs((d.de.year || 0) - f.year) > 1) db.run('UPDATE films SET sure=0 WHERE id=?', f.id)
        }
      } catch (e) {
        status.error = e.message
        if (e.message === 'KEY') todo.length = 0
      }
      status.done++
    }
  }
  try { await Promise.all([1, 2, 3, 4, 5].map(worker)) } finally { status.running = false }
}

// Bilder laufen über den eigenen Server: schneller, und Besucher rufen nichts direkt bei TMDB ab.
const pending = new Map()
export async function image(dir, size, file) {
  const path = join(dir, `${size}-${file}`)
  if (!existsSync(path)) {
    if (!pending.has(path)) pending.set(path, (async () => {
      mkdirSync(dir, { recursive: true })
      const r = await fetch(`${IMG}/${size}/${file}`, { signal: AbortSignal.timeout(20000) })
      if (!r.ok) throw new Error('IMG ' + r.status)
      await writeFile(path + '.part', Buffer.from(await r.arrayBuffer()))
      await rename(path + '.part', path)
    })().finally(() => pending.delete(path)))
    await pending.get(path)
  }
  return createReadStream(path)
}
