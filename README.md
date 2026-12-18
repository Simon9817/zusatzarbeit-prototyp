# Regiebuch – Prototyp

Monteur schickt eine Nachricht, der Papierkram nach der Baustelle ist erledigt.
Kern: **Zusatzarbeit freigeben lassen → dokumentieren → unterschreiben → abrechnungsfertig übergeben.**

„Regiebuch“ ist ein Arbeitsname. Alle Daten in diesem Projekt sind erfunden.

## Stand: Etappe 5 plus Ergänzungen vom 18.12. (ohne WhatsApp)

**Vorführung starten:** anmelden, oben **Vorführung** klicken. Links stehen die Schritte und das Handy des Monteurs, rechts das Büro. Ein Klick auf „Senden“ schickt die nächste Nachricht. Links aus dem Chat (Freigabe, Unterschrift) öffnen rechts die Seite, die der Kunde auf seinem Handy sieht. **Demo zurücksetzen** stellt den eigenen Demo-Betrieb wieder auf den Ausgangszustand (geht nur bei den erfundenen Demo-Betrieben).

| Funktioniert | Platzhalter / folgt |
|---|---|
| Vorführung mit geteiltem Bildschirm: Elektro „Zusatzarbeit mit Freigabe“ und „Tagesbericht mit Behinderung“, SHK „Rohrschaden ohne Kunde vor Ort“ und „Tagesbericht mit Behinderung“ | WhatsApp (Etappe 6, baut ein Partner; Anleitung in [`docs/WHATSAPP_ANSCHLUSS.md`](docs/WHATSAPP_ANSCHLUSS.md)) |
| „Demo zurücksetzen“ auf Knopfdruck, auch online, inklusive Fotos | Echte KI und Spracherkennung: Code fertig, aber online noch kein Schlüssel eingetragen |
| KI-Prüfung: 30 erfundene Testnachrichten, zählt Fehler und jeden erfundenen Wert (`npm run eval` oder Einstellungen → KI-Prüfung) | Anmeldung per E-Mail-Link: verschoben, braucht einen eigenen Mail-Versand (SMTP) bei Supabase |
| Sprachtest: bis zu 10 echte Sprachnachrichten gegen Mistral und/oder Deepgram, mit Wortfehlern und Trefferquote bei Zahlen und Fachwörtern (Einstellungen → Sprachtest) | Kein „HERO-Format“: HERO hat keinen offenen Datei-Import für Stunden und Material (siehe Übergabe) |
| Frist für Freigaben: antwortet der Kunde nicht innerhalb der eingestellten Stunden, steht die Zusatzarbeit auf „Keine Antwort“ und der Monteur bekommt Bescheid (Einstellungen → Frist) | Suche läuft über höchstens 500 Berichte je Abfrage |
| Minuten-Job in der Datenbank: startet hängengebliebene Auswertungen neu und prüft die Fristen | |
| Freigabe als eigenes PDF, für den Kunden nach seiner Entscheidung und im Büro unter der Zusatzarbeit | |
| Alles aus Etappe 3 und 4: Freigabe, Regiebericht, Unterschrift je Version, Baustellen, Berichte, Stunden, Übergabe (CSV, Rechnungsentwurf), Einstellungen, Löschen, Aufbewahrung, Eingang | |

**Was „erfunden“ in der KI-Prüfung heißt:** eine Uhrzeit, Dauer, Pause oder Menge, die weder in der Nachricht steht noch erwartet wird; ein Material, dessen Bezeichnung nicht in der Nachricht vorkommt; eine Person, die nicht genannt ist; eine Baustelle, obwohl keine passt. Eine Menge muss im selben Satzteil wie das Material stehen. Falsch gelesene Werte („bis vier“ als 04:00 statt 16:00) zählen ebenfalls als erfunden, weil sie so nicht in der Nachricht stehen. Stand im Beispielmodus (ohne KI): 80,6 % der Prüfpunkte richtig, 1 erfundener Wert.

**Beispielmodus:** Ohne API-Schlüssel wertet eine einfache Mustererkennung die Nachrichten aus. Das ist keine KI und versteht nur klar formulierte Nachrichten. Jede Bot-Antwort und die Büro-Ansicht sind dann gekennzeichnet. Mit `ANTHROPIC_API_KEY` läuft die echte Auswertung mit `claude-sonnet-5-5`. Für Sprachnachrichten `MISTRAL_API_KEY` und/oder `DEEPGRAM_API_KEY`. Alle Schlüssel in Vercel als **Secret** eintragen, danach **Redeploy**.

## Ausprobieren (online, ohne Programmierkenntnisse, ca. 15 Minuten)

Du brauchst zwei kostenlose Konten. Beide kannst du mit deinem GitHub-Konto anlegen.

