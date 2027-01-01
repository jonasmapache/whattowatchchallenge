import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as db from '../lib/db.mjs'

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
test('Stimmen, Gewinner und Reviews gehen nicht auf den neuen Film über', () => {
  for (const change of ["INSERT INTO votes VALUES(1,202703,'A')", "INSERT INTO votes VALUES(1,202703,'B')", "UPDATE weeks SET winner='A' WHERE n=202703",
    "INSERT INTO reviews(user_id,film_id,url,created) SELECT 1,id,'x','2027-01-20' FROM films WHERE week=202703 AND slot='A'"]) assert.equal(old(change).a().title_de, 'Shoplifters')
})
