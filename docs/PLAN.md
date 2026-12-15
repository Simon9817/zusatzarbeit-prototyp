# Plan Etappe 1: Prototyp „Zusatzarbeit freigeben“

Stand 16.12.2026. Gilt für die Etappen 2 bis 6. Was hier fehlt, entscheide ich und sage es dir.

## 1. Was deine Antworten ändern

- **Konten:** Ich baue und teste alles erst auf meinem Rechner, mit klar gekennzeichneten Beispielantworten statt echter KI. Am Ende von Etappe 2 brauchst du zwei kostenlose Konten, Supabase und Vercel. Damit bekommst du einen Link zum Ausprobieren. Ich schreibe dir die Klicks auf, ungefähr 20 Minuten. Für echte KI und echte Sprache kommen danach Anthropic und Mistral dazu, jeweils mit kleinem Guthaben.
- **Keine zweite SIM:** Bis Etappe 5 brauchen wir keine. Meta stellt für Entwickler eine kostenlose Testnummer bereit. Mit ihr können nur vorher eingetragene Handynummern schreiben. Für den Test bei den zwei Betrieben brauchen wir später eine eigene Nummer, zum Beispiel eine Prepaid-SIM für etwa 5 €. Das klären wir in Etappe 6.
- **Export:** Es gibt ein allgemeines CSV und ein CSV im Importformat von HERO. Wie HERO genau importiert, prüfe ich in Etappe 4 in der HERO-Dokumentation. Wenn es keinen offenen Import gibt, sage ich dir das, statt etwas zu raten.
- **Mac, kein Docker:** Das README führt dich ohne Programmierkenntnisse durch den Start. Lokal brauchst du nur Node.js.

## 2. Architektur

Eine einzige Next.js-App (App Router, TypeScript strict, Tailwind). Sie läuft auf Vercel in Frankfurt, die Daten liegen bei Supabase in Frankfurt (Postgres mit Row Level Security, Anmeldung per E-Mail-Link, privater Speicher für Fotos und PDFs, Realtime für die Live-Büroansicht).

**Weg einer Nachricht**
1. Eingang: Simulator oder WhatsApp-Webhook. Signatur prüfen, Original unverändert in `nachrichten` speichern, doppelte Zustellung über die Nachrichten-ID verwerfen, sofort „OK“ zurückgeben.
2. Verarbeitung im Hintergrund als Auftrag in `verarbeitung_jobs`. Pro Absender läuft immer nur der älteste offene Auftrag, damit die Reihenfolge stimmt. Fehler landen sichtbar im Büro und lassen sich erneut starten. Hängende Aufträge holt ein Minuten-Job in der Datenbank (pg_cron) wieder ab.
3. Sprache zu Text, dann liest die KI die Angaben in ein festes Zod-Schema. Jede Angabe trägt die Nachricht und die Textstelle, aus der sie stammt, und ob sie unsicher ist.
4. Der Code entscheidet: Er rechnet Stunden und Summen, prüft Pflichtfelder, wählt die eine nächste Rückfrage und führt die Status-Übergänge aus. Die KI ändert nie selbst einen Status.
5. Antwort an den Monteur über denselben Adapter.

**Austauschbare Adapter:** `MessagingProvider` (Simulator, WhatsApp Cloud API), `SpeechProvider` (Mistral, Beispiel), `AiProvider` (Anthropic, Beispiel), `ExportProvider` (PDF, CSV, HERO-CSV, Rechnungsentwurf). Simulator und WhatsApp gehen durch exakt dieselbe Verarbeitung.

**PDF** mit @react-pdf/renderer direkt auf dem Server, ohne Browser. **Kundenlinks** `/k/<token>`: 32 Byte Zufall, in der Datenbank nur als Hash, mit Ablaufdatum, widerrufbar, gültig für genau ein Dokument.

**KI:** `claude-sonnet-5-5` über die Anthropic-API (2 $ / 10 $ je Mio. Token, also grob 1 bis 2 Cent je Nachricht). Modellname steht in `.env`.
**Abweichung, die du kennen solltest:** Bei Anthropic direkt lässt sich die Verarbeitung nur auf „weltweit“ oder „USA“ festlegen, nicht auf die EU. Für den Prototyp mit erfundenen Daten ist das egal. Für den Echtbetrieb wäre derselbe Claude über AWS Bedrock in Frankfurt eine Option. Dank Adapter ist das eine Konfigurationsfrage. Steht in `OFFENE_RECHTSFRAGEN.md`.

## 3. Sprachdienst: zwei Anbieter im Vergleich

| | Mistral Voxtral Mini Transcribe | Deepgram Nova-3 |
|---|---|---|
| Firma | Mistral AI, Frankreich | Deepgram, USA |
| EU-Verarbeitung | EU-Endpunkt wählbar (+10 % Preis) | EU-Endpunkt seit Jan. 2026, ohne Aufpreis |
| Preis | 0,0035 $/Min., mit EU 0,0039 $ | 0,0048 $/Min. (Live), Aufnahmen günstiger |
| Start | Guthaben nötig | 200 $ Startguthaben ohne Kreditkarte |
| Deutsch | ca. 4 % Wortfehler (Herstellerangabe, alle Sprachen), Fachwortliste bis 100 Begriffe, für Deutsch „experimentell“ | Deutsch seit Sept. 2025, Fachwortliste |

**Empfehlung: Mistral.** Europäischer Anbieter mit EU-Endpunkt und am günstigsten (eine Minute Sprache kostet unter 0,5 Cent). Deepgram ist die Ausweichlösung, wenn du ohne Kreditkarte starten willst. Beide Herstellerangaben sind ungeprüft. Ich vergleiche sie in Etappe 5 mit echten Aufnahmen. Dafür brauche ich zehn Sprachnachrichten von dir oder den Betrieben, gern mit Baustellenlärm.

