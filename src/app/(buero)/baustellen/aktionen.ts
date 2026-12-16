"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { adminDb } from "@/lib/db/admin";
import { dateienDerBaustellen, dateienEntfernen } from "@/lib/buero/loeschen";
import type { Meldung } from "@/components/aktion-formular";

const Id = z.string().uuid();
const txt = (f: FormData, k: string) => {
  const t = String(f.get(k) ?? "").trim();
  return t === "" ? null : t;
};
const begriffe = (t: string | null) =>
  (t ?? "")
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 20);

/** Neue Baustelle, wahlweise mit neuem Kunden. */
export async function baustelleAnlegen(_v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const db = await nutzerDb();
  const bezeichnung = txt(f, "bezeichnung");
  if (!bezeichnung) return { fehler: "Bitte eine Bezeichnung für die Baustelle eintragen." };
  let kundeId = txt(f, "kunde_id");
  if (!kundeId || kundeId === "neu") {
    const name = txt(f, "kunde_name");
    if (!name) return { fehler: "Bitte einen Kunden wählen oder einen neuen Namen eintragen." };
    const { data, error } = await db
      .from("kunden")
      .insert({ betrieb_id: s.betriebId, name, ansprechpartner: txt(f, "ansprechpartner"), telefon: txt(f, "kunde_telefon"), anschrift: txt(f, "adresse") })
      .select("id")
      .single();
    if (error || !data) return { fehler: "Der Kunde konnte nicht angelegt werden." };
    kundeId = data.id as string;
  } else if (!Id.safeParse(kundeId).success) return { fehler: "Unbekannter Kunde." };
  const { data, error } = await db
    .from("baustellen")
    .insert({
      betrieb_id: s.betriebId,
      kunde_id: kundeId,
      bezeichnung,
      adresse: txt(f, "adresse"),
      auftragsnummer: txt(f, "auftragsnummer"),
      suchbegriffe: begriffe(txt(f, "suchbegriffe")),
    })
    .select("id")
    .single();
  if (error || !data) return { fehler: "Die Baustelle konnte nicht angelegt werden." };
  revalidatePath("/baustellen");
  redirect(`/baustellen/${data.id}`);
}

export async function baustelleSpeichern(id: string, _v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const bezeichnung = txt(f, "bezeichnung");
  if (!bezeichnung) return { fehler: "Bitte eine Bezeichnung eintragen." };
  const status = f.get("status") === "abgeschlossen" ? "abgeschlossen" : "aktiv";
  const db = await nutzerDb();
  const { error } = await db
    .from("baustellen")
    .update({ bezeichnung, adresse: txt(f, "adresse"), auftragsnummer: txt(f, "auftragsnummer"), suchbegriffe: begriffe(txt(f, "suchbegriffe")), status })
    .eq("betrieb_id", s.betriebId)
    .eq("id", Id.parse(id));
  if (error) return { fehler: "Speichern hat nicht geklappt." };
  revalidatePath(`/baustellen/${id}`);
  revalidatePath("/baustellen");
  return { fehler: null, ok: "Gespeichert." };
}

export async function kundeSpeichern(id: string, _v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  const name = txt(f, "name");
  if (!name) return { fehler: "Bitte einen Namen eintragen." };
  const db = await nutzerDb();
  const { error } = await db
    .from("kunden")
    .update({ name, ansprechpartner: txt(f, "ansprechpartner"), telefon: txt(f, "telefon"), email: txt(f, "email"), anschrift: txt(f, "anschrift") })
    .eq("betrieb_id", s.betriebId)
    .eq("id", Id.parse(id));
  if (error) return { fehler: "Speichern hat nicht geklappt." };
  revalidatePath("/baustellen", "layout");
  return { fehler: null, ok: "Gespeichert." };
}

const bestaetigt = (f: FormData) => f.get("bestaetigt") === "on";

/** Löscht eine Baustelle endgültig: Berichte, Zusatzarbeiten, Nachrichten, Fotos, Unterschriften. */
export async function baustelleLoeschen(id: string, _v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  if (!bestaetigt(f)) return { fehler: "Bitte zuerst bestätigen, dass alles endgültig gelöscht wird." };
  const bid = Id.parse(id);
  const db = await nutzerDb();
  const { data } = await db.from("baustellen").select("id").eq("betrieb_id", s.betriebId).eq("id", bid).maybeSingle();
  if (!data) return { fehler: "Baustelle nicht gefunden." };
  const admin = adminDb();
  await dateienEntfernen(admin, await dateienDerBaustellen(admin, s.betriebId, [bid]));
  const { error } = await db.rpc("baustelle_loeschen", { p_baustelle_id: bid });
  if (error) return { fehler: "Löschen hat nicht geklappt." };
  revalidatePath("/", "layout");
  redirect("/baustellen?geloescht=baustelle");
}

/** Löscht einen Kunden mit allen Baustellen und allem, was daran hängt. */
export async function kundeLoeschen(id: string, _v: Meldung, f: FormData): Promise<Meldung> {
  const s = await sitzung();
  if (!bestaetigt(f)) return { fehler: "Bitte zuerst bestätigen, dass alles endgültig gelöscht wird." };
  const kid = Id.parse(id);
  const db = await nutzerDb();
  const { data: bs } = await db.from("baustellen").select("id").eq("betrieb_id", s.betriebId).eq("kunde_id", kid);
  const admin = adminDb();
  await dateienEntfernen(admin, await dateienDerBaustellen(admin, s.betriebId, (bs ?? []).map((b) => b.id as string)));
  const { error } = await db.rpc("kunde_loeschen", { p_kunde_id: kid });
  if (error) return { fehler: "Löschen hat nicht geklappt." };
  revalidatePath("/", "layout");
  redirect("/baustellen?geloescht=kunde");
}
