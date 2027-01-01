// Startdatei für Plesk (Passenger). Passenger lädt per require(), die Website ist ein ES-Modul.
import('./server.mjs').catch(error => {
  console.error('[wtw] Start fehlgeschlagen:', error)
  const text = `Die Website konnte nicht starten.\n\nNode ${process.version}\nFehler ${error.code || error.name}\n\nEinzelheiten stehen in Plesk unter Protokolle.\n`
  require('node:http').createServer((req, res) => {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    res.end(text)
  }).listen(process.env.PORT || 2027, '127.0.0.1')
})
