// Beispieldaten für die Demo: 2027 ist erfunden, 2026 stammt von Jonas.
import { randomUUID } from 'node:crypto'
import * as db from './db.mjs'
export const DEMO_DAY = '2027-03-17'
const PEOPLE = [['Demo', 'demo_konto'], ['Mia', 'mia_beispiel'], ['Ben', 'ben_beispiel'], ['Lale', 'lale_beispiel']]
const QUOTES = ['Ich wollte nur kurz reinschauen und saß dann bis zum Abspann da.', 'Hätte ich mir allein nie ausgesucht. Genau dafür mache ich hier mit.', 'Die letzten zehn Minuten haben alles gedreht.', 'Schön anzusehen, aber mir fehlte eine Figur, an der ich hänge.', 'Direkt auf die Liste der Filme, die ich weiterempfehle.', 'Beim zweiten Mal noch besser als in meiner Erinnerung.', 'Nicht ganz mein Humor, aber ich verstehe die Liebe dafür.', 'Nach der Hälfte hatte ich vergessen, dass ich eigentlich müde war.']
export function fillDemo() {
  people(); archive()
}

// 2026 ist echt: Jonas' Liste mit Wertungen und Review-Links
function archive() {
  if (!db.get('SELECT 1 x FROM films WHERE week/100=2026 AND title_de IS NOT NULL')) { db.addPlan(2026); db.run('UPDATE editions SET live=1 WHERE year=2026') }
  if (db.setting('archive2026')) return
  if (!db.get("SELECT 1 x FROM users WHERE letterboxd='jonasmapache'")) {
    const name = db.get("SELECT 1 x FROM users WHERE name='Jonas'") ? 'Jonas 2026' : 'Jonas'
    db.run('INSERT INTO users(name,pw,letterboxd,is_admin,created) VALUES(?,?,?,1,?)', name, db.hashPw('popcorn2027'), 'jonasmapache', '2026-01-01')
  }
  db.addReviews(2026)
  db.setSetting('archive2026', '1')
}

function people() {
  if (db.get('SELECT 1 x FROM users')) return
  db.tx(() => {
    PEOPLE.forEach(([n, l], i) => db.run('INSERT INTO users(name,pw,letterboxd,is_admin,created) VALUES(?,?,?,?,?)', n, db.hashPw(i ? randomUUID() : 'popcorn2027'), l, i ? 0 : 1, '2027-01-02'))
    for (let n = 1; n <= 12; n++) [1, 2, 3, 4].forEach(u => { if ((n * 5 + u * 3) % 11) db.run('INSERT INTO votes VALUES(?,?,?)', u, 202700 + n, 'ABC'[(n * n + u * (n % 3 + 1)) % 3]) })
    for (let n = 13; n <= 17; n++) [2, 3, 4].forEach(u => { if ((n + u) % 4) db.run('INSERT INTO votes VALUES(?,?,?)', u, 202700 + n, 'ABC'[(n * u + 1) % 3]) })
  })
  let k = 0
  for (let n = 1; n <= 10; n++) for (const u of [2, 3, 4, 1]) {
    k++
    if ((n * 7 + u * 5) % 9 < 2 || (n === 10 && u === 1)) continue
    db.run('INSERT INTO reviews(user_id,film_id,url,rating,quote,created) VALUES(?,?,?,?,?,?)', u, db.week(202700 + n).film.id, 'https://letterboxd.com/', [3.5, 4, 2.5, 4.5, 3, 5, 4][k % 7], k % 3 === 2 ? null : QUOTES[k * 3 % 8], '2027-03-01')
  }
}
