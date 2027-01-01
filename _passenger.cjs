// Startdatei für Plesk (Passenger). Passenger lädt per require(), die Website ist ein ES-Modul.
const { join } = require('node:path')
const fs = require('node:fs')
// Der Datenordner liegt neben dem App-Ordner, damit ein Update ihn nie überschreibt.
const DATA = process.env.WTW_DATA ||= join(__dirname, '..', 'wtw-data')
process.env.WTW_HTTPS ||= '1'
// Im Netz: geschlossen, bis unter Verwaltung ein Impressum eingetragen ist.
process.env.WTW_HOSTED ||= '1'

// Solange es kein Konto gibt, schützt ein zufälliger Einladungscode das erste, denn es bekommt die Verwaltung.
function firstCode(db) {
  const file = join(DATA, 'einladungscode.txt')
  if (db.get('SELECT 1 x FROM users')) return fs.rmSync(file, { force: true })
  const code = require('node:crypto').randomBytes(6).toString('hex')
  db.run("INSERT INTO settings(k,v) VALUES('code',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE v=''", code)
  fs.writeFileSync(file, db.setting('code') + '\n', { mode: 0o600 })
}

// Eine Kopie der Datenbank pro Tag, die letzten 14 bleiben.
function backup(db) {
  try {
    const dir = join(DATA, 'sicherungen'), file = join(dir, `wtw-${new Date().toISOString().slice(0, 10)}.db`)
    fs.mkdirSync(dir, { recursive: true })
    if (fs.existsSync(file)) return
    const part = `${file}.${process.pid}.part`
    fs.rmSync(part, { force: true })
    db.run('VACUUM INTO ?', part)
    fs.renameSync(part, file)
    for (const old of fs.readdirSync(dir).filter(f => /^wtw-[\d-]+\.db$/.test(f)).sort().slice(0, -14)) fs.rmSync(join(dir, old), { force: true })
  } catch (error) { console.error('[wtw] Sicherung fehlgeschlagen:', error) }
}

async function main() {
  await import('./server.mjs')
  const db = await import('./lib/db.mjs')
  firstCode(db)
  backup(db)
  setInterval(backup, 36e5, db).unref()
}

main().catch(error => {
  console.error('[wtw] Start fehlgeschlagen:', error)
  const text = `Die Website konnte nicht starten.\n\nNode ${process.version}\nFehler ${error.code || error.name}\n\nEinzelheiten stehen in Plesk unter Protokolle.\n`
  require('node:http').createServer((req, res) => {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    res.end(text)
  }).listen(process.env.PORT || 2027, '127.0.0.1')
})
