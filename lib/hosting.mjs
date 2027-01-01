// Nur im Netz: Schutz für das erste Konto und tägliche Sicherung.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as db from './db.mjs'

// Solange es kein Konto gibt, schützt ein zufälliger Einladungscode das erste, denn es bekommt die Verwaltung.
export function firstCode(data) {
  const file = join(data, 'einladungscode.txt')
  if (db.get('SELECT 1 x FROM users')) return rmSync(file, { force: true })
  db.run("INSERT INTO settings(k,v) VALUES('code',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE v=''", randomBytes(6).toString('hex'))
  writeFileSync(file, db.setting('code') + '\n', { mode: 0o600 })
}

// Eine Kopie der Datenbank pro Tag, die letzten 14 bleiben.
export function backup(data) {
  try {
    const dir = join(data, 'sicherungen'), file = join(dir, `wtw-${new Date().toISOString().slice(0, 10)}.db`)
    mkdirSync(dir, { recursive: true })
    if (existsSync(file)) return
    const part = `${file}.${process.pid}.part`
    rmSync(part, { force: true })
    db.run('VACUUM INTO ?', part)
    renameSync(part, file)
    for (const old of readdirSync(dir).filter(f => /^wtw-[\d-]+\.db$/.test(f)).sort().slice(0, -14)) rmSync(join(dir, old), { force: true })
  } catch (error) { console.error('[wtw] Sicherung fehlgeschlagen:', error) }
}
