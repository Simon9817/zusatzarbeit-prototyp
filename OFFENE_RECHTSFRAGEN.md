# Offene Rechtsfragen vor dem Echtbetrieb

Dieser Prototyp ist nicht anwaltlich geprüft. Nirgends wird behauptet, er sei „rechtssicher“ oder „DSGVO-konform“.
Folgende Punkte muss eine Anwältin oder ein Anwalt (IT-/Datenschutzrecht, Baurecht) vor dem Einsatz mit echten Daten klären.

## WhatsApp im Betrieb
- Darf ein Betrieb Monteure anweisen, ihr privates Handy und WhatsApp für Arbeitsberichte zu nutzen? Freiwilligkeit, Kostenerstattung, Mitbestimmung (Betriebsrat, § 87 Abs. 1 Nr. 6 BetrVG).
- Meta-Geschäftsbedingungen: Seit 15.01.2026 untersagt Meta allgemeine KI-Assistenten auf der WhatsApp Business Platform. Unser Bot ist auf Baustellenberichte beschränkt. Fällt er sicher nicht unter das Verbot?
- Wer ist Vertragspartner von Meta (wir oder der Betrieb)? Wer haftet bei Sperrung der Nummer?

## Auftragsverarbeitung
- Verträge zur Auftragsverarbeitung (Art. 28 DSGVO) zwischen Betrieb und uns sowie mit allen Unterauftragnehmern: Supabase, Vercel, Anthropic, Mistral, Deepgram, Meta.
- Verzeichnis der Verarbeitungstätigkeiten, technische und organisatorische Maßnahmen.

## Drittlandtransfer
- Anthropic verarbeitet bei direkter API-Nutzung weltweit oder in den USA, nicht in der EU. Reicht das EU-US Data Privacy Framework, oder muss auf eine EU-Verarbeitung (z. B. über AWS Bedrock Frankfurt) umgestellt werden?
- Meta (WhatsApp) und Vercel: Datenflüsse in die USA, Standardvertragsklauseln, Transfer-Folgenabschätzung.

## Beweiswert der Unterschrift
- Welchen Beweiswert hat eine Unterschrift mit dem Finger auf dem Handy über einen Link (einfache elektronische Signatur, § 126b BGB Textform vs. Schriftform)?
- Reichen Name, Zeitpunkt, Prüfsumme der Berichtsversion und Unterschriftsbild als Nachweis? Was fehlt (z. B. Identitätsnachweis)?
- Unterschrift auf dem Handy des Monteurs (Kunde unterschreibt dort): Macht das einen Unterschied gegenüber dem eigenen Gerät des Kunden?
- Wer einen Link hat, kann im Namen des Kunden entscheiden (Weiterleitung, falsche Person). Reicht das, oder braucht es eine zusätzliche Bestätigung?

## Freigabe von Zusatzarbeiten nach BGB und VOB/B
- Ist eine Freigabe per Link eine wirksame Beauftragung bzw. Anordnung (§ 650b BGB, § 1 Abs. 3/4 und § 2 Abs. 5/6 VOB/B)?
- Wer darf beim Kunden freigeben (Vollmacht von Mietern, Hausverwaltung, Bauleitung)?
- Ankündigungspflicht des Mehrvergütungsanspruchs vor Ausführung (§ 2 Abs. 6 VOB/B): Erfüllt die Freigabe mit Stundensatz und Schätzung diese Pflicht?
- Wie sind Arbeiten zu behandeln, die ohne vorherige Freigabe ausgeführt wurden? (Der Prototyp markiert sie dauerhaft und stellt sie nie als „vorher freigegeben“ dar.)
- Preisangaben gegenüber Verbrauchern (Preisangabenverordnung): Stundensatz und Schätzung brutto oder netto anzeigen? Der Prototyp zeigt den hinterlegten Satz ohne Hinweis auf die Mehrwertsteuer.
- Reicht eine unverbindliche Schätzung, oder entsteht durch die Freigabe ein Kostenrahmen?
- Verbraucherkunden: Widerrufsrecht bei außerhalb von Geschäftsräumen geschlossenen Verträgen (§ 312b BGB), Belehrungspflichten.

## Mitarbeiterdaten
- Stunden, Uhrzeiten und Standortbezug sind Leistungs- und Verhaltensdaten (§ 26 BDSG, Art. 88 DSGVO). Zweckbindung, Löschfristen, Einsicht der Mitarbeiter.
- Darf das Büro Sprachnachrichten der Monteure speichern und anhören?
- Sprachtest: echte Aufnahmen gehen zur Auswertung an Mistral (Frankreich) und Deepgram (US-Firma, EU-Endpunkt). Welche Einwilligung der Sprecher braucht es, und wie lange speichern die Dienste die Aufnahmen?
- Automatische Nachricht „Kunde hat noch nicht entschieden, bitte nicht anfangen“: Wer trägt das Risiko, wenn der Monteur trotzdem anfängt oder die Arbeit unaufschiebbar ist?

## KI-Kennzeichnung
- EU-KI-Verordnung (Art. 50): Transparenzpflichten für Systeme, die mit Menschen interagieren. Reicht der Hinweis „Hier ist der KI-Assistent von …“ einmal pro Tag?
- Haftung, wenn die KI falsch ausliest und der Monteur die Zusammenfassung trotzdem bestätigt.

## Aufbewahrung
- Handels- und steuerrechtliche Aufbewahrungspflichten (§ 257 HGB, § 147 AO) gegenüber Löschpflichten nach DSGVO: Welche Fristen gelten für Regieberichte, Originalnachrichten, Fotos?
- Die App löscht nach einer einstellbaren Frist automatisch (Standard 730 Tage) und erlaubt das Löschen je Kunde und Baustelle. Welche Frist ist zulässig bzw. nötig, und darf ein Kunde mit offenen Aufbewahrungspflichten überhaupt vollständig gelöscht werden?

## Rechnungsentwurf und Export
- Der Rechnungsentwurf ist ausdrücklich keine Rechnung (ohne Umsatzsteuer, Rechnungsnummer und Pflichtangaben nach § 14 UStG). Reicht die Kennzeichnung „Entwurf, keine Rechnung“, damit er nicht versehentlich als Rechnung verschickt wird?
- Die Stunden-CSV kann an Lohnbüro oder Steuerberatung gehen: Ist das eine Übermittlung von Mitarbeiterdaten, die eine eigene Rechtsgrundlage oder Vereinbarung braucht?
- Eignet sich die Erfassung per Nachricht als Arbeitszeiterfassung im Sinne der Rechtsprechung zur Pflicht zur Zeiterfassung, oder ist sie nur ein Leistungsnachweis gegenüber dem Kunden?
