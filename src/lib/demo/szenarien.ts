/**
 * Geführte Vorführungen. Jeder Schritt ist entweder eine Nachricht des Monteurs
 * (wird mit einem Klick geschickt) oder ein Hinweis, was rechts zu tun ist.
 * Alle Inhalte sind erfunden.
 */
export type Schritt =
  | { art: "nachricht"; text: string; anzeige?: string; sprache?: boolean }
  | { art: "foto"; pfad: string; anzeige: string }
  | { art: "hinweis"; text: string; ansicht?: string };

export type Szenario = {
  id: string;
  gewerk: "elektro" | "shk";
  titel: string;
  kurz: string;
  monteur: string;
  schritte: Schritt[];
};

export const SZENARIEN: Szenario[] = [
  {
    id: "elektro-freigabe",
    gewerk: "elektro",
    titel: "Zusatzarbeit mit Freigabe",
    kurz: "Monteur findet einen Mangel, der Kunde gibt per Link frei, danach Regiebericht mit Unterschrift.",
    monteur: "Tobias Wenzel",
    schritte: [
      { art: "foto", pfad: "/demo/unterverteilung.jpg", anzeige: "Foto der alten Unterverteilung" },
      {
        art: "nachricht",
        text: "Bei Berger muss die alte Unterverteilung im Keller erneuert werden. Grund: kein FI-Schutzschalter, Sicherungen von 1972. Dauert ca. 4 Stunden.",
      },
      { art: "nachricht", text: "ja", anzeige: "„ja“ (Entwurf bestätigen)" },
      { art: "hinweis", text: "Den Freigabe-Link im Chat anklicken. Rechts öffnet sich, was der Kunde auf seinem Handy sieht. Mit Namen freigeben." },
      { art: "hinweis", text: "Im Chat kommt die Meldung „freigegeben“ an. Rechts unter „Zusatzarbeiten“ steht sie jetzt als freigegeben.", ansicht: "/zusatzarbeiten" },
      { art: "nachricht", text: "Bei Berger Unterverteilung im Keller erneuert, 8 bis 12 Uhr, 1 FI-Schutzschalter 40A und 6 LS-Schalter B16." },
      { art: "nachricht", text: "ja", anzeige: "„ja“ (Bericht bestätigen)" },
      { art: "hinweis", text: "Den Unterschrift-Link anklicken und rechts als Kunde unterschreiben. Danach das PDF ansehen." },
      { art: "hinweis", text: "Rechts unter „Heute“ den Bericht prüfen, dann unter „Übergabe“ CSV oder Rechnungsentwurf herunterladen.", ansicht: "/heute" },
    ],
  },
  {
    id: "shk-rohrschaden",
    gewerk: "shk",
    titel: "Rohrschaden ohne Kunde vor Ort",
    kurz: "Notfall: Der Monteur muss sofort handeln. Die Arbeit wird dauerhaft als „ohne vorherige Freigabe“ markiert.",
    monteur: "Jonas Petrov",
    schritte: [
      { art: "foto", pfad: "/demo/rohrschaden.jpg", anzeige: "Foto vom Rohrschaden" },
      {
        art: "nachricht",
        text: "Notfall bei Kessler: Rohrbruch an der Heizungsleitung im Keller, sofort abgesperrt und repariert, Kunde war nicht da. 10 bis 11:30, 1 Pressfitting Kupplung 15 mm und 1 m Kupferrohr 15 mm.",
      },
      { art: "nachricht", text: "ja", anzeige: "„ja“ (Bericht bestätigen)" },
      { art: "hinweis", text: "Rechts unter „Heute“ erscheint der Bericht. Ist keine Freigabe vorher eingeholt worden, steht das dauerhaft am Bericht.", ansicht: "/heute" },
      { art: "hinweis", text: "Den Unterschrift-Link im Chat öffnen: Der Kunde bestätigt nachträglich. Das PDF zeigt beides." },
      { art: "nachricht", text: "was fehlt noch?", anzeige: "„Was fehlt noch?“" },
    ],
  },
  {
    id: "elektro-tagesbericht",
    gewerk: "elektro",
    titel: "Tagesbericht mit Behinderung",
    kurz: "Normaler Arbeitstag mit Behinderung durch ein anderes Gewerk, danach eine Korrektur per Nachricht.",
    monteur: "Kevin Brandt",
    schritte: [
      {
        art: "nachricht",
        text: "Tagesbericht Treppenhaus Bergmann: Leuchten im EG und 1. OG montiert laut Auftrag, 7 bis 15:30, 30 Min Pause, kein Material. Behinderung: Gerüst im 2. OG war noch nicht abgebaut.",
      },
      { art: "nachricht", text: "ja", anzeige: "„ja“ (Bericht bestätigen)" },
      { art: "hinweis", text: "Rechts unter „Baustellen“ → Treppenhaus Gartenstraße 3 steht die Behinderung im Verlauf.", ansicht: "/baustellen" },
      { art: "nachricht", text: "zeig mir heute", anzeige: "„Zeig mir heute“" },
      { art: "nachricht", text: "letzten Eintrag ändern", anzeige: "„Letzten Eintrag ändern“" },
      { art: "nachricht", text: "es war bis 16 Uhr", anzeige: "„es war bis 16 Uhr“" },
      { art: "hinweis", text: "Rechts unter „Stunden“ ist die Zeit schon angepasst. Der Bericht hat jetzt Version 2.", ansicht: "/stunden" },
    ],
  },
  {
    id: "shk-tagesbericht",
    gewerk: "shk",
    titel: "Tagesbericht mit Behinderung",
    kurz: "Zwei Monteure, ein anderes Gewerk kommt nicht, danach eine Korrektur per Nachricht.",
    monteur: "Jonas Petrov",
    schritte: [
      {
        art: "nachricht",
        text: "Tagesbericht Kessler Heizungstausch: neuen Kessel gesetzt wie geplant, mit Lena, 7 bis 16 Uhr, 45 Min Pause, kein Material. Behinderung: Schornsteinfeger kam nicht zum Termin.",
      },
      { art: "nachricht", text: "ja", anzeige: "„ja“ (Bericht bestätigen)" },
      { art: "hinweis", text: "Rechts unter „Stunden“ stehen beide Monteure.", ansicht: "/stunden" },
      { art: "nachricht", text: "letzten Eintrag ändern", anzeige: "„Letzten Eintrag ändern“" },
      { art: "nachricht", text: "es war bis 16:30", anzeige: "„es war bis 16:30“" },
    ],
  },
];