**1. Datenbank bei Supabase**
1. Auf [supabase.com](https://supabase.com) mit GitHub anmelden, **New project** anlegen. Region: **Frankfurt (eu-central-1)**. Datenbank-Passwort notieren.
2. Links **SQL Editor** öffnen, den gesamten Inhalt der Datei [`supabase/setup.sql`](supabase/setup.sql) einfügen, **Run** klicken. Es muss „Success“ erscheinen.
3. Links **Project Settings → API Keys** öffnen. Dort stehen die **Project URL**, der **Publishable key** und der **Secret key**. Das Fenster offen lassen.

**2. App bei Vercel**
1. Auf [vercel.com](https://vercel.com) mit GitHub anmelden, **Add New → Project**, das Repository `zusatzarbeit-prototyp` importieren.
2. Unter **Environment Variables** eintragen:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = Publishable key
   - `SUPABASE_SECRET_KEY` = Secret key
   - `VERARBEITUNG_SCHLUESSEL` kann fehlen; dann wird er aus dem Secret key abgeleitet.
   - `APP_URL` weglassen: Auf Vercel wird die Adresse automatisch erkannt. Nur bei einer eigenen Domain eintragen.
3. **Deploy** klicken und warten, bis die Adresse erscheint.

**Update auf eine neue Etappe:** Im Supabase **SQL Editor** die neue Datei aus `supabase/migrations/` einspielen (Etappe 4: `20261216000400_breite.sql`; Etappe 5 braucht keine neue Datei; Ergänzungen vom 18.12.: `20261218000500_zeitplan.sql`). Damit der Minuten-Job die App erreicht, danach einmal im SQL Editor ausführen: `insert into public.system_einstellungen(schluessel, wert) values ('app_url', 'https://<deine-adresse>') on conflict (schluessel) do update set wert = excluded.wert;` Vorhandene Daten bleiben erhalten. `/einrichten` funktioniert nur bei leerer Datenbank; zum Zurücksetzen der Demo den Knopf in der Vorführung nehmen.

**3. Demo-Daten**
Öffne `https://<deine-adresse>/einrichten` und klicke **Demo-Daten anlegen**. Danach anmelden:

- Elektro: `buero@elektro-kraemer.test` / `Demo-Elektro-2026!`
- SHK: `buero@sommer-haustechnik.test` / `Demo-SHK-2026!`

## Für Entwickler: lokal starten

Voraussetzungen: Node.js 22, Docker (für die lokale Supabase).

```bash
npm install
npm run db:start          # lokale Supabase, Schema wird angelegt
cp .env.example .env.local  # Werte aus `npx supabase status` eintragen
npm run demo:reset        # Demo-Betriebe anlegen
npm run dev               # http://localhost:3000
```

Tests:

```bash
npm test                  # Fachkern + Mandantentrennung (braucht lokale Supabase)
npm run test:e2e          # Kernablauf im Browser, Desktop 1440 px und Handy 390 px
npm run eval              # 30 Testnachrichten, zählt Fehler und erfundene Werte (ohne Schlüssel: Beispielmodus)
```

Ergebnis Etappe 3: 63 Unit- und Integrationstests, 16 Browser-Tests (8 Abläufe je bei 1440 px und 390 px) grün.

## Aufbau

```
src/lib/domain/        Zustandsmaschinen, Zeitrechnung, Prüfsumme, Zahlenprüfung
src/lib/ki/            Schema und Anweisung für die KI-Auswertung
src/lib/providers/     austauschbare Adapter: ai/, speech/, messaging/
src/lib/verarbeitung/  Eingang (Dubletten), Auftragsreihenfolge, Dialog, Bericht, Zusatzarbeit, Kundenlinks, Unterschrift, Fotos
src/lib/pdf/           PDF Regiebericht
src/app/(buero)/       Büro-Oberfläche
src/app/k/[token]/     Kundenseite (Freigabe, Unterschrift, PDF-Kopie), ohne Konto
supabase/migrations/   Datenbankschema mit Row Level Security
tests/                 unit/, integration/ (Mandanten), e2e/ (Playwright)
docs/PLAN.md           Plan aus Etappe 1
OFFENE_RECHTSFRAGEN.md Was vor dem Echtbetrieb anwaltlich zu klären ist
```

Regeln im Code, die nicht verhandelbar sind:
- Die KI liest nur ab. Stunden, Pausen, Summen rechnet `src/lib/domain/zeit.ts`.
- Jede Angabe muss mit ihrem wörtlichen Zitat in der Nachricht stehen, und jede Zahl muss im Zitat vorkommen. Sonst wird sie verworfen und nachgefragt (`src/lib/domain/zahlen.ts`).
- Originalnachrichten und Berichtsversionen sind per Datenbank-Trigger unveränderlich.
- Statuswechsel nur über `src/lib/domain/zustaende.ts`.
- Kundenlinks: 32 Zufallsbytes, gespeichert wird nur der Hash. Freigabe-Link 7 Tage, Unterschrift-Link 14 Tage gültig, jederzeit zurückziehbar, genau ein Dokument.
- Erst wenn der Monteur bestätigt hat, entsteht ein Link für den Kunden.
- „Ohne vorherige Freigabe“ kann per Datenbank-Trigger nicht zurückgesetzt werden. Freigaben und Unterschriften sind unveränderlich.
