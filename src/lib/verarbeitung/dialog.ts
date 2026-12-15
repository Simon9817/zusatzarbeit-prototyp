import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { aiProvider, speechProvider, messagingProvider } from "@/lib/providers";
import { KiUngueltig } from "@/lib/providers/ai/types";
import { VorgangSchema, type KiEingabe, type KiVorgang } from "@/lib/ki/schema";
import { heuteIso } from "@/lib/domain/zeit";
import { normalisiere } from "@/lib/domain/zahlen";
import {
  entwurfAnlegen,
  fehlendeAngaben,
  korrekturAnwenden,
  ladeBericht,
  ladePositionen,
  offenenEntwurfFinden,
  versionAnlegen,
  vorgangUebernehmen,
  zusammenfassungText,
  nachrichtVerknuepfen,
  type BerichtZeile,
  type Fehlend,
  type Pflichtfelder,
} from "./bericht";
import { T } from "./texte";
import { istZustimmung } from "./zustimmung";

/** Worauf der Bot beim Monteur wartet. */
const ZustandSchema = z.object({
  erwartet: z
    .discriminatedUnion("art", [
      z.object({ art: z.literal("bestaetigung"), berichtId: z.string() }),
      z.object({ art: z.literal("angabe"), feld: z.enum(["taetigkeit", "stunden", "material"]), berichtId: z.string() }),
      z.object({
        art: z.literal("baustelle"),
        optionen: z.array(z.string()),
        vorgang: VorgangSchema,
        nachrichtId: z.string(),
      }),
    ])
    .nullable()
    .default(null),
  warteschlange: z.array(z.object({ vorgang: VorgangSchema, nachrichtId: z.string() })).default([]),
  kiHinweisAm: z.string().nullable().default(null),
});
type Zustand = z.infer<typeof ZustandSchema>;

type Kontext = {
  db: SupabaseClient;
  betrieb: { id: string; name: string; pflichtfelder: Pflichtfelder };
  mitarbeiter: { id: string; name: string; telefon: string };
  kollegen: { id: string; name: string }[];
  nachricht: { id: string; text: string; kanal: "simulator" | "whatsapp" };
  zustand: Zustand;
  antworten: string[];
  beispiel: boolean;
};


