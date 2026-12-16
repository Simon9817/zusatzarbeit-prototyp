# Regiebuch – Prototyp

Monteur schickt eine Nachricht, der Papierkram nach der Baustelle ist erledigt.
Kern: **Zusatzarbeit freigeben lassen → dokumentieren → unterschreiben → abrechnungsfertig übergeben.**

„Regiebuch“ ist ein Arbeitsname. Alle Daten in diesem Projekt sind erfunden.

## Stand: Etappe 3 (Freigabe, Kundenlink, Unterschrift, Versionen)

| Funktioniert | Platzhalter / folgt |
|---|---|
| Monteur meldet Zusatzarbeit vor Beginn, bestätigt den Entwurf, bekommt einen Freigabe-Link für den Kunden | Stunden-Wochenansicht, Suche, Export CSV/HERO, Rechnungsentwurf (Etappe 4) |
| Kunde gibt auf dem Handy frei oder lehnt ab (ohne Konto, Sie-Form); Monteur erfährt es sofort im Chat | Einstellungen: Firmendaten, Logo, Mitarbeiter, Sätze, Materialliste, Pflichtfelder (Etappe 4) |
| Regiebericht wird mit der Zusatzarbeit verknüpft. Ohne Freigabe vor Beginn: dauerhaft „ohne vorherige Freigabe“ | Tagesbericht-Ablauf und SHK-Fälle in der Breite (Etappe 4) |
| Unterschrift-Link nach Bestätigung durch den Monteur; Unterschrift gilt genau für eine Berichtsversion (Prüfsumme, Name, Zeit) | Demo-Modus mit geteiltem Bildschirm, Testsatz mit 30 Nachrichten (Etappe 5) |
| Änderung nach Unterschrift (Monteur per Nachricht oder Büro) erzeugt neue Version, alter Link wird ungültig, neue Unterschrift nötig | Automatische Erinnerung, wenn der Kunde nicht antwortet (heute: Büro markiert „Kunde antwortet nicht“) |
| Büro: Bericht bearbeiten neben den Originalnachrichten, Grund ist Pflicht; Versionsliste mit Unterschieden | Löschfunktion je Kunde/Baustelle in der Oberfläche, einstellbare Aufbewahrung (Etappe 4) |
| Heute: fehlende Freigabe, ohne vorherige Freigabe, fehlende Unterschrift, zu prüfen, abrechnungsbereit | WhatsApp (Etappe 6) |
| Zusatzarbeiten-Liste nach Status, Detail mit Entscheidung, Links (zurückziehen, neu schicken), Verlauf | |
| Fotos: Standortdaten und andere Metadaten werden vor dem Speichern entfernt; Fotos im Bericht, auf der Kundenseite und im PDF | |
| PDF mit Freigabe-Vermerk, Fotos und Unterschrift; Kunde lädt eine Kopie herunter | |

**Beispielmodus:** Ohne API-Schlüssel wertet eine einfache Mustererkennung die Nachrichten aus. Das ist keine KI und versteht nur klar formulierte Nachrichten. Jede Bot-Antwort und die Büro-Ansicht sind dann gekennzeichnet. Mit `ANTHROPIC_API_KEY` läuft die echte Auswertung mit `claude-sonnet-5-5`.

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
