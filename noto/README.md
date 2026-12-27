# Noto

Notizen gemeinsam schreiben, egal auf welchem Gerät. Web-App für iPhone, Android, Tablet und Computer, installierbar und offline nutzbar.

## Aufbau

- `src/sync.ts`: Abgleich einer Notiz. Der Inhalt ist ein Yjs-Dokument, dadurch lassen sich gleichzeitige und offline gemachte Änderungen verlustfrei zusammenführen.
- `src/store.ts`: Notizliste, Anmeldung und Warteschlange für Aktionen ohne Internet
- `src/editor.ts`, `src/note.tsx`, `src/home.tsx`, `src/share.tsx`: Oberfläche
- `supabase/migrations`: Datenbank. Tabellen sind nur für Mitglieder lesbar (RLS), geschrieben wird nur über geprüfte Funktionen.

## Lokal starten

Braucht Node 22 und Docker.

```
npm install
npm run db:start
npm run dev
```

E-Mails landen lokal unter http://127.0.0.1:54324.

## Tests

```
npm test                                   # Rechte und Echtzeit
npm run build:local && npm run preview     # dann in einem zweiten Fenster:
npm run test:e2e                           # drei Personen im Browser (braucht Playwright)
```

## Veröffentlichen

1. Supabase-Projekt anlegen und `supabase/migrations` einspielen (`npx supabase link`, `npx supabase db push`).
2. Unter Authentication: anonyme Anmeldung einschalten, Mindestlänge des Passworts 8, Codelänge 6.
3. Eigenen E-Mail-Versand (SMTP) eintragen. Der eingebaute ist nur zum Testen gedacht. Für „Confirm signup“, „Reset password“ und „Change email“ die Vorlage `supabase/templates/code.html` verwenden.
4. `.env.production` mit `VITE_SUPABASE_URL` und `VITE_SUPABASE_KEY` (öffentlicher „publishable“ Schlüssel, nie der geheime) anlegen.
5. `npm run build` und den Ordner `dist` hochladen.

## Noch offen

Bilder, Push-Nachrichten, Anmeldung mit Apple und Google, weitere Sprachen, Apps für App Store und Play Store.
