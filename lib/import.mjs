// Liest eine Jahresplan-Tabelle ein (CSV-Export oder aus der Tabelle kopierte Zellen).
// Spalten wie im Plan 2027: KW, Monat, Wochenthema, Film A, Film B, Film C, wahlweise Gewinner.
const MONTHS = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember']

export function rows(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const head = text.split('\n')[0], sep = ['\t', ';', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0]
  const out = []; let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false }
    else if (c === '"' && !cell) quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); out.push(row) }
  return out.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean))
}

function film(cell) {
  const [first, ...rest] = cell.split('\n').map(s => s.trim()).filter(Boolean)
  // "Titel (2016, Italien)", auch als Markdown-Link zu TMDB
  const link = first?.match(/^\[(.+)\]\((.+)\)$/), head = link ? link[1] : first
  const m = head?.match(/^(.+?)\s*\((\d{4})[^)]*\)$/)
  if (!m) return null
  const id = +(link?.[2] || rest.join(' ')).match(/themoviedb\.org\/movie\/(\d+)/)?.[1] || undefined
  return { de: m[1], year: +m[2], id, hook: rest.filter(x => !/^https?:/.test(x)).join(' ') }
}

export function readTable(text, year, weekCount) {
  const [head, ...data] = rows(text)
  if (!head) return { error: 'Die Tabelle ist leer.' }
  const col = (...names) => head.findIndex(h => names.some(n => h.toLowerCase().startsWith(n)))
  const c = { n: col('kw', 'woche'), month: col('monat'), de: col('wochenthema', 'thema'), en: col('englisch', 'theme'), a: col('film a'), b: col('film b'), c: col('film c'), win: col('gewinner') }
  if (c.n < 0 || c.de < 0) return { error: 'In der ersten Zeile fehlen die Spalten „KW“ und „Wochenthema“.' }
  const plan = [], notes = [], seen = new Set()
  for (const r of data) {
    const n = parseInt(r[c.n], 10)
    if (!(n >= 1 && n <= weekCount)) { notes.push(`Zeile mit KW „${r[c.n]}“ übersprungen`); continue }
    if (seen.has(n)) { notes.push(`Woche ${n} steht doppelt da, die erste Zeile zählt`); continue }
    seen.add(n)
    const [mName, ...mTitle] = (r[c.month] || '').split(':'), m = MONTHS.indexOf(mName.trim().toLowerCase()) + 1
    const films = ['a', 'b', 'c'].map(k => c[k] < 0 ? null : film(r[c[k]] || ''))
    const some = films.filter(Boolean).length
    if (some && some < 3) notes.push(`Woche ${n}: nur ${some} von 3 Filmen erkannt`)
    plan.push({ id: year * 100 + n, month: m ? { m, de: mTitle.join(':').trim() } : undefined, de: r[c.de] || '', en: c.en < 0 ? '' : r[c.en], films, winner: /^[ABC]$/.test(r[c.win] || '') ? r[c.win] : null })
  }
  if (!plan.length) return { error: 'Keine Zeile mit einer gültigen Kalenderwoche gefunden.' }
  if (plan.length < weekCount) notes.push(`${plan.length} von ${weekCount} Wochen in der Tabelle`)
  return { plan, notes }
}
