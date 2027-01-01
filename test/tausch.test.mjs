import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as db from '../lib/db.mjs'
import { setToday } from '../lib/time.mjs'

// Eine Datenbank, in der noch der alte Film steht
function old(change) {
  const file = join(mkdtempSync(join(tmpdir(), 'wtw-')), 'wtw.db')
  db.open(file)
  db.run("UPDATE films SET title_de='Shoplifters', title_en='Shoplifters', year=2018, tmdb_id=505192, slug='shoplifters', de='{}', en='{}' WHERE week=202703 AND slot='A'")
  db.run("INSERT INTO users VALUES(1,'u','x','lb',0,'2027-01-01')")
  if (change) db.run(change)
  db.open(file)
  return { file, a: () => db.get("SELECT * FROM films WHERE week=202703 AND slot='A'") }
}
test('Getauschter Film kommt in einer bestehenden Datenbank an, aber nur einmal', () => {
  const { file, a } = old()
  assert.equal(a().title_de, 'Nokan – Die Kunst des Ausklangs'); assert.equal(a().title_en, 'Departures'); assert.equal(a().tmdb_id, 16804); assert.equal(a().de, null)
  db.run("UPDATE films SET tmdb_id=505192 WHERE week=202703 AND slot='A'"); db.open(file)
  assert.equal(a().tmdb_id, 505192)
})
test('KW 45: The Guard ersetzt Kiss Kiss Bang Bang', () => {
  const { file } = old(), b = () => db.get("SELECT * FROM films WHERE week=202745 AND slot='B'")
  db.run("UPDATE films SET title_de='Kiss Kiss Bang Bang', tmdb_id=5236, de='{}' WHERE week=202745 AND slot='B'"); db.open(file)
  assert.equal(b().title_en, 'The Guard'); assert.equal(b().tmdb_id, 67913); assert.equal(b().de, null)
})
test('KW 49: Adams Äpfel ersetzt Einer nach dem anderen', () => {
  const { file } = old(), a = () => db.get("SELECT * FROM films WHERE week=202749 AND slot='A'")
  db.run("UPDATE films SET title_de='Einer nach dem anderen', tmdb_id=252822, de='{}' WHERE week=202749 AND slot='A'"); db.open(file)
  assert.equal(a().title_de, 'Adams Äpfel'); assert.equal(a().tmdb_id, 1023); assert.equal(a().de, null)
})
test('Stimmen, Gewinner und Reviews gehen nicht auf den neuen Film über', () => {
  for (const change of ["INSERT INTO votes VALUES(1,202703,'A')", "INSERT INTO votes VALUES(1,202703,'B')", "UPDATE weeks SET winner='A' WHERE n=202703",
    "INSERT INTO reviews(user_id,film_id,url,created) SELECT 1,id,'x','2027-01-20' FROM films WHERE week=202703 AND slot='A'"]) assert.equal(old(change).a().title_de, 'Shoplifters')
})
const empty53 = () => { db.run("INSERT INTO weeks VALUES(202653,202612,'','',NULL)"); for (const s of 'ABC') db.run('INSERT INTO films(week,slot) VALUES(202653,?)', s) }
test('2026 endet mit Woche 52, auch in einer bestehenden Datenbank', () => {
  const { file } = old(); setToday('2027-01-01')
  db.addPlan(2026); db.run('UPDATE editions SET live=1 WHERE year=2026')
  db.run("INSERT INTO users VALUES(9,'J','x','jonasmapache',0,'2026-01-01')"); assert.equal(db.addReviews(2026), 46)
  assert.equal(db.weeks(2026).length, 52)
  const rest = () => JSON.stringify([db.all('SELECT * FROM films WHERE week<>202653 ORDER BY id'), db.all('SELECT * FROM weeks WHERE n<>202653'), db.all('SELECT * FROM reviews')])
  const before = rest(); empty53()
  assert.equal(db.weeks(2026).length, 53); assert.equal(db.currentYear(), 2026)
  db.open(file)
  assert.equal(db.hasWeek(202653), false); assert.equal(rest(), before); assert.equal(db.currentYear(), 2027)
  empty53(); db.run("UPDATE weeks SET title_de='Extra' WHERE n=202653"); db.open(file)
  assert.equal(db.hasWeek(202653), true) // Ausgefülltes bleibt
  setToday(null)
})