export async function nachrichtVerarbeiten(db: SupabaseClient, nachrichtId: string): Promise<void> {
  const { data: n, error } = await db
    .from("nachrichten")
    .select("id, betrieb_id, mitarbeiter_id, kanal, typ, text, transkript, gegenstelle, roh")
    .eq("id", nachrichtId)
    .single();
  if (error || !n) throw new Error("Nachricht nicht gefunden");
  const b = n.betrieb_id as string;

  const [{ data: betrieb }, { data: ma }, { data: kollegen }, { data: gespraech }] = await Promise.all([
    db.from("betriebe").select("id, name, pflichtfelder").eq("id", b).single(),
    db.from("mitarbeiter").select("id, name, telefon").eq("betrieb_id", b).eq("id", n.mitarbeiter_id).single(),
    db.from("mitarbeiter").select("id, name").eq("betrieb_id", b).eq("aktiv", true),
    db.from("gespraeche").select("zustand").eq("betrieb_id", b).eq("mitarbeiter_id", n.mitarbeiter_id).maybeSingle(),
  ]);
  if (!betrieb || !ma) throw new Error("Betrieb oder Mitarbeiter fehlt");

  const k: Kontext = {
    db,
    betrieb: { id: betrieb.id, name: betrieb.name, pflichtfelder: betrieb.pflichtfelder as Pflichtfelder },
    mitarbeiter: ma,
    kollegen: kollegen ?? [],
    nachricht: { id: n.id, text: "", kanal: n.kanal },
    zustand: ZustandSchema.parse(gespraech?.zustand ?? {}),
    antworten: [],
    beispiel: false,
  };

  // 1. Text ermitteln (Sprache → Text). Unverständliches wird nicht geraten.
  let text: string | null = n.text;
  if (n.typ === "sprache") {
    text = n.transkript;
    if (!text) {
      const audio = await sprachdateiLaden(db, b, n.id, n.roh as Record<string, unknown> | null);
      const t = audio ? await speechProvider().transkribieren(audio) : ({ ok: false, grund: "fehler" } as const);
      if (!t.ok) {
        k.antworten.push(t.grund === "nicht_verfuegbar" ? T.spracheBeispielmodus : T.spracheUnverstaendlich);
        return abschliessen(k);
      }
      text = t.text;
      if (t.beispiel) k.beispiel = true;
      await db.from("nachrichten").update({ transkript: t.text, transkript_quelle: t.quelle }).eq("betrieb_id", b).eq("id", n.id);
    }
  }
  if (n.typ === "bild" && !text) {
    k.antworten.push(T.fotoGespeichert);
    return abschliessen(k);
  }
  k.nachricht.text = (text ?? "").trim();
  if (!k.nachricht.text) {
    k.antworten.push(T.spracheUnverstaendlich);
    return abschliessen(k);
  }

  const erwartet = k.zustand.erwartet;

  // 2. Bestätigung der Zusammenfassung
  if (erwartet?.art === "bestaetigung" && istZustimmung(k.nachricht.text)) {
    await berichtBestaetigen(k, erwartet.berichtId);
    return abschliessen(k);
  }

  // 3. Auswahl der Baustelle aus Vorschlägen
  if (erwartet?.art === "baustelle") {
    const wahl = await baustellenWahl(k, erwartet.optionen, k.nachricht.text);
    if (wahl) {
      k.zustand.erwartet = null;
      await vorgangVerarbeiten(k, { ...erwartet.vorgang, baustelle_kandidaten: [wahl] }, erwartet.nachrichtId, true);
      return abschliessen(k);
    }
  }

  // 4. KI-Auswertung
  const eingabe = await kiEingabe(k);
  let ergebnis;
  try {
    ergebnis = await aiProvider().auswerten(eingabe);
  } catch (e) {
    if (e instanceof KiUngueltig) {
      k.antworten.push(T.anBueroWeitergegeben);
      await abschliessen(k);
      throw e; // Auftrag als Fehler sichtbar machen
    }
    throw e;
  }
  if (ergebnis.beispiel) k.beispiel = true;
  const a = ergebnis.auswertung;

  switch (a.absicht) {
    case "kein_bezug":
      k.antworten.push(T.keinBezug(k.betrieb.name));
      break;
    case "unverstaendlich":
      k.antworten.push(T.unverstaendlich(a.unklar));
      break;
    case "frage_was_fehlt":
      await wasFehlt(k);
      break;
    case "frage_heute":
      await zeigeHeute(k);
      break;
    case "korrektur": {
      const berichtId = await aktuellerBerichtId(k);
      if (!berichtId) {
        k.antworten.push(T.nichtsZumKorrigieren);
        break;
      }
      const bericht = await ladeBericht(k.db, k.betrieb.id, berichtId);
      for (const korr of a.korrekturen) {
        const r = await korrekturAnwenden(k.db, bericht, korr, k.nachricht);
        if (!r.ok) {
          k.antworten.push(r.hinweis ?? T.unverstaendlich(null));
          return abschliessen(k);
        }
      }
      // Neue Vorgänge in derselben Nachricht zusätzlich übernehmen
      for (const v of a.vorgaenge) await vorgangUebernehmen(k.db, bericht, v, k.nachricht, k.mitarbeiter, k.kollegen);
      await weiterMitBericht(k, berichtId, "Geändert.");
      break;
    }
    case "bericht":
    case "zusatzarbeit_vorher": {
      if (a.vorgaenge.length === 0) {
        k.antworten.push(T.unverstaendlich(null));
        break;
      }
      const [erster, ...rest] = a.vorgaenge;
      k.zustand.warteschlange.push(...rest.map((v) => ({ vorgang: v, nachrichtId: k.nachricht.id })));
      if (rest.length) k.antworten.push(T.mehrereBaustellen(a.vorgaenge.length));
      await vorgangVerarbeiten(k, erster, k.nachricht.id, false);
      break;
    }
  }
  return abschliessen(k);
}

