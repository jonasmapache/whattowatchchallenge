# What to Watch Challenge

Website zur Challenge unter https://whattowatchchallenge.de. Node.js ab 22.13, ohne weitere Pakete. Daten liegen in SQLite.

## Lokal starten

- `npm run demo`: Demo mit erfundenen Daten auf http://localhost:2028
- `npm run local`: leere Seite auf http://localhost:2027
- `npm test`: Tests

Lokale Daten landen im Ordner `data` neben dem Projektordner.

## Im Webhosting

Plesk startet `_passenger.cjs` (`npm start`). Ohne `--local`, `--open` oder `--demo` gelten immer die Regeln für das Netz, auch wenn `server.mjs` direkt startet. Konten, Stimmen, TMDB-Schlüssel, Poster und Sicherungen liegen in `wtw-data` neben dem Projektordner, also außerhalb dieses Repositorys.

Der Ordner `httpdocs` muss bestehen bleiben, denn Netcup gibt ihn als Dokumentstamm fest vor. Er bleibt leer, eine `index.html` darin würde die Website verdecken.

Ohne eingetragenes Impressum ist die Seite im Netz nur nach Anmeldung sichtbar.

Was auf `main` landet, holt Plesk über einen Webhook und stellt es sofort online. Deshalb gehört nur Getestetes dorthin.
