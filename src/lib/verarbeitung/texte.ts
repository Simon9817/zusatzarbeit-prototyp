/**
 * Alle Bot-Texte an den Monteur. Kurz, per Du, einfache Sprache.
 * Der Bot gibt sich als KI zu erkennen (einmal am Tag).
 */
export const T = {
  kiHinweis: (betrieb: string) => `Hier ist der KI-Assistent von ${betrieb}.`,
  beispielKennzeichnung: "[Beispielmodus: Antwort ohne echte KI erzeugt]",
  gespeichert: "Gespeichert. Das Büro sieht den Bericht jetzt.",
  bitteBestaetigen: "Stimmt alles? Antworte mit „ja“ oder schreib, was falsch ist.",
  neueVersion: (v: number) =>
    `Geändert und als Version ${v} gespeichert. Falls der Kunde schon unterschrieben hatte, braucht es eine neue Unterschrift.`,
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
  heuteLeer: "Heute hast du noch nichts gemeldet.",
  zusatzarbeitPlatzhalter: (titel: string) =>
    `Zusatzarbeit erkannt: ${titel}.\n[Platzhalter: Die Freigabe durch den Kunden wird in Etappe 3 gebaut.] Bitte erst nach Rücksprache mit dem Kunden anfangen.`,
};
