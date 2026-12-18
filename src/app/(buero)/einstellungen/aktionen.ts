"use server";
import { revalidatePath } from "next/cache";
import sharp from "sharp";
import { z } from "zod";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { adminDb } from "@/lib/db/admin";
import { telefonNormalisieren } from "@/lib/domain/telefon";
import { euroZuCent } from "@/lib/domain/geld-eingabe";
import { aufbewahrungAnwenden } from "@/lib/buero/loeschen";
import type { Meldung } from "@/components/aktion-formular";

const Id = z.string().uuid();
const txt = (f: FormData, k: string) => {
  const t = String(f.get(k) ?? "").trim();
  return t === "" ? null : t;
};
const fertig = (ok: string): Meldung => {
  revalidatePath("/einstellungen");
  return { fehler: null, ok };
};

/** Firma: Name, Anschrift, Kontakt, Standard-Stundensatz. */
export async function firmaSpeichern(_v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const name = txt(f, "name");
  if (!name) return { fehler: "Bitte einen Firmennamen eintragen." };
  const satz = euroZuCent(txt(f, "stundensatz"));
  if (Number.isNaN(satz)) return { fehler: "Stundensatz bitte als Zahl, z. B. 68,00." };
  const db = await nutzerDb();
  const { error } = await db
    .from("betriebe")
    .update({ name, anschrift: txt(f, "anschrift"), telefon: txt(f, "telefon"), email: txt(f, "email"), stundensatz_cent: satz })
    .eq("id", s.betriebId);
  if (error) return { fehler: "Speichern hat nicht geklappt." };
  revalidatePath("/", "layout");
  return fertig("Gespeichert.");
}

