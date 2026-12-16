/**
 * Alle Bot-Texte an den Monteur. Kurz, per Du, einfache Sprache.
 * Der Bot gibt sich als KI zu erkennen (einmal am Tag).
 */
export const T = {
  kiHinweis: (betrieb: string) => `Hier ist der KI-Assistent von ${betrieb}.`,
  beispielKennzeichnung: "[Beispielmodus: Antwort ohne echte KI erzeugt]",
  gespeichert: "Gespeichert. Das Büro sieht den Bericht jetzt.",
  bitteBestaetigen: "Stimmt alles? Antworte mit „ja“ oder schreib, was falsch ist.",
  neueVersion: (v: number, warUnterschrieben = false) =>
    `Geändert und als Version ${v} gespeichert.${warUnterschrieben ? " Der Kunde hatte schon unterschrieben, die neue Version braucht eine neue Unterschrift." : ""}`,
  frage: {
    taetigkeit: "Was hast du gemacht? Ein Satz reicht.",
    stunden: "Von wann bis wann hast du gearbeitet? Zum Beispiel „7 bis 11:30, 30 Min. Pause“.",
    material: "Welches Material hast du verbaut? Zum Beispiel „18 m NYM-J 3x1,5“. Oder schreib „kein Material“.",
  },
  welcheBaustelle: (hinweis: string | null, namen: string[]) =>
    `${hinweis ? `„${hinweis}“ passt nicht eindeutig.` : "Für welche Baustelle ist das?"} Antworte mit der Nummer:\n${namen
      .map((n, i) => `${i + 1}. ${n}`)
      .join("\n")}`,
  keineBaustellen: "Ich finde keine aktive Baustelle. Bitte im Büro eine Baustelle anlegen lassen.",
  mehrereBaustellen: (anzahl: number) => `Das sind ${anzahl} Baustellen. Ich nehme sie nacheinander auf.`,
  keinBezug: (betrieb: string) =>
    `Ich nehme nur Infos zur Arbeit für ${betrieb} auf: Stunden, Material, Fotos und Zusatzarbeiten. Für alles andere ruf bitte im Büro an.`,
  unverstaendlich: (was: string | null) =>
    `Das habe ich nicht sicher verstanden${was ? ` (${was})` : ""}. Schreib es bitte nochmal kurz oder sprich es neu ein.`,
  spracheUnverstaendlich: "Die Sprachnachricht konnte ich nicht verstehen. Sprich sie bitte nochmal ein oder schreib kurz.",
  spracheBeispielmodus:
    "Spracherkennung ist im Beispielmodus nicht eingeschaltet. Bitte schreib die Nachricht oder nutze eine Demo-Sprachnachricht.",
  fotoGespeichert: "Foto gespeichert. Schreib kurz dazu, zu welcher Baustelle es gehört.",
  anBueroWeitergegeben: "Das konnte ich nicht sicher auswerten. Ich habe es ans Büro weitergegeben.",
  nichtsZumKorrigieren: "Ich finde heute keinen Bericht von dir, den ich ändern kann.",
  nichtsOffen: "Bei dir ist heute nichts offen.",
  nichtsFehlt: "Es fehlt nichts. Der Bericht ist gespeichert.",
  nurNochBestaetigen: "Es fehlt nur noch deine Bestätigung. Antworte mit „ja“, wenn alles stimmt.",
  letzterEintrag: "Dein letzter Eintrag:",
  wasAendern: "Was soll ich ändern? Zum Beispiel „Stunden 7 bis 15 Uhr“ oder „Material 20 m statt 18 m“. Mit „nein“ bleibt alles, wie es ist.",
  aenderungAbgebrochen: "Okay, der Eintrag bleibt, wie er ist.",
  keinLetzterEintrag: "Ich finde in den letzten 14 Tagen keinen Eintrag von dir.",
  schonUebergeben: "Dieser Bericht ist schon an die Abrechnung übergeben. Änderungen bitte über das Büro.",
  heuteLeer: "Heute hast du noch nichts gemeldet.",
  zusatzFrage: "Passt das? Antworte mit „ja“, dann bekommst du den Freigabe-Link für den Kunden. Oder schreib, was anders ist.",
  zusatzLink: (kunde: string, url: string) =>
    `Freigabe-Link für ${kunde}:\n${url}\n\nZeig ihn dem Kunden auf deinem Handy oder schick ihn ihm weiter. Ich sag dir Bescheid, sobald er entschieden hat. Bitte erst nach der Freigabe anfangen.`,
  zusatzVerworfen: "Okay, die Zusatzarbeit ist verworfen.",
  unterschriftLink: (kunde: string, url: string) =>
    `Link zur Unterschrift für ${kunde}:\n${url}\n\nZeig ihn dem Kunden oder schick ihn ihm weiter. Ist der Kunde nicht da, kümmert sich das Büro.`,
  fotoZumBericht: "Foto gespeichert und dem Bericht angehängt.",
  fotoZurZusatzarbeit: "Foto gespeichert und der Zusatzarbeit angehängt.",
  fotoGemerkt: "Foto gespeichert. Schreib kurz dazu, wofür es ist (Baustelle, Zusatzarbeit oder Bericht).",
};
