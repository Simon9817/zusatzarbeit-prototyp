/** Vorbereitete Beispielnachrichten für den Chat-Simulator (erfunden). */
export type Vorlage = { titel: string; text: string; sprache?: boolean };

export const VORLAGEN: Record<"elektro" | "shk", Vorlage[]> = {
  elektro: [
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
    {
      titel: "Rohrschaden Neumann",
      text: "Bei Neumann im Bad war das Kupferrohr hinter der Wand undicht, hab 2 Meter Kupferrohr 15 mm und 4 Pressfitting Bogen getauscht. 13 bis 16 Uhr.",
    },
    { titel: "Was fehlt?", text: "was fehlt noch" },
    { titel: "Bestätigen", text: "ja" },
  ],
};
