import { z } from "zod";

/**
 * Ausgabe der KI. Bewusst flach und ohne berechnete Werte: Die KI liest nur
 * ab, was in der Nachricht steht. Summen, Dauer und Status macht der Code.
 * Jede Angabe trägt das wörtliche Zitat, aus dem sie stammt.
 */

const Zitat = z.string().describe("Wörtliche Textstelle aus der Nachricht, aus der die Angabe stammt");
const Unsicher = z
  .boolean()
  .describe("true, wenn die Angabe nicht eindeutig ist (Zahl, Einheit, Name, Materialbezeichnung)");

export const TaetigkeitSchema = z.object({
  text: z.string().describe("Kurze sachliche Beschreibung der Arbeit, nur aus der Nachricht"),
  zitat: Zitat,
  unsicher: Unsicher,
});

export const StundenSchema = z.object({
  person: z
    .string()
    .nullable()
    .describe("Name eines anderen Mitarbeiters, falls genannt. null = der Absender selbst"),
  von: z.string().nullable().describe("Beginn als HH:MM, nur wenn genannt"),
  bis: z.string().nullable().describe("Ende als HH:MM, nur wenn genannt"),
  dauer_stunden_genannt: z.number().nullable().describe("Ausdrücklich genannte Dauer in Stunden, sonst null"),
  pause_minuten_genannt: z.number().nullable().describe("Ausdrücklich genannte Pause in Minuten, sonst null"),
  zitat: Zitat,
  unsicher: Unsicher,
});

export const MaterialSchema = z.object({
  bezeichnung: z.string().describe("Materialbezeichnung wie genannt, Fachbegriffe beibehalten"),
  menge: z.number().nullable().describe("Menge, nur wenn genannt"),
  einheit: z.string().nullable().describe("Einheit wie m, Stück, kg; nur wenn genannt oder eindeutig"),
  zitat: Zitat,
  unsicher: Unsicher,
});

export const ZusatzarbeitSchema = z.object({
  titel: z.string().describe("Was zusätzlich gemacht werden muss oder wurde"),
  grund: z.string().nullable().describe("Warum, nur wenn genannt"),
  geschaetzte_stunden_genannt: z.number().nullable(),
  material_hinweis: z.string().nullable(),
  schon_erledigt: z.boolean().describe("true, wenn die Nachricht sagt, dass die Arbeit bereits gemacht wurde"),
  zitat: Zitat,
  unsicher: Unsicher,
});

export const VorgangSchema = z.object({
  baustelle_hinweis: z
    .string()
    .nullable()
    .describe("Wie die Baustelle in der Nachricht genannt wird, wörtlich. null wenn nicht genannt"),
  baustelle_kandidaten: z
    .array(z.string())
    .describe("IDs passender Baustellen aus der mitgegebenen Liste. Leer, wenn keine passt oder keine genannt"),
  art: z
    .enum(["regie", "tages", "zusatzarbeit_vorher", "unklar"])
    .describe(
      "regie = erledigte Zusatz- oder Stundenlohnarbeit zum Abrechnen nach Aufwand; tages = Tagesbericht über die normale Auftragsarbeit (auch mit Behinderung oder Wartezeit); zusatzarbeit_vorher = zusätzliche Arbeit, die noch NICHT begonnen hat und freigegeben werden muss",
    ),
  taetigkeit: TaetigkeitSchema.nullable(),
  stunden: z.array(StundenSchema),
  material: z.array(MaterialSchema),
  kein_material: z.boolean().describe("true, wenn ausdrücklich gesagt wird, dass kein Material verbraucht wurde"),
  zusatzarbeit: ZusatzarbeitSchema.nullable(),
  behinderung: z
    .object({ text: z.string(), zitat: Zitat })
    .nullable()
    .describe("Behinderung oder Wartezeit, z. B. Gewerk nicht fertig, kein Zugang"),
});

export const KorrekturSchema = z.object({
  feld: z.enum(["stunden", "material", "taetigkeit", "baustelle"]),
  bezeichnung: z
    .string()
    .nullable()
    .describe("Bei Material: welches Material korrigiert wird, wie im bisherigen Entwurf benannt"),
  neue_menge: z.number().nullable(),
  neue_einheit: z.string().nullable(),
  neuer_text: z.string().nullable().describe("Neuer Wert als Text, z. B. neue Tätigkeit oder 'von 7:00 bis 11:00'"),
  neu_von: z.string().nullable(),
  neu_bis: z.string().nullable(),
  neu_dauer_stunden: z.number().nullable(),
  entfernen: z.boolean().describe("true, wenn der Eintrag gestrichen werden soll"),
  zitat: Zitat,
});

export const KiAuswertungSchema = z.object({
  absicht: z
    .enum([
      "bericht",
      "zusatzarbeit_vorher",
      "korrektur",
      "frage_was_fehlt",
      "frage_heute",
      "letzten_aendern",
      "kein_bezug",
      "unverstaendlich",
    ])
    .describe("Hauptabsicht der Nachricht"),
  vorgaenge: z.array(VorgangSchema).describe("Ein Eintrag je Baustelle, die in der Nachricht vorkommt"),
  korrekturen: z.array(KorrekturSchema).describe("Nur wenn der Monteur etwas Bisheriges ändert"),
  unklar: z
    .string()
    .nullable()
    .describe("Was konkret unverständlich ist, falls absicht = unverstaendlich"),
});

export type KiAuswertung = z.infer<typeof KiAuswertungSchema>;
export type KiVorgang = z.infer<typeof VorgangSchema>;
export type KiKorrektur = z.infer<typeof KorrekturSchema>;
export type KiStunden = z.infer<typeof StundenSchema>;
export type KiMaterial = z.infer<typeof MaterialSchema>;

export type KiEingabe = {
  nachricht: string;
  heute: string;
  absenderName: string;
  baustellen: { id: string; bezeichnung: string; kunde: string; adresse: string | null; suchbegriffe: string[] }[];
  /** Kurzfassung des offenen Entwurfs, falls der Bot auf eine Antwort wartet. */
  offenerEntwurf: string | null;
  /** Worauf der Bot gerade wartet, z. B. "Material". */
  erwartet: string | null;
};
