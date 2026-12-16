import type { KiAuswertung, KiEingabe, KiMaterial, KiStunden, KiVorgang } from "@/lib/ki/schema";
import type { AiProvider, KiErgebnis } from "./types";

/**
 * BEISPIELMODUS – keine echte KI.
 * Einfache Mustererkennung, damit die App ohne API-Schlüssel vorführbar ist.
 * Sie versteht nur typische, klar formulierte Nachrichten. Ergebnisse sind in
 * der Oberfläche und in den Bot-Antworten als Beispielantwort gekennzeichnet.
 */

const ZAHLWORT: Record<string, number> = {
  ein: 1, eine: 1, einen: 1, eins: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7,
  acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, dreizehn: 13, vierzehn: 14, fünfzehn: 15, sechzehn: 16,
  siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, anderthalb: 1.5, eineinhalb: 1.5, zweieinhalb: 2.5,
};
const ZAHL = `(?:\\d+(?:[.,]\\d+)?|${Object.keys(ZAHLWORT).sort((a, b) => b.length - a.length).join("|")})`;

function zahl(s: string): number {
  const t = s.toLowerCase();
  if (t in ZAHLWORT) return ZAHLWORT[t];
  return Number(t.replace(",", "."));
}

const MATERIAL_WOERTER =
  /(nym|kabel|leitung|dose|schalter|steckdose|rohr|fitting|ventil|wago|klemme|sicherung|automat|\bfi\b|\bls\b|kupfer|muffe|bogen|dichtung|silikon|dübel|schelle|schlauch|siphon|eckventil|batterie|kugelhahn|isolierung|verteiler|lampe|leuchte|thermostat|pumpe|flansch|kappe|stopfen|band|mantel)/i;
const TAETIGKEIT_VERBEN =
  /(gezogen|getauscht|montiert|verlegt|angeschlossen|erneuert|gemacht|repariert|eingebaut|installiert|abgedichtet|gewechselt|gesetzt|geprüft|ausgebaut|demontiert|gebohrt|gestemmt|verdrahtet|aufgebaut|entlüftet|gespült|ersetzt|neu)/i;
const ZUSATZ_VORHER = /(\bmuss\b|\bmüsste\b|\bsollte\b.*\bwerden\b|\bbraucht\b.*\bneu\b|freigabe)/i;
const ERLEDIGT = /(gemacht|getauscht|erneuert|gezogen|repariert|ersetzt|montiert|verlegt|gesetzt|eingebaut)\b|schon erledigt/i;

type Treffer = { text: string; index: number };

function saetze(text: string): Treffer[] {
  const teile: Treffer[] = [];
  const re = /[^.;!?\n]+/g;
  for (const m of text.matchAll(re)) {
    const t = m[0].trim();
    if (t) teile.push({ text: t, index: m.index ?? 0 });
  }
  return teile;
}