## 4. Datenmodell

Alle Tabellen haben `betrieb_id` und Row Level Security. Die Testsuite beweist, dass Betrieb A nichts von Betrieb B sieht.

- **Stamm:** `betriebe`, `nutzer` (Büro-Login), `mitarbeiter` (mit Handynummer, darüber erkennt der Bot den Monteur), `kunden`, `baustellen`, Stundensätze und Materialliste in den Einstellungen.
- **Eingang:** `nachrichten` (Original, nie verändert), `medien` (Fotos ohne Standortdaten, Sprachdateien), `verarbeitung_jobs`, `gespraeche` (worauf der Bot gerade eine Antwort erwartet).
- **Inhalt:** `zusatzarbeiten`, `freigaben`, `berichte` (Regie- und Tagesbericht), `bericht_versionen` (unveränderliche Kopien), `stunden`, `material`. Jede Zeile verweist auf ihre Quelle (`quelle_nachricht_id`, Textstelle, unsicher ja/nein, bestätigt von).
- **Abschluss:** `unterschriften` (Name, Zeitpunkt, Bild, SHA-256 der Berichtsversion), `kundenlinks`, `exporte`, `ereignisse` (Protokoll jeder Änderung).

**Status als feste Zustandsmaschinen im Code**, unerlaubte Übergänge werfen einen Fehler:
- Zusatzarbeit: Entwurf → beim Kunden → freigegeben / abgelehnt / keine Antwort → erledigt → unterschrieben → abrechnungsbereit → übergeben. Wird sie ohne Freigabe erledigt, bekommt sie dauerhaft die Markierung „ohne vorherige Freigabe“. Eine spätere Bestätigung heißt „nachträglich bestätigt“.
- Bericht: Entwurf → vom Monteur bestätigt → unterschrieben → vom Büro geprüft → übergeben. Jede Änderung nach der Unterschrift erzeugt eine neue Version, die neu unterschrieben werden muss. Die alte Unterschrift bleibt sichtbar.

## 5. Bildschirme

**Büro:** Anmeldung · Heute (was entschieden werden muss, nach Dringlichkeit) · Baustellen (Liste und Zeitverlauf) · Berichte (Filter, Suche, Bearbeiten neben der Originalnachricht, Versionen) · Zusatzarbeiten (Liste nach Status) · Stunden (Woche je Person und Baustelle) · Übergabe (PDF, CSV, HERO-CSV, Rechnungsentwurf) · Eingang und Fehler (erneut versuchen) · Einstellungen (Firma, Logo, Mitarbeiter, Sätze, Material, Pflichtfelder, Aufbewahrung, Löschen je Kunde und Baustelle).
**Endkunde:** Freigabe · Unterschrift · Danke mit PDF · Link abgelaufen oder widerrufen.
**Demo:** Geteilter Bildschirm mit neutralem Chat links und Büro rechts, drei geführte Szenarien, „Demo zurücksetzen“.
**PDFs:** Freigabe, Regiebericht, Tagesbericht auf A4.
Jeder Bildschirm hat gestaltete leere, ladende und fehlerhafte Zustände. Ich prüfe jeden selbst bei 390 und 1440 px.

## 6. Risiken

1. **KI liest Zahlen oder Namen falsch.** Darum gibt es immer eine Bestätigung vor dem Speichern, und der Testsatz zählt jeden erfundenen Wert. Ich melde die echten Zahlen.
2. **Sprache auf der Baustelle** (Lärm, Dialekt). Bei Unsicherheit fragt der Bot nach. Ohne echte Aufnahmen kann ich das nur mit Text testen.
3. **WhatsApp-Regeln:** Seit 15.1.2026 verbietet Meta allgemeine KI-Assistenten. Unser Bot ist an eine Aufgabe gebunden und verweist alles andere freundlich zurück. Ob das genügt, gehört zu den offenen Rechtsfragen.
4. **WhatsApp-Kosten:** Antworten innerhalb von 24 Stunden nach einer Nachricht des Monteurs sind bis 1.000 im Monat je Nummer frei, danach kosten sie. Nachrichten außerhalb dieses Fensters, etwa „Kunde hat freigegeben“ am nächsten Morgen, brauchen eine bezahlte Vorlage.
5. **Kostenlose Tarife:** Vercel kostenlos ist nur für nicht-kommerzielle Nutzung, und Supabase kostenlos pausiert nach einer Woche ohne Nutzung. Für den Test mit den Betrieben rechne mit etwa 45 $ im Monat. Die genauen Preise prüfe ich vor dem Test.
6. **Beweiswert von Freigabe und Unterschrift per Link** ist offen. Ich behaupte nirgends „rechtssicher“.
7. **Umfang:** Sechs Etappen sind viel. Wenn etwas länger dauert oder nicht klappt, sage ich es nach der Etappe offen.

## 7. Was als Nächstes passiert

Etappe 2 (Durchstich Elektro): Simulator → KI → Regiebericht → Büro-Ansicht → PDF. Danach bekommst du eine kurze Liste, was du ausprobieren sollst.

Quellen: Meta-Preise (developers.facebook.com/docs/whatsapp/pricing), Meta-Regeln für KI-Anbieter (…/whatsapp/pricing/ai-providers), Mistral-Preise (docs.mistral.ai/inference/pricing), Voxtral Transcribe 2 (mistral.ai/news/voxtral-transcribe-2), Deepgram-Preise (deepgram.com/pricing) und EU-Endpunkt (deepgram.com/learn/deepgram-eu-endpoint-now-generally-available), Anthropic Datenresidenz (platform.claude.com/docs/en/manage-claude/data-residency).
