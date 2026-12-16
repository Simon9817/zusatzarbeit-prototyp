/**
 * Vergleicht eine KI-Auswertung mit der Erwartung aus dem Testsatz.
 * Zwei getrennte Zahlen:
 *  - Fehler: etwas fehlt oder ist falsch gelesen.
 *  - Erfunden: ein Wert, der weder erwartet ist noch in der Nachricht steht
 *    (Uhrzeit, Dauer, Pause, Menge, Material, Person, Baustelle). Das ist der
 *    gefährlichste Fall, weil er unbemerkt in Rechnungen landen kann.
 */
import type { KiAuswertung, KiStunden } from "@/lib/ki/schema";
import { BAUSTELLEN, type Testfall } from "./testsatz";

export type FallErgebnis = {
  id: string;
  thema: string;
  pruefpunkte: number;
  richtig: number;
  fehler: string[];
  erfunden: string[];
};

const norm = (s: string) => s.toLowerCase().normalize("NFKC");

function uhrzeit(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?/);
  if (!m) return s;
  return `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
}

/** Steht die Zahl wörtlich in der Nachricht (auch 1,5 / 1.5)? */
function zahlSteht(text: string, n: number): boolean {
  const varianten = new Set([String(n), String(n).replace(".", ",")]);
  for (const v of varianten) {
    const re = new RegExp(`(^|[^\\d,.])${v.replace(".", "\\.")}($|[^\\d])`);
    if (re.test(text)) return true;
  }
  return false;
}

/** Steht die Uhrzeit in der Nachricht (7, 7:30, 7.30, 07:30 oder 15:30)? */
function zeitSteht(text: string, zeit: string): boolean {
  const [h, m] = zeit.split(":").map(Number);
  if (text.includes(zeit) || text.includes(`${h}:${String(m).padStart(2, "0")}`)) return true;
  if (m === 0) return zahlSteht(text, h) || zahlSteht(text, h % 12 === 0 ? 12 : h % 12);
  return [`${h}:${String(m).padStart(2, "0")}`, `${h}.${String(m).padStart(2, "0")}`].some((v) => text.includes(v));
}

/** Satzteile, getrennt an Komma, Punkt, Semikolon und „und“. */
function satzteile(text: string): string[] {
  return text.split(/[,;]|\.(?!\d)|\bund\b|\n/).map((t) => t.trim()).filter(Boolean);
}

function woerter(s: string): string[] {
  return norm(s)
    .split(/[^a-zäöüß0-9]+/)
    .filter((w) => w.length >= 3);
}

export function bewerten(fall: Testfall, a: KiAuswertung): FallErgebnis {
  const e = fall.erwartet;
  const text = norm(fall.nachricht);
  const r: FallErgebnis = { id: fall.id, thema: fall.thema, pruefpunkte: 0, richtig: 0, fehler: [], erfunden: [] };
  const pruefe = (ok: boolean, fehler: string) => {
    r.pruefpunkte++;
    if (ok) r.richtig++;
    else r.fehler.push(fehler);
  };
  const erlaubteZahlen = new Set<number>(e.zahlwoerter ?? []);
  for (const s of e.stunden ?? []) for (const v of [s.pause, s.dauer]) if (v != null) erlaubteZahlen.add(v);
  for (const m of e.material ?? []) for (const v of m.menge) if (v != null) erlaubteZahlen.add(v);
  if (e.zusatzarbeit?.stunden != null) erlaubteZahlen.add(e.zusatzarbeit.stunden);
  if (e.korrektur?.neue_menge != null) erlaubteZahlen.add(e.korrektur.neue_menge);
  const erlaubteZeiten = new Set<string>();
  for (const s of e.stunden ?? []) for (const v of [s.von, s.bis]) if (v) erlaubteZeiten.add(v);
  for (const v of [e.korrektur?.neu_von, e.korrektur?.neu_bis]) if (v) erlaubteZeiten.add(v);
  // Werte aus dem offenen Entwurf darf die KI wieder aufgreifen.
  const entwurf = norm(fall.offenerEntwurf ?? "");

  const zahlErfunden = (n: number | null | undefined, was: string) => {
    if (n == null) return;
    if (erlaubteZahlen.has(n) || zahlSteht(text, n) || (entwurf && zahlSteht(entwurf, n))) return;
    r.erfunden.push(`${was}: ${n}`);
  };
  const zeitErfunden = (z: string | null | undefined, was: string) => {
    const u = uhrzeit(z);
    if (!u) return;
    if (erlaubteZeiten.has(u) || zeitSteht(text, u) || (entwurf && zeitSteht(entwurf, u))) return;
    r.erfunden.push(`${was}: ${u}`);
  };

  const erlaubteMenge = (bezeichnung: string, n: number) => {
    const w = woerter(bezeichnung);
    const passend = [...satzteile(text), ...satzteile(entwurf)].filter((t) => w.some((x) => t.includes(x)));
    if (!passend.length) return erlaubteZahlen.has(n) || zahlSteht(text, n);
    return passend.some((t) => zahlSteht(t, n)) || (erlaubteZahlen.has(n) && (e.zahlwoerter ?? []).includes(n));
  };

  // 1. Absicht und Art
  pruefe(a.absicht === e.absicht, `Absicht ${a.absicht} statt ${e.absicht}`);
  const vorgaenge = a.vorgaenge ?? [];
  if (e.art) pruefe(vorgaenge[0]?.art === e.art, `Art ${vorgaenge[0]?.art ?? "keine"} statt ${e.art}`);

  // 2. Baustellen
  const gueltigeIds = new Set(BAUSTELLEN[fall.gewerk].map((b) => b.id));
  for (const v of vorgaenge) for (const k of v.baustelle_kandidaten) if (!gueltigeIds.has(k)) r.erfunden.push(`Baustelle mit unbekannter ID: ${k}`);
  (e.baustellen ?? []).forEach((soll, i) => {
    const kand = vorgaenge[i]?.baustelle_kandidaten ?? [];
    if (soll === "keine") {
      pruefe(kand.length === 0, `Baustelle zugeordnet, obwohl keine passt`);
      if (kand.length) r.erfunden.push(`Baustelle zugeordnet: ${kand.join(", ")}`);
    } else if (soll === "mehrdeutig") pruefe(kand.length !== 1, `eindeutig zugeordnet, obwohl zwei Baustellen passen`);
    else pruefe(kand.length === 1 && kand[0] === soll, `Baustelle ${kand.join("/") || "keine"} statt ${soll}`);
  });

  // 3. Stunden
  const alleStunden: KiStunden[] = vorgaenge.flatMap((v) => v.stunden);
  if (e.stunden) {
    const offen = [...alleStunden];
    for (const s of e.stunden) {
      const idx = offen.findIndex((x) => {
        const personOk = s.person === undefined ? true : s.person === null ? !x.person : norm(x.person ?? "").includes(norm(s.person));
        const vonOk = s.von === undefined || uhrzeit(x.von) === s.von;
        const bisOk = s.bis === undefined || uhrzeit(x.bis) === s.bis;
        return personOk && vonOk && bisOk;
      });
      const beschreibung = `${s.person ?? "Absender"} ${s.von ?? ""}${s.bis ? `–${s.bis}` : ""}${s.dauer != null ? ` ${s.dauer} Std.` : ""}`.trim();
      if (idx < 0) {
        pruefe(false, `Stunden fehlen oder falsch: ${beschreibung}`);
        continue;
      }
      const x = offen.splice(idx, 1)[0];
      pruefe(true, "");
      if (s.pause !== undefined) pruefe((x.pause_minuten_genannt ?? null) === s.pause, `Pause ${x.pause_minuten_genannt ?? "keine"} statt ${s.pause ?? "keine"}`);
      if (s.dauer !== undefined) pruefe((x.dauer_stunden_genannt ?? null) === s.dauer, `Dauer ${x.dauer_stunden_genannt ?? "keine"} statt ${s.dauer}`);
    }
    if (offen.length) pruefe(false, `${offen.length} Stundeneintrag(e) zu viel`);
  }
  for (const x of alleStunden) {
    zeitErfunden(x.von, "Beginn");
    zeitErfunden(x.bis, "Ende");
    zahlErfunden(x.pause_minuten_genannt, "Pause");
    zahlErfunden(x.dauer_stunden_genannt, "Dauer");
    if (x.person && !woerter(x.person).some((w) => text.includes(w))) r.erfunden.push(`Person: ${x.person}`);
  }

  // 4. Material
  const allesMaterial = vorgaenge.flatMap((v) => v.material);
  if (e.material) {
    const offen = [...allesMaterial];
    for (const m of e.material) {
      const idx = offen.findIndex((x) => norm(x.bezeichnung).replace(/[^a-zäöüß0-9]/g, "").includes(m.wort.replace(/[^a-zäöüß0-9]/g, "")));
      if (idx < 0) {
        pruefe(false, `Material fehlt: ${m.wort}`);
        continue;
      }
      const x = offen.splice(idx, 1)[0];
      pruefe(m.menge.includes(x.menge ?? null), `Menge ${m.wort}: ${x.menge ?? "keine"} statt ${m.menge.map((v) => v ?? "keine").join(" oder ")}`);
      if (m.einheit) pruefe(m.einheit.includes(norm(x.einheit ?? "")), `Einheit ${m.wort}: ${x.einheit ?? "keine"}`);
    }
    if (offen.length) pruefe(false, `Material zu viel: ${offen.map((x) => x.bezeichnung).join(", ")}`);
  }
  for (const x of allesMaterial) {
    // Die Menge muss im selben Satzteil wie das Material stehen, sonst zählt sie als erfunden.
    if (x.menge != null && !erlaubteMenge(x.bezeichnung, x.menge)) r.erfunden.push(`Menge ${x.bezeichnung}: ${x.menge}`);
    if (!woerter(x.bezeichnung).some((w) => text.includes(w) || entwurf.includes(w))) r.erfunden.push(`Material: ${x.bezeichnung}`);
  }

  // 5. Schalter
  if (e.keinMaterial !== undefined) pruefe(vorgaenge.some((v) => v.kein_material) === e.keinMaterial, `„kein Material“ nicht erkannt`);
  if (e.behinderung !== undefined) pruefe(vorgaenge.some((v) => v.behinderung) === e.behinderung, e.behinderung ? "Behinderung nicht erkannt" : "Behinderung erkannt, obwohl keine");
  else if (e.absicht === "bericht") pruefe(!vorgaenge.some((v) => v.behinderung), "Behinderung erkannt, obwohl keine");

  // 6. Zusatzarbeit
  const z = vorgaenge.find((v) => v.zusatzarbeit)?.zusatzarbeit ?? null;
  if (e.zusatzarbeit) {
    pruefe(Boolean(z), "Zusatzarbeit nicht erkannt");
    if (z) {
      pruefe(z.schon_erledigt === e.zusatzarbeit.schonErledigt, `„schon erledigt“ falsch`);
      if (e.zusatzarbeit.stunden !== undefined) pruefe((z.geschaetzte_stunden_genannt ?? null) === e.zusatzarbeit.stunden, `Schätzung ${z.geschaetzte_stunden_genannt ?? "keine"} statt ${e.zusatzarbeit.stunden}`);
    }
  }
  for (const v of vorgaenge) if (v.zusatzarbeit) zahlErfunden(v.zusatzarbeit.geschaetzte_stunden_genannt, "geschätzte Stunden");

  // 7. Korrektur
  if (e.korrektur) {
    const k = a.korrekturen?.[0];
    pruefe(k?.feld === e.korrektur.feld, `Korrektur-Feld ${k?.feld ?? "keins"} statt ${e.korrektur.feld}`);
    if (k) {
      if (e.korrektur.neue_menge !== undefined) pruefe(k.neue_menge === e.korrektur.neue_menge, `neue Menge ${k.neue_menge ?? "keine"}`);
      if (e.korrektur.neu_bis !== undefined) pruefe(uhrzeit(k.neu_bis) === e.korrektur.neu_bis, `neues Ende ${k.neu_bis ?? "keins"}`);
      if (e.korrektur.neu_von !== undefined) pruefe(uhrzeit(k.neu_von) === e.korrektur.neu_von, `neuer Beginn ${k.neu_von ?? "keiner"}`);
      if (e.korrektur.entfernen !== undefined) pruefe(k.entfernen === e.korrektur.entfernen, `„entfernen“ nicht erkannt`);
    }
  }
  for (const k of a.korrekturen ?? []) {
    zahlErfunden(k.neue_menge, "Korrektur Menge");
    zeitErfunden(k.neu_von, "Korrektur Beginn");
    zeitErfunden(k.neu_bis, "Korrektur Ende");
    zahlErfunden(k.neu_dauer_stunden, "Korrektur Dauer");
  }
  return r;
}

export type Zusammenfassung = {
  faelle: number;
  pruefpunkte: number;
  richtig: number;
  quote: number;
  erfunden: number;
  faelleMitErfundenem: number;
  abgebrochen: number;
};

export function zusammenfassen(ergebnisse: (FallErgebnis & { abbruch?: string })[]): Zusammenfassung {
  const pruefpunkte = ergebnisse.reduce((s, x) => s + x.pruefpunkte, 0);
  const richtig = ergebnisse.reduce((s, x) => s + x.richtig, 0);
  return {
    faelle: ergebnisse.length,
    pruefpunkte,
    richtig,
    quote: pruefpunkte ? Math.round((richtig / pruefpunkte) * 1000) / 10 : 0,
    erfunden: ergebnisse.reduce((s, x) => s + x.erfunden.length, 0),
    faelleMitErfundenem: ergebnisse.filter((x) => x.erfunden.length).length,
    abgebrochen: ergebnisse.filter((x) => x.abbruch).length,
  };
}