function klauseln(text: string): string[] {
  return text
    .split(/[.;!?\n]|,(?!\d)|\bund\b|\bplus\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function uhrzeit(stunde: string, minute: string | undefined, halb: boolean): string {
  let h = zahl(stunde);
  let m = minute ? Number(minute) : 0;
  if (halb) {
    h -= 1;
    m = 30;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function findeStunden(text: string): KiStunden[] {
  const ergebnis: KiStunden[] = [];
  const zeitRe = new RegExp(
    `(?:von\\s+)?(halb\\s+)?(${ZAHL})(?:[:.](\\d{2}))?\\s*(?:uhr\\s*)?bis\\s+(halb\\s+)?(${ZAHL})(?:[:.](\\d{2}))?(?:\\s*uhr)?`,
    "i",
  );
  const zm = zeitRe.exec(text);
  const pauseM = new RegExp(`(${ZAHL}|halbe)\\s*(?:min(?:uten)?|stunde)?\\s*pause`, "i").exec(text);
  const pause = pauseM ? (pauseM[1].toLowerCase() === "halbe" ? 30 : zahl(pauseM[1])) : null;
  if (zm) {
    ergebnis.push({
      person: null,
      von: uhrzeit(zm[2], zm[3], Boolean(zm[1])),
      bis: uhrzeit(zm[5], zm[6], Boolean(zm[4])),
      dauer_stunden_genannt: null,
      pause_minuten_genannt: pause,
      zitat: zm[0].trim(),
      unsicher: false,
    });
    return ergebnis;
  }
  const dauerRe = new RegExp(`((?:ungefähr|ca\\.?|so um die|etwa)\\s+)?(${ZAHL})\\s*(?:stunden?|std\\.?|h)\\b`, "i");
  const dm = dauerRe.exec(text);
  if (dm) {
    ergebnis.push({
      person: null,
      von: null,
      bis: null,
      dauer_stunden_genannt: zahl(dm[2]),
      pause_minuten_genannt: pause,
      zitat: dm[0].trim(),
      unsicher: Boolean(dm[1]),
    });
  }
  return ergebnis;
}

function findeMaterial(text: string): KiMaterial[] {
  const liste: KiMaterial[] = [];
  const re = new RegExp(`^(?:noch\\s+)?(${ZAHL})\\s*(m|meter|stück|stk\\.?|x)?\\s+(.+)$`, "i");
  for (const k of klauseln(text)) {
    if (!MATERIAL_WOERTER.test(k)) continue;
    const m = re.exec(k.replace(/^(?:material|verbaut|dazu)\s*:?\s*/i, ""));
    if (!m) continue;
    if (/stunden|std|uhr|pause/i.test(m[3])) continue;
    const einheitRoh = m[2]?.toLowerCase();
    const einheit = einheitRoh ? (einheitRoh.startsWith("m") ? "m" : "Stück") : /dose|schalter|steckdose|ventil|klemme/i.test(m[3]) ? "Stück" : null;
    liste.push({
      bezeichnung: m[3].replace(/^(?:meter|m)\s+/i, "").trim(),
      menge: zahl(m[1]),
      einheit,
      zitat: k,
      unsicher: einheit === null,
    });
  }
  return liste;
}

function findeBaustelle(text: string, e: KiEingabe): { hinweis: string | null; ids: string[] } {
  // Je Baustelle zählen, wie viele ihrer Begriffe vorkommen; nur die besten bleiben Kandidaten.
  const treffer: { id: string; punkte: number; hinweis: string }[] = [];
  for (const b of e.baustellen) {
    const begriffe = [...new Set([b.kunde, b.bezeichnung, ...b.suchbegriffe]
      .flatMap((s) => s.split(/[,|]/))
      .map((s) => s.replace(/^(familie|fam\.|herr|frau|firma)\s+/i, "").trim())
      .filter((s) => s.length >= 4))];
    let punkte = 0;
    let hinweis: string | null = null;
    for (const begriff of begriffe) {
      const re = new RegExp(`\\b(?:bei|beim|in der|im|am)?\\s*${begriff.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      const m = re.exec(text);
      if (m) {
        punkte++;
        hinweis ??= m[0].trim();
      }
    }
    if (punkte && hinweis) treffer.push({ id: b.id, punkte, hinweis });
  }
  if (!treffer.length) return { hinweis: null, ids: [] };
  const max = Math.max(...treffer.map((t) => t.punkte));
  const beste = treffer.filter((t) => t.punkte === max);
  // Mehrere Baustellen mit verschiedenen Kunden in einer Nachricht bleiben alle erhalten (Aufteilung).
  const ids = beste.length === 1 && treffer.some((t) => t.punkte < max && !sameKunde(e, t.id, beste[0].id)) ? treffer.map((t) => t.id) : beste.map((t) => t.id);
  return { hinweis: beste[0].hinweis, ids };
}

function sameKunde(e: KiEingabe, a: string, b: string) {
  return e.baustellen.find((x) => x.id === a)?.kunde === e.baustellen.find((x) => x.id === b)?.kunde;
}

const INFINITIV: Record<string, string> = {
  erneuert: "erneuern", getauscht: "tauschen", ausgetauscht: "austauschen", ersetzt: "ersetzen", gemacht: "machen",
  verlegt: "verlegen", repariert: "reparieren", installiert: "installieren", montiert: "montieren", gelegt: "legen",
  gesetzt: "setzen", abgedichtet: "abdichten", nachgerüstet: "nachrüsten", gezogen: "ziehen", eingebaut: "einbauen",
  angeschlossen: "anschließen", geöffnet: "öffnen", freigelegt: "freilegen", aufgestemmt: "aufstemmen", gespült: "spülen",
};

/** "Bei Berger muss die alte Verteilung erneuert werden" → "Alte Verteilung erneuern" */
export function zusatzTitel(satz: string): string {
  let t = satz.replace(/^(?:bei|beim)\s+\S+\s+/i, "").replace(/\b(?:weil|da|wegen)\b.*$/i, "").trim();
  const m = /^(?:.*?\b)?(?:muss|müsste|sollte|braucht)\s+(?:man\s+)?(?:noch\s+)?(?:die|der|das|den|eine?n?)?\s*(.+?)\s+(\S+)\s+werden\b/i.exec(t);
  if (m) t = `${m[1]} ${INFINITIV[m[2].toLowerCase()] ?? m[2]}`;
  t = t.replace(/[,\s]+$/, "");
  return grossAnfang(t);
}

function grossAnfang(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export class BeispielAiProvider implements AiProvider {
  async auswerten(e: KiEingabe): Promise<KiErgebnis> {
    return { auswertung: werteAus(e), modell: "beispiel", beispiel: true };
  }
}

export function werteAus(e: KiEingabe): KiAuswertung {
  const text = e.nachricht.trim();
  const leer: KiAuswertung = { absicht: "kein_bezug", vorgaenge: [], korrekturen: [], unklar: null };

  if (text.length < 2) return { ...leer, absicht: "unverstaendlich", unklar: "Nachricht ist leer" };
  if (/was fehlt/i.test(text)) return { ...leer, absicht: "frage_was_fehlt" };
  if (/(zeig|was hab ich).*heute/i.test(text)) return { ...leer, absicht: "frage_heute" };
  if (/letzte[nrs]?\s+(eintrag|bericht|nachricht)\b.*(ändern|aendern|korrigieren|falsch)|(ändern|korrigieren)\s+.*letzte[nrs]?\s+(eintrag|bericht)/i.test(text))
    return { ...leer, absicht: "letzten_aendern" };

  // Korrektur: "es waren 20 Meter, nicht 18"
  const korr = new RegExp(`(?:es waren|doch|sind)?\\s*(${ZAHL})\\s*(m|meter|stück|stunden)?\\s*,?\\s*nicht\\s+(${ZAHL})`, "i").exec(text);
  if (korr) {
    const einheit = korr[2]?.toLowerCase();
    const istStunden = einheit === "stunden";
    return {
      ...leer,
      absicht: "korrektur",
      korrekturen: [
        {
          feld: istStunden ? "stunden" : "material",
          bezeichnung: null,
          neue_menge: istStunden ? null : zahl(korr[1]),
          neue_einheit: einheit ? (einheit.startsWith("m") ? "m" : einheit === "stück" ? "Stück" : null) : null,
          neuer_text: null,
          neu_von: null,
          neu_bis: null,
          neu_dauer_stunden: istStunden ? zahl(korr[1]) : null,
          entfernen: false,
          zitat: korr[0].trim(),
        },
      ],
    };
  }

  // Zeitkorrektur zu einem offenen oder gezeigten Bericht: "es war bis 16 Uhr", "von 8 bis 12"
  if (e.offenerEntwurf) {
    const zk = new RegExp(`^\\s*(?:es war(?:en)?|war|doch|nur|nein,?)?\\s*(?:(?:von|ab)\\s+(${ZAHL})(?:[:.](\\d{2}))?\\s*(?:uhr)?\\s*)?bis\\s+(${ZAHL})(?:[:.](\\d{2}))?\\s*(?:uhr)?\\s*[.!]?\\s*$`, "i").exec(text);
    if (zk) {
      return {
        ...leer,
        absicht: "korrektur",
        korrekturen: [
          {
            feld: "stunden",
            bezeichnung: null,
            neue_menge: null,
            neue_einheit: null,
            neuer_text: null,
            neu_von: zk[1] ? uhrzeit(zk[1], zk[2], false) : null,
            neu_bis: uhrzeit(zk[3], zk[4], false),
            neu_dauer_stunden: null,
            entfernen: false,
            zitat: text,
          },
        ],
      };
    }
  }

  const baustelle = findeBaustelle(text, e);
  // Zwei Baustellen in einer Nachricht: in Abschnitte je Baustelle teilen.
  if (baustelle.ids.length >= 2) {
    const abschnitte: string[] = [];
    for (const satz of saetze(text)) {
      const nennt = findeBaustelle(satz.text, e).ids.length > 0;
      if (nennt || abschnitte.length === 0) abschnitte.push(satz.text);
      else abschnitte[abschnitte.length - 1] += `. ${satz.text}`;
    }
    if (abschnitte.length >= 2) {
      const teile = abschnitte.map((t) => werteAus({ ...e, nachricht: t }));
      const vorgaenge = teile.flatMap((t) => t.vorgaenge);
      if (vorgaenge.length >= 2) {
        // Zitate müssen im Original stehen; zusammengesetzte Abschnitte nur über ihre Einzelsätze.
        return { absicht: teile.some((t) => t.absicht === "bericht") ? "bericht" : teile[0].absicht, vorgaenge, korrekturen: [], unklar: null };
      }
    }
  }
  const stunden = findeStunden(text);
  const material = findeMaterial(text);
  const keinMaterial = /kein(?:en)?\s+material|nix verbaut|nichts verbaut|ohne material/i.test(text);
  const taetigkeitSatz = saetze(text).find((s) => TAETIGKEIT_VERBEN.test(s.text) && !/^\s*(\d|kein)/i.test(s.text));
  const behinderungSatz = saetze(text).find((s) =>
    /(behinderung\s*:|konnte(?:n)? nicht|gewartet|warten müssen|nicht fertig|noch nicht (?:abgebaut|da|geliefert)|kam (?:nicht|erst)|kein zugang|abgeschaltet|behindert)/i.test(s.text),
  );
  const vorherSatz = saetze(text).find((s) => ZUSATZ_VORHER.test(s.text));
  // Partizip im "muss ... werden"-Satz heißt nicht, dass die Arbeit schon gemacht ist.
  const schonErledigt = /schon erledigt|bereits (?:gemacht|erledigt)/i.test(text) || ERLEDIGT.test(vorherSatz ? text.replace(vorherSatz.text, "") : text);

  const hatInhalt =
    baustelle.ids.length > 0 || stunden.length > 0 || material.length > 0 || keinMaterial || taetigkeitSatz || vorherSatz;
  if (!hatInhalt) {
    if (e.erwartet && /\d/.test(text)) {
      return { ...leer, absicht: "unverstaendlich", unklar: "Die Angabe passt nicht zur Frage" };
    }
    return leer;
  }

  const grundTeil =
    /\b(?:weil|da|wegen)\b\s*(.+)$/i.exec(vorherSatz?.text ?? "")?.[1] ??
    saetze(text).find((s) => /^grund\b|kaputt|defekt|undicht|marode|veraltet|nicht mehr|keine?n?\s+(?:fi|schutz)/i.test(s.text) && s !== vorherSatz)?.text.replace(/^grund\s*:?\s*/i, "") ??
    null;
  const zusatz = vorherSatz
    ? {
        titel: zusatzTitel(vorherSatz.text),
        grund: grundTeil ? grossAnfang(grundTeil.trim()) : null,
        geschaetzte_stunden_genannt: stunden[0]?.dauer_stunden_genannt ?? null,
        material_hinweis: /material/i.test(text) ? "Material laut Monteur" : null,
        schon_erledigt: schonErledigt,
        zitat: vorherSatz.text,
        unsicher: true,
      }
    : null;
  const vorherNochOffen = Boolean(zusatz && !schonErledigt);

  const vorgang: KiVorgang = {
    baustelle_hinweis: baustelle.hinweis,
    baustelle_kandidaten: baustelle.ids,
    art: vorherNochOffen ? "zusatzarbeit_vorher" : /tagesbericht|laut auftrag|wie geplant/i.test(text) || (behinderungSatz && !zusatz) ? "tages" : "regie",
    taetigkeit: taetigkeitSatz && !vorherNochOffen
      ? (() => {
          // Nur die Beschreibung, ohne angehängte Zeiten und Mengen ("…, 8 bis 12 Uhr, 1 FI …").
          const teile = taetigkeitSatz.text.split(/,(?!\d)/);
          let n = 1;
          while (n < teile.length && !/\d|\buhr\b|stunde/i.test(teile[n])) n++;
          const zitat = teile.slice(0, n).join(",").trim();
          return { text: grossAnfang(zitat.replace(/^(?:danach\s+|dann\s+)?(bei|beim)\s+\S+\s+/i, "")), zitat, unsicher: false };
        })()
      : null,
    stunden: vorherNochOffen ? [] : stunden,
    material: vorherNochOffen ? [] : material,
    kein_material: keinMaterial,
    zusatzarbeit: zusatz,
    behinderung: behinderungSatz ? { text: behinderungSatz.text.replace(/^\s*behinderung\s*:\s*/i, ""), zitat: behinderungSatz.text } : null,
  };
  return { absicht: vorherNochOffen ? "zusatzarbeit_vorher" : "bericht", vorgaenge: [vorgang], korrekturen: [], unklar: null };
}
