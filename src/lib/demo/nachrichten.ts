/** Vorbereitete Beispielnachrichten für den Chat-Simulator (erfunden). */
export type Vorlage = { titel: string; text: string; sprache?: boolean; /** Pfad eines erfundenen Beispielfotos unter /public */ foto?: string };

export const VORLAGEN: Record<"elektro" | "shk", Vorlage[]> = {
  elektro: [
    { titel: "Foto (Demo)", text: "", foto: "/demo/unterverteilung.jpg" },
    {
      titel: "Zusatzarbeit Berger",
      text: "Bei Berger muss die alte Unterverteilung im Keller erneuert werden. Grund: kein FI-Schutzschalter, Sicherungen von 1972. Dauert ca. 4 Stunden.",
    },
    { titel: "Ja", text: "ja" },
    {
      titel: "Nach Freigabe: Regie Berger",
      text: "Bei Berger Unterverteilung im Keller erneuert, 8 bis 12 Uhr, 1 FI-Schutzschalter 40A und 6 LS-Schalter B16.",
    },
    {
      titel: "Zwei Baustellen",
      text: "Bei Berger Steckdose im Flur getauscht, 1 Stunde, 1 Steckdose. Danach bei Yilmaz Kabel gezogen, 13 bis 15 Uhr, 12 m NYM-J 3x1,5.",
    },
    {
      titel: "Regie bei Berger",
      text: "Bei Berger in der Küche die Zuleitung für die Arbeitsplatte neu gezogen, die alte hatte keinen Schutzleiter. Von 7 bis halb 11. 18 Meter NYM 3x1,5 und zwei Abzweigdosen.",
    },
    { titel: "Korrektur", text: "es waren 20 Meter, nicht 18" },
    { titel: "Bestätigen", text: "ja passt" },
    { titel: "Mehrdeutig", text: "Gartenstraße Klingeltrafo getauscht, 1 Stunde, kein Material" },
    {
      titel: "Sprachnachricht (Demo)",
      sprache: true,
      text: "Ja also bei der Praxis Yilmaz am Empfang zwei Steckdosen gesetzt, war von acht bis zehn, zwei Schuko-Steckdosen und fünf Meter NYM 3x1,5.",
    },
    { titel: "Ohne Bezug", text: "Weißt du wie Bayern gespielt hat?" },
  ],
  shk: [
    { titel: "Foto (Demo)", text: "", foto: "/demo/rohrschaden.jpg" },
    {
      titel: "Zusatzarbeit Neumann",
      text: "Bei Neumann muss das Eckventil unterm Waschbecken getauscht werden, weil es tropft. Ca. 1 Stunde.",
    },
    { titel: "Ja", text: "ja" },
    {
      titel: "Rohrschaden Neumann",
      text: "Bei Neumann im Bad war das Kupferrohr hinter der Wand undicht, hab 2 Meter Kupferrohr 15 mm und 4 Pressfitting Bogen getauscht. 13 bis 16 Uhr.",
    },
    { titel: "Was fehlt?", text: "was fehlt noch" },
    { titel: "Bestätigen", text: "ja" },
  ],
};
