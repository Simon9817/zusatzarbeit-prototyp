# Regiebuch – Prototyp

Monteur schickt eine Nachricht, der Papierkram nach der Baustelle ist erledigt.
Kern: **Zusatzarbeit freigeben lassen → dokumentieren → unterschreiben → abrechnungsfertig übergeben.**

„Regiebuch“ ist ein Arbeitsname. Alle Daten in diesem Projekt sind erfunden.

## Stand: Etappe 2 (Durchstich Elektro)

| Funktioniert | Platzhalter / folgt |
|---|---|
| Chat-Simulator: Monteur schreibt, Bot fragt nach, fasst zusammen, Monteur bestätigt | Freigabe-Link und Unterschrift des Kunden (Etappe 3) |
| Regiebericht mit Zeit, Material, Korrekturen („es waren 20 Meter, nicht 18“) | Bearbeiten im Büro, Versionsvergleich (Etappe 3) |
| Mehrdeutige Baustelle: Auswahl 1–3 | Tagesbericht, Stunden, Suche, Export CSV/HERO, Einstellungen (Etappe 4) |
| Büro: „Heute“ und Bericht neben der Originalnachricht, live aktualisiert | Demo-Modus mit geteiltem Bildschirm, Testsatz (Etappe 5) |
| Jede Angabe verweist auf ihre Textstelle in der Originalnachricht | Fotos im Bericht (Etappe 3/4) |
| PDF des Regieberichts (A4) mit Version und Prüfsumme | WhatsApp (Etappe 6) |
| Betriebe getrennt durch Row Level Security, per Test belegt | |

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
   - `VERARBEITUNG_SCHLUESSEL` = eine lange beliebige Zeichenfolge (mind. 16 Zeichen)
   - `APP_URL` = später die Adresse von Vercel (kann zunächst leer bleiben)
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

Ergebnis Etappe 2: 54 Unit- und Integrationstests, 8 Browser-Tests grün.

## Aufbau

```
src/lib/domain/        Zustandsmaschinen, Zeitrechnung, Prüfsumme, Zahlenprüfung
src/lib/ki/            Schema und Anweisung für die KI-Auswertung
src/lib/providers/     austauschbare Adapter: ai/, speech/, messaging/
src/lib/verarbeitung/  Eingang (Dubletten), Auftragsreihenfolge, Dialog mit dem Monteur, Bericht
src/lib/pdf/           PDF Regiebericht
src/app/(buero)/       Büro-Oberfläche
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