async function vorgangVerarbeiten(k: Kontext, v: KiVorgang, nachrichtId: string, baustelleGewaehlt: boolean) {
  const erwartet = k.zustand.erwartet;

  // Antwort auf eine Rückfrage ohne Baustellennennung gehört zum offenen Bericht.
  if (!v.baustelle_hinweis && v.baustelle_kandidaten.length === 0 && erwartet && erwartet.art !== "baustelle") {
    const bericht = await ladeBericht(k.db, k.betrieb.id, erwartet.berichtId);
    if (bericht.status === "entwurf") {
      const nw = await vorgangUebernehmen(k.db, bericht, v, k.nachricht, k.mitarbeiter, k.kollegen);
      return weiterMitBericht(k, bericht.id, undefined, nw.rueckfragen);
    }
  }

  // Baustelle zuordnen
  const kandidaten = await gueltigeKandidaten(k, v);
  if (kandidaten.length !== 1 && !baustelleGewaehlt) {
    const optionen = kandidaten.length > 1 ? kandidaten.slice(0, 3) : await vorschlaege(k, v.baustelle_hinweis);
    if (optionen.length === 0) {
      k.antworten.push(T.keineBaustellen);
      return;
    }
    k.zustand.erwartet = { art: "baustelle", optionen, vorgang: v, nachrichtId };
    const namen = await baustellenNamen(k, optionen);
    k.antworten.push(T.welcheBaustelle(v.baustelle_hinweis, namen));
    return;
  }
  const baustelleId = kandidaten[0];

  if (v.art === "zusatzarbeit_vorher" && v.zusatzarbeit && !v.zusatzarbeit.schon_erledigt) {
    // Platzhalter: Die Freigabe-Strecke folgt in Etappe 3.
    k.antworten.push(T.zusatzarbeitPlatzhalter(v.zusatzarbeit.titel));
    return naechsterInWarteschlange(k);
  }

  const heute = heuteIso();
  let bericht =
    (await offenenEntwurfFinden(k.db, k.betrieb.id, k.mitarbeiter.id, baustelleId, heute)) ??
    (await entwurfAnlegen(k.db, k.betrieb.id, k.mitarbeiter.id, baustelleId, heute, v.art === "tages" ? "tages" : "regie", nachrichtId));
  const quelle = nachrichtId === k.nachricht.id ? k.nachricht : await nachrichtText(k, nachrichtId);
  const nw = await vorgangUebernehmen(k.db, bericht, v, quelle, k.mitarbeiter, k.kollegen);
  bericht = await ladeBericht(k.db, k.betrieb.id, bericht.id);
  return weiterMitBericht(k, bericht.id, undefined, nw.rueckfragen);
}

/** Fragt die nächste fehlende Angabe ab oder schickt die Zusammenfassung. */
async function weiterMitBericht(k: Kontext, berichtId: string, vorwort?: string, rueckfragen: string[] = []) {
  const bericht = await ladeBericht(k.db, k.betrieb.id, berichtId);
  const pos = await ladePositionen(k.db, k.betrieb.id, berichtId);
  if (rueckfragen.length) {
    k.zustand.erwartet = { art: "angabe", feld: "stunden", berichtId };
    k.antworten.push(`${rueckfragen[0]} ${T.frage.stunden}`);
    return;
  }
  const fehlt = fehlendeAngaben(bericht, pos, k.betrieb.pflichtfelder);
  if (fehlt.length) {
    const feld: Fehlend = fehlt[0];
    k.zustand.erwartet = { art: "angabe", feld, berichtId };
    k.antworten.push(vorwort ? `${vorwort} ${T.frage[feld]}` : T.frage[feld]);
    return;
  }
  if (bericht.status !== "entwurf") {
    // Änderung an bereits bestätigtem Bericht: neue Version, bei Unterschrift neue Unterschrift nötig.
    const { version } = await versionAnlegen(k.db, k.betrieb.id, berichtId, `monteur:${k.mitarbeiter.id}`, "Korrektur per Nachricht", "bestaetigt");
    k.zustand.erwartet = null;
    k.antworten.push(T.neueVersion(version));
    return;
  }
  const baustelle = await baustellenNamen(k, [bericht.baustelle_id]);
  k.zustand.erwartet = { art: "bestaetigung", berichtId };
  k.antworten.push(`${vorwort ? `${vorwort}\n` : ""}${zusammenfassungText(bericht, baustelle[0], pos)}\n\n${T.bitteBestaetigen}`);
}

async function berichtBestaetigen(k: Kontext, berichtId: string) {
  // Mit der Bestätigung gelten markierte Werte als vom Monteur geprüft.
  await k.db.from("stunden").update({ unsicher: false }).eq("betrieb_id", k.betrieb.id).eq("bericht_id", berichtId);
  await k.db.from("material").update({ unsicher: false }).eq("betrieb_id", k.betrieb.id).eq("bericht_id", berichtId);
  await nachrichtVerknuepfen(k.db, k.betrieb.id, berichtId, k.nachricht.id);
  await versionAnlegen(k.db, k.betrieb.id, berichtId, `monteur:${k.mitarbeiter.id}`, "Vom Monteur bestätigt", "bestaetigt");
  k.zustand.erwartet = null;
  k.antworten.push(T.gespeichert);
  await naechsterInWarteschlange(k);
}

async function naechsterInWarteschlange(k: Kontext) {
  const naechster = k.zustand.warteschlange.shift();
  if (naechster) await vorgangVerarbeiten(k, naechster.vorgang, naechster.nachrichtId, false);
}