/** Logo: wird verkleinert, als PNG gespeichert und erscheint auf den PDFs. */
export async function logoHochladen(_v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const datei = f.get("logo");
  if (!(datei instanceof File) || datei.size === 0) return { fehler: "Bitte eine Bilddatei auswählen." };
  if (datei.size > 3 * 1024 * 1024) return { fehler: "Die Datei ist größer als 3 MB." };
  let png: Buffer;
  try {
    png = await sharp(Buffer.from(await datei.arrayBuffer()))
      .resize({ width: 600, height: 240, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch {
    return { fehler: "Das Bild konnte nicht gelesen werden (PNG oder JPG verwenden)." };
  }
  const admin = adminDb();
  const pfad = `${s.betriebId}/logo/logo-${Date.now()}.png`;
  const { data: alt } = await admin.from("betriebe").select("logo_pfad").eq("id", s.betriebId).single();
  const { error } = await admin.storage.from("medien").upload(pfad, png, { contentType: "image/png" });
  if (error) return { fehler: "Hochladen hat nicht geklappt." };
  await admin.from("betriebe").update({ logo_pfad: pfad }).eq("id", s.betriebId);
  if (alt?.logo_pfad?.startsWith(`${s.betriebId}/`)) await admin.storage.from("medien").remove([alt.logo_pfad]);
  return fertig("Logo gespeichert.");
}

export async function logoEntfernen(_v: Meldung): Promise<Meldung> {
  const s = await sitzung();
  const admin = adminDb();
  const { data: alt } = await admin.from("betriebe").select("logo_pfad").eq("id", s.betriebId).single();
  await admin.from("betriebe").update({ logo_pfad: null }).eq("id", s.betriebId);
  if (alt?.logo_pfad?.startsWith(`${s.betriebId}/`)) await admin.storage.from("medien").remove([alt.logo_pfad]);
  return fertig("Logo entfernt.");
}

/** Mitarbeiter anlegen oder ändern. Die Handynummer ist die Kennung im Chat. */
export async function mitarbeiterSpeichern(id: string | null, _v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const name = txt(f, "name");
  if (!name) return { fehler: "Bitte einen Namen eintragen." };
  const telefon = telefonNormalisieren(txt(f, "telefon") ?? "");
  if (!telefon) return { fehler: "Bitte eine gültige Handynummer eintragen, z. B. 0151 23456789." };
  const satz = euroZuCent(txt(f, "stundensatz"));
  if (Number.isNaN(satz)) return { fehler: "Stundensatz bitte als Zahl, z. B. 58,00." };
  const werte = { name, telefon, personalnummer: txt(f, "personalnummer"), stundensatz_cent: satz, aktiv: id ? f.get("aktiv") === "on" : true };
  const db = await nutzerDb();
  const { error } = id
    ? await db.from("mitarbeiter").update(werte).eq("betrieb_id", s.betriebId).eq("id", Id.parse(id))
    : await db.from("mitarbeiter").insert({ ...werte, betrieb_id: s.betriebId });
  if (error) return { fehler: error.code === "23505" ? "Diese Handynummer ist schon vergeben." : "Speichern hat nicht geklappt." };
  return fertig(id ? "Gespeichert." : `${name} ist angelegt.`);
}

/** Materialliste: Bezeichnung, Einheit, Preis, Artikelnummer. */
export async function materialSpeichern(id: string | null, _v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const bezeichnung = txt(f, "bezeichnung");
  const einheit = txt(f, "einheit");
  if (!bezeichnung || !einheit) return { fehler: "Bitte Bezeichnung und Einheit eintragen." };
  const preis = euroZuCent(txt(f, "preis"));
  if (Number.isNaN(preis)) return { fehler: "Preis bitte als Zahl, z. B. 0,95." };
  const werte = { bezeichnung, einheit, preis_cent: preis, artikelnummer: txt(f, "artikelnummer") };
  const db = await nutzerDb();
  const { error } = id
    ? await db.from("materialliste").update(werte).eq("betrieb_id", s.betriebId).eq("id", Id.parse(id))
    : await db.from("materialliste").insert({ ...werte, betrieb_id: s.betriebId });
  if (error) return { fehler: "Speichern hat nicht geklappt." };
  return fertig(id ? "Gespeichert." : `${bezeichnung} ist angelegt.`);
}

export async function materialEntfernen(id: string, _v: Meldung): Promise<Meldung> {
  const s = await sitzung();
  const db = await nutzerDb();
  const { error } = await db.from("materialliste").delete().eq("betrieb_id", s.betriebId).eq("id", Id.parse(id));
  if (error) return { fehler: "Entfernen hat nicht geklappt." };
  return fertig("Entfernt.");
}

/** Pflichtfelder, nach denen der Bot fragt. */
export async function pflichtfelderSpeichern(_v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const db = await nutzerDb();
  const pflichtfelder = {
    taetigkeit: f.get("taetigkeit") === "on",
    stunden: f.get("stunden") === "on",
    material_abfragen: f.get("material_abfragen") === "on",
  };
  const { error } = await db.from("betriebe").update({ pflichtfelder }).eq("id", s.betriebId);
  if (error) return { fehler: "Speichern hat nicht geklappt." };
  return fertig("Gespeichert. Der Bot fragt ab der nächsten Nachricht danach.");
}

/** Aufbewahrungsfrist speichern und sofort anwenden. */
export async function aufbewahrungSpeichern(_v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const tage = Number(txt(f, "tage"));
  if (!Number.isInteger(tage) || tage < 30 || tage > 3650) return { fehler: "Bitte eine Zahl zwischen 30 und 3650 Tagen eintragen." };
  const db = await nutzerDb();
  const { error } = await db.from("betriebe").update({ aufbewahrung_tage: tage }).eq("id", s.betriebId);
  if (error) return { fehler: "Speichern hat nicht geklappt." };
  const n = await aufbewahrungAnwenden(adminDb(), s.betriebId);
  return fertig(n ? `Gespeichert. ${n} ältere Einträge wurden gelöscht.` : "Gespeichert. Es gab nichts Älteres zu löschen.");
}

export async function fristSpeichern(_v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const stunden = Number(txt(f, "stunden"));
  if (!Number.isInteger(stunden) || stunden < 0 || stunden > 168) return { fehler: "Bitte eine ganze Zahl zwischen 0 und 168 Stunden eintragen." };
  const db = await nutzerDb();
  const { error } = await db.from("betriebe").update({ freigabe_frist_stunden: stunden }).eq("id", s.betriebId);
  if (error) return { fehler: "Speichern hat nicht geklappt." };
  return fertig(stunden ? `Gespeichert. Nach ${stunden} Stunden ohne Entscheidung wird der Monteur informiert.` : "Gespeichert. Die automatische Frist ist ausgeschaltet.");
}
