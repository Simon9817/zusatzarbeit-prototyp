# Regiebuch – Prototyp

Monteur schickt eine Nachricht, der Papierkram nach der Baustelle ist erledigt.
Kern: **Zusatzarbeit freigeben lassen → dokumentieren → unterschreiben → abrechnungsfertig übergeben.**

„Regiebuch“ ist ein Arbeitsname. Alle Daten in diesem Projekt sind erfunden.

## Stand: Etappe 4 (Breite: Büro-Ansichten, Export, Einstellungen, Tagesbericht, SHK)

| Funktioniert | Platzhalter / folgt |
|---|---|
| Kernablauf aus Etappe 3: Freigabe vor Beginn, Regiebericht, Unterschrift je Version, Korrektur mit neuer Version | Demo-Modus mit geteiltem Bildschirm, Testsatz mit 30 Nachrichten, `npm run eval` (Etappe 5) |
| Chat: Tagesbericht mit Behinderung, „Was fehlt noch?“, „Zeig mir heute“, „Letzten Eintrag ändern“ (bis 14 Tage zurück) | Automatische Erinnerung, wenn der Kunde nicht antwortet |
| Baustellen: Liste, neue Baustelle mit Kunde, Verlauf mit Originalnachrichten, Fotos, Berichten, Zusatzarbeiten, Summen | WhatsApp (Etappe 6) |
| Berichte: Filter (Status, Art, Monteur, Baustelle, Zeitraum) und Suche über Arbeit, Kunde, Material | Kein „HERO-Format“: HERO hat keinen offenen Datei-Import für Stunden und Material (siehe Übergabe) |
| Stunden: Woche je Person und je Baustelle, CSV der Woche | Suche läuft über höchstens 500 Berichte je Abfrage (für einen Kleinbetrieb ausreichend) |
| Übergabe: allgemeine CSV (Semikolon, Dezimalkomma), Rechnungsentwurf als PDF (netto, ohne Steuer), Bericht-PDFs, „als übergeben markieren“, Export-Verlauf | |
| Einstellungen: Firma, Logo, Mitarbeiter (Handynummer, Personalnummer, Satz, deaktivieren), Materialliste mit Preis und Artikelnummer, Pflichtfelder, Aufbewahrung | |
| Löschen je Baustelle und je Kunde (mit Fotos, Unterschriften, Originalnachrichten); Aufbewahrungsfrist wird automatisch angewendet | |
| Eingang: alle Originalnachrichten mit Verarbeitungsstand, Fehler erneut versuchen | |
| Demo-Daten mit erfundenem Verlauf der letzten zwei Wochen für Elektro und SHK | |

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

**Update auf eine neue Etappe:** Im Supabase **SQL Editor** die neue Datei aus `supabase/migrations/` einspielen (Etappe 4: `20261216000400_breite.sql`). Vorhandene Daten bleiben erhalten. `/einrichten` funktioniert nur bei leerer Datenbank; ein Knopf zum Zurücksetzen der Demo folgt in Etappe 5.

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