async function gueltigeKandidaten(k: Kontext, v: KiVorgang): Promise<string[]> {
  const { data } = await k.db
    .from("baustellen")
    .select("id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("status", "aktiv")
    .in("id", v.baustelle_kandidaten.length ? v.baustelle_kandidaten : ["00000000-0000-0000-0000-000000000000"]);
  return (data ?? []).map((d) => d.id);
}

/** Bis zu drei Vorschläge: zuerst Namensähnlichkeit, dann zuletzt genutzte Baustellen. */
async function vorschlaege(k: Kontext, hinweis: string | null): Promise<string[]> {
  const { data } = await k.db
    .from("baustellen")
    .select("id, bezeichnung, suchbegriffe, kunden(name)")
    .eq("betrieb_id", k.betrieb.id)
    .eq("status", "aktiv");
  const liste = (data ?? []) as unknown as { id: string; bezeichnung: string; suchbegriffe: string[]; kunden: { name: string } }[];
  if (hinweis) {
    const woerter = normalisiere(hinweis).split(" ").filter((w) => w.length >= 4);
    const treffer = liste.filter((b) =>
      woerter.some((w) => normalisiere([b.bezeichnung, b.kunden.name, ...b.suchbegriffe].join(" ")).includes(w)),
    );
    if (treffer.length) return treffer.slice(0, 3).map((b) => b.id);
  }
  const { data: zuletzt } = await k.db
    .from("berichte")
    .select("baustelle_id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("mitarbeiter_id", k.mitarbeiter.id)
    .order("erstellt_am", { ascending: false })
    .limit(10);
  const ids = [...new Set((zuletzt ?? []).map((z) => z.baustelle_id as string))];
  for (const b of liste) if (!ids.includes(b.id)) ids.push(b.id);
  return ids.slice(0, 3);
}

async function baustellenWahl(k: Kontext, optionen: string[], text: string): Promise<string | null> {
  const nr = /^\s*([1-3])\s*[.)]?\s*$/.exec(text);
  if (nr) return optionen[Number(nr[1]) - 1] ?? null;
  const namen = await baustellenNamen(k, optionen);
  const t = normalisiere(text);
  const idx = namen.findIndex((n) => normalisiere(n).split(" ").some((w) => w.length >= 4 && t.includes(w)));
  return idx >= 0 ? optionen[idx] : null;
}

async function baustellenNamen(k: Kontext, ids: string[]): Promise<string[]> {
  const { data } = await k.db
    .from("baustellen")
    .select("id, bezeichnung, kunden(name)")
    .eq("betrieb_id", k.betrieb.id)
    .in("id", ids);
  const map = new Map(
    ((data ?? []) as unknown as { id: string; bezeichnung: string; kunden: { name: string } }[]).map((b) => [
      b.id,
      `${b.kunden.name}, ${b.bezeichnung}`,
    ]),
  );
  return ids.map((id) => map.get(id) ?? "?");
}

async function kiEingabe(k: Kontext): Promise<KiEingabe> {
  const { data } = await k.db
    .from("baustellen")
    .select("id, bezeichnung, adresse, suchbegriffe, kunden(name)")
    .eq("betrieb_id", k.betrieb.id)
    .eq("status", "aktiv");
  const baustellen = ((data ?? []) as unknown as {
    id: string;
    bezeichnung: string;
    adresse: string | null;
    suchbegriffe: string[];
    kunden: { name: string };
  }[]).map((b) => ({ id: b.id, bezeichnung: b.bezeichnung, kunde: b.kunden.name, adresse: b.adresse, suchbegriffe: b.suchbegriffe }));

  let offenerEntwurf: string | null = null;
  let erwartetText: string | null = null;
  const e = k.zustand.erwartet;
  if (e && e.art !== "baustelle") {
    const bericht = await ladeBericht(k.db, k.betrieb.id, e.berichtId);
    const pos = await ladePositionen(k.db, k.betrieb.id, e.berichtId);
    const name = (await baustellenNamen(k, [bericht.baustelle_id]))[0];
    offenerEntwurf = zusammenfassungText(bericht, name, pos);
    erwartetText =
      e.art === "bestaetigung"
        ? "Bestätigung oder Korrektur der Zusammenfassung"
        : { taetigkeit: "Tätigkeit", stunden: "Arbeitszeit", material: "Material oder 'kein Material'" }[e.feld];
  }
  return {
    nachricht: k.nachricht.text,
    heute: heuteIso(),
    absenderName: k.mitarbeiter.name,
    baustellen,
    offenerEntwurf,
    erwartet: erwartetText,
  };
}

async function aktuellerBerichtId(k: Kontext): Promise<string | null> {
  const e = k.zustand.erwartet;
  if (e && e.art !== "baustelle") return e.berichtId;
  const { data } = await k.db
    .from("berichte")
    .select("id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("mitarbeiter_id", k.mitarbeiter.id)
    .eq("datum", heuteIso())
    .order("aktualisiert_am", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

async function wasFehlt(k: Kontext) {
  const id = await aktuellerBerichtId(k);
  if (!id) {
    k.antworten.push(T.nichtsOffen);
    return;
  }
  const bericht: BerichtZeile = await ladeBericht(k.db, k.betrieb.id, id);
  const fehlt = fehlendeAngaben(bericht, await ladePositionen(k.db, k.betrieb.id, id), k.betrieb.pflichtfelder);
  if (!fehlt.length) {
    k.antworten.push(bericht.status === "entwurf" ? T.nurNochBestaetigen : T.nichtsFehlt);
    return;
  }
  k.zustand.erwartet = { art: "angabe", feld: fehlt[0], berichtId: id };
  k.antworten.push(T.frage[fehlt[0]]);
}

async function zeigeHeute(k: Kontext) {
  const { data } = await k.db
    .from("berichte")
    .select("id, status, baustelle_id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("mitarbeiter_id", k.mitarbeiter.id)
    .eq("datum", heuteIso());
  if (!data?.length) {
    k.antworten.push(T.heuteLeer);
    return;
  }
  const namen = await baustellenNamen(k, data.map((d) => d.baustelle_id));
  k.antworten.push(
    ["Heute:", ...data.map((d, i) => `- ${namen[i]}: ${d.status === "entwurf" ? "noch offen" : "gespeichert"}`)].join("\n"),
  );
}

async function nachrichtText(k: Kontext, id: string) {
  const { data } = await k.db.from("nachrichten").select("id, text, transkript").eq("betrieb_id", k.betrieb.id).eq("id", id).single();
  return { id, text: (data?.text ?? data?.transkript ?? "") as string };
}

async function sprachdateiLaden(db: SupabaseClient, betriebId: string, nachrichtId: string, roh: Record<string, unknown> | null) {
  const { data: medium } = await db
    .from("medien")
    .select("speicher_pfad, mime")
    .eq("betrieb_id", betriebId)
    .eq("nachricht_id", nachrichtId)
    .eq("art", "sprache")
    .maybeSingle();
  const beispielTranskript = typeof roh?.beispiel_transkript === "string" ? roh.beispiel_transkript : undefined;
  if (!medium) return beispielTranskript ? { daten: new Uint8Array(), mime: "audio/ogg", dateiname: "beispiel.ogg", beispielTranskript } : null;
  const { data } = await db.storage.from("medien").download(medium.speicher_pfad);
  if (!data) return null;
  return {
    daten: new Uint8Array(await data.arrayBuffer()),
    mime: medium.mime,
    dateiname: medium.speicher_pfad.split("/").pop() ?? "audio",
    beispielTranskript,
  };
}

/** Speichert den Gesprächszustand und verschickt die Antworten. */
async function abschliessen(k: Kontext) {
  const heute = heuteIso();
  if (k.antworten.length && k.zustand.kiHinweisAm !== heute) {
    k.antworten[0] = `${T.kiHinweis(k.betrieb.name)}\n\n${k.antworten[0]}`;
    k.zustand.kiHinweisAm = heute;
  }
  await k.db.from("gespraeche").upsert(
    {
      betrieb_id: k.betrieb.id,
      mitarbeiter_id: k.mitarbeiter.id,
      zustand: k.zustand,
      aktualisiert_am: new Date().toISOString(),
    },
    { onConflict: "mitarbeiter_id" },
  );
  const messaging = messagingProvider(k.nachricht.kanal);
  for (const text of k.antworten) {
    const voll = k.beispiel ? `${text}\n\n${T.beispielKennzeichnung}` : text;
    const { anbieterId } = await messaging.senden({
      betriebId: k.betrieb.id,
      mitarbeiterId: k.mitarbeiter.id,
      an: k.mitarbeiter.telefon,
      text: voll,
      antwortAuf: k.nachricht.id,
    });
    await k.db.from("nachrichten").insert({
      betrieb_id: k.betrieb.id,
      mitarbeiter_id: k.mitarbeiter.id,
      richtung: "ausgang",
      kanal: k.nachricht.kanal,
      anbieter_id: anbieterId,
      gegenstelle: k.mitarbeiter.telefon,
      typ: "text",
      text: voll,
      roh: { antwort_auf: k.nachricht.id, beispiel: k.beispiel },
    });
  }
}
