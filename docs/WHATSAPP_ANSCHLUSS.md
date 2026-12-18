# WhatsApp anschließen (Etappe 6)

Für den Entwickler, der den WhatsApp-Kanal baut. Alles hinter dem Eingang ist fertig und getestet:
Simulator und WhatsApp laufen durch **exakt dieselbe Verarbeitung**. Gebaut werden müssen nur
der Eingang (Webhook) und der Ausgang (Senden).

## Wie eine Nachricht heute läuft (Simulator)

`src/app/api/simulator/route.ts` ist die Vorlage für den Webhook:

1. Eingabe prüfen und den Absender bestimmen.
2. `nachrichtAnnehmen(admin, eingang)` aus `src/lib/verarbeitung/eingang.ts` speichert das Original
   unverändert in `nachrichten`, verwirft doppelte Zustellung (gleiche `anbieterId` je Kanal)
   und legt einen Auftrag in `verarbeitung_jobs` an. Rückgabe: `angenommen`, `doppelt` oder `unbekannt`
   (Nummer gehört zu keinem aktiven Mitarbeiter).
3. Fotos und Sprachnachrichten mit `medienAblegen(admin, {...})` aus `src/lib/verarbeitung/medien.ts`
   ablegen. Fotos werden dabei von Standortdaten befreit.
4. Sofort antworten und mit `after(() => auftraegeAbarbeiten(admin))` im Hintergrund verarbeiten.
   Bleibt ein Auftrag liegen, holt ihn der Minuten-Job (`/api/verarbeitung/weckruf`) ab.

## Was für WhatsApp zu bauen ist

### Eingang: `src/app/api/whatsapp/route.ts` (neu)

- `GET`: Webhook-Bestätigung von Meta (`hub.mode`, `hub.verify_token`, `hub.challenge`).
- `POST`: Signatur `X-Hub-Signature-256` mit dem App-Secret prüfen (HMAC-SHA256 über den
  **rohen** Body, `timingSafeEqual`). Ohne gültige Signatur: 401.
- Je Nachricht im Payload auf `Eingang` abbilden (`src/lib/verarbeitung/eingang.ts`, Zod-Schema):
  - `kanal: "whatsapp"`, `anbieterId`: die WhatsApp-Nachrichten-ID (`wamid…`)
  - `von`: Nummer im Format `+49…` (Meta liefert sie ohne `+`; `telefonNormalisieren` in `src/lib/domain/telefon.ts`)
  - `typ`: `text` | `sprache` (audio/voice) | `bild` (image)
- Medien bei Meta herunterladen (Media-ID → URL → Datei, mit Token) und mit `medienAblegen` speichern.
- Status-Updates (sent/delivered/read) können ignoriert werden.
- Meta erwartet schnell ein 200. Darum die Verarbeitung immer per `after()`.

### Ausgang: `src/lib/providers/messaging/whatsapp.ts` (neu)

Schnittstelle `MessagingProvider` in `src/lib/providers/messaging/types.ts`:

```ts
interface MessagingProvider {
  readonly kanal: "simulator" | "whatsapp";
  senden(nachricht: Ausgehend): Promise<{ anbieterId: string }>;
}
```

- `senden` schickt `text` an `an` (Nummer `+49…`) über die Cloud API und gibt die `wamid` zurück.
- In `src/lib/providers/index.ts` wirft `messagingProvider("whatsapp")` heute absichtlich einen Fehler.
  Dort den neuen Provider zurückgeben.
- Welcher Kanal benutzt wird, entscheidet `anMonteurSenden` (`src/lib/verarbeitung/senden.ts`):
  der Kanal der letzten eingehenden Nachricht des Monteurs. Speichern der ausgehenden Nachricht
  in `nachrichten` macht `anMonteurSenden` selbst.

### 24-Stunden-Fenster

Freie Antworten gehen nur innerhalb von 24 Stunden nach der letzten Nachricht des Monteurs.
Diese Nachrichten können außerhalb davon liegen und brauchen eine **genehmigte Vorlage**:

- „Freigabe da / abgelehnt“ (`freigabeEntscheiden` in `src/lib/verarbeitung/zusatz.ts`)
- „Kunde hat noch nicht entschieden“ (`keineAntwort`, auch automatisch über `fristenPruefen`)
- „Kunde hat unterschrieben“ (`src/lib/verarbeitung/unterschrift.ts`)

Vorschlag: `Ausgehend` um ein optionales Feld `vorlage?: { name: string; parameter: string[] }`
erweitern und es an diesen drei Stellen mitgeben. Der WhatsApp-Provider nimmt die Vorlage,
wenn das Fenster zu ist, sonst den Text. Der Simulator ignoriert das Feld.

### Umgebungsvariablen (in `.env.example` und `src/lib/env.ts` ergänzen)

`WHATSAPP_TOKEN`, `WHATSAPP_TELEFON_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`.
Nur serverseitig, nie mit `NEXT_PUBLIC_`.

## Regeln aus der Spezifikation

- Keine personenbezogenen Inhalte in Logs (nur IDs und Fehlerarten).
- Schlüssel nur in `.env` bzw. Vercel, nie im Code.
- Meta-Regeln für KI-Assistenten (seit 15.1.2026) und WhatsApp im Betrieb stehen in `OFFENE_RECHTSFRAGEN.md`.

## Testen

- `npm test` (Fachkern, Mandantentrennung, Zeitplan) und `npm run test:e2e` (Browser) müssen grün bleiben.
- Für den Webhook einen Test wie `tests/integration/etappe4.test.ts` anlegen: Payload mit gültiger
  und ungültiger Signatur, doppelte Zustellung, unbekannte Nummer, Sprachnachricht.
- Bitte auf einem eigenen Zweig arbeiten und als Pull Request einreichen.
