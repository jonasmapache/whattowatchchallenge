// Alle Termine sind Kalendertage in Europe/Berlin, als "YYYY-MM-DD".
// Eine Woche heißt intern Jahr * 100 + Kalenderwoche, zum Beispiel 202703. Monate ebenso.
let fixedToday = null
export const setToday = d => { fixedToday = d }
export const today = () => fixedToday || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
export const yearOf = id => Math.floor(id / 100)
export const num = id => id % 100
// Kalenderwoche 1 ist die Woche mit dem 4. Januar (ISO 8601).
export const yearStart = y => { const d = `${y}-01-04`; return addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)) }
export const weekCount = y => Math.round((Date.parse(yearStart(y + 1)) - Date.parse(yearStart(y))) / (7 * 864e5))
export const weekStart = id => addDays(yearStart(yearOf(id)), (num(id) - 1) * 7)
export const weekEnd = n => addDays(weekStart(n), 6)
export const currentWeek = y => Math.floor((Date.parse(today()) - Date.parse(yearStart(y))) / (7 * 864e5)) + 1
const fmt = (lang, o) => new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', { timeZone: 'UTC', ...o })
export const day = (d, lang) => fmt(lang, { day: 'numeric', month: 'long' }).format(new Date(d))
export const weekday = (d, lang) => fmt(lang, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d))
export const range = (n, lang) => fmt(lang, { day: 'numeric', month: 'short' }).formatRange(new Date(weekStart(n)), new Date(weekEnd(n)))
