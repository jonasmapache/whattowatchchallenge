import test from 'node:test'
import assert from 'node:assert/strict'
import * as db from '../lib/db.mjs'
import { setToday, weekStart, currentWeek, weekCount } from '../lib/time.mjs'
import { readTable } from '../lib/import.mjs'
import { profileName, reviewUrl } from '../lib/letterboxd.mjs'
setToday('2027-01-01'); db.open(':memory:')
for (let i = 1; i <= 4; i++) db.run('INSERT INTO users VALUES(?,?,?,?,0,?)', i, 'u' + i, 'x', 'lb' + i, '2027-01-01')
const vote = (w, s) => { db.run('DELETE FROM votes WHERE week=?', w); [...s].forEach((x, i) => db.run('INSERT INTO votes VALUES(?,?,?)', i + 1, w, x)) }
test('Plan: 52 Wochen, 156 Filme mit TMDB-Nummer', () => {
  assert.equal(db.weeks(2027).length, 52)
  assert.equal(db.get('SELECT count(*) n FROM films WHERE title_de IS NOT NULL AND tmdb_id IS NOT NULL').n, 156)
  assert.equal(weekStart(202752), '2027-12-27')
})
test('Abstimmung öffnet drei Wochen vorher und schließt am Montag', () => {
  assert.equal(db.monthPhase(202701).phase, 'open'); assert.equal(db.monthPhase(202702).phase, 'later'); assert.equal(currentWeek(2027), 0)
  setToday('2027-01-03'); assert.equal(db.monthPhase(202701).phase, 'open')
  setToday('2027-01-04'); assert.equal(db.monthPhase(202701).phase, 'closed'); assert.equal(currentWeek(2027), 1)
  setToday('2027-01-11'); assert.equal(db.monthPhase(202702).phase, 'open')
})
test('Gewinner und Gleichstand', () => {
  const win = s => (vote(202701, s), db.week(202701).decided)
  assert.equal(win('BBA'), 'B'); assert.equal(win('ABC'), 'A'); assert.equal(win('CB'), 'B'); assert.equal(win('CC'), 'C'); assert.equal(win(''), 'A')
  db.run("UPDATE weeks SET winner='C' WHERE n=202701"); assert.equal(win('BB'), 'C')
  setToday('2027-12-30'); db.run('UPDATE films SET title_de=NULL WHERE week=202748'); assert.equal(db.week(202748).decided, null) // ohne Kandidaten kein Gewinner
})
test('Letterboxd-Links', async () => {
  for (const s of ['name_1', '@name_1', 'letterboxd.com/name_1', 'https://letterboxd.com/name_1/']) assert.equal(profileName(s), 'name_1')
  for (const s of ['', 'a', 'https://evil.test/name', 'zwei worte']) assert.equal(profileName(s), null)
  assert.equal((await reviewUrl('letterboxd.com/Name_1/film/cube/2/?x=1', 'name_1')).url, 'https://letterboxd.com/Name_1/film/cube/2/')
  assert.equal((await reviewUrl('https://letterboxd.com/x/film/cube/', 'name_1')).error, 'owner')
  for (const s of ['javascript:alert(1)', 'https://letterboxd.com.evil.test/a/film/b/', 'https://letterboxd.com/film/cube/']) assert.equal((await reviewUrl(s, 'name_1')).error, 'url')
})
test('Kalender der Jahrgänge', () => {
  assert.deepEqual([weekStart(202501), weekStart(202601), weekStart(202701), weekStart(202801)], ['2024-12-30', '2025-12-29', '2027-01-04', '2028-01-03'])
  assert.deepEqual([2025, 2026, 2027, 2028].map(weekCount), [52, 53, 52, 52])
})
test('Startseite zeigt immer das laufende Jahr, Entwürfe nie', () => {
  db.addEdition(2028); const at = d => (setToday(d), db.currentYear())
  assert.equal(at('2028-01-05'), 2027); assert.equal(db.monthPhase(202801).phase === 'open', false)
  db.run('UPDATE editions SET live=1 WHERE year=2028')
  assert.equal(at('2027-06-01'), 2027); assert.equal(at('2028-01-02'), 2027); assert.equal(at('2028-01-03'), 2028); assert.equal(at('2030-01-01'), 2028)
  setToday('2027-12-20'); assert.equal(db.monthPhase(202801).phase, 'open')
})
test('Tabelle einlesen', () => {
  const csv = 'KW;Zeitraum;Monat;Wochenthema;Film A (Favorit);Film B;Film C;Gewinner\r\n1;x;Januar: Neustart;"Erste ""Filme""";"Alien (1979)\nIm Weltraum; hört dich niemand";"[Heat (1995, lang)](https://www.themoviedb.org/movie/949)\nEin Coup";"Tár (2022)";B\r\n2;x;Januar: Neustart;Nur Thema;;;;\r\n77;;;;;;;'
  const t = readTable(csv, 2028, 52)
  assert.equal(t.plan.length, 2); assert.equal(t.plan[0].de, 'Erste "Filme"'); assert.equal(t.plan[0].films[0].hook, 'Im Weltraum; hört dich niemand')
  assert.equal(t.plan[0].films[1].id, 949); assert.equal(t.plan[0].films[1].year, 1995)
  db.fillEdition(2028, t.plan)
  setToday('2028-01-04'); const w = db.week(202801)
  assert.equal(w.film.title_de, 'Heat'); assert.equal(w.month_de, 'Neustart')
  setToday('2028-01-12'); assert.equal(db.week(202802).themeOnly, true)
  assert.ok(readTable('a,b\n1,2', 2028, 52).error)
})
test('Archiv 2026', () => {
  db.addPlan(2026); db.run('UPDATE editions SET live=1 WHERE year=2026'); assert.equal(db.addReviews(2026), 0)
  db.run("INSERT INTO users VALUES(9,'J','x','jonasmapache',0,'2026-01-01')")
  assert.equal(db.addReviews(2026), 46); assert.equal(db.addReviews(2026), 0)
  const ws = db.weeks(2026).filter(w => w.film); assert.equal(ws.length, 52); assert.ok(ws.every(w => w.film.tmdb_id))
  assert.equal(db.week(202618).film.title_en, 'Portrait of a Lady on Fire'); assert.deepEqual(db.membersOf(2026).map(u => u.name), ['J'])
})
