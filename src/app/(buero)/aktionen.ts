"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { adminDb } from "@/lib/db/admin";
import { auftraegeAbarbeiten } from "@/lib/verarbeitung/worker";
import { ladeBericht, statusSetzen } from "@/lib/verarbeitung/bericht";
import { linkWiderrufen } from "@/lib/verarbeitung/kundenlink";
import { unterschriftLinkAnlegen } from "@/lib/verarbeitung/unterschrift";
import { keineAntwort, ladeZusatz, zurFreigabe, zusatzStatus } from "@/lib/verarbeitung/zusatz";
import { anMonteurSenden, mitarbeiterLaden } from "@/lib/verarbeitung/senden";
import { T } from "@/lib/verarbeitung/texte";

const Id = z.string().uuid();

/*
 * Büro-Aktionen. Die Sitzung bestimmt den Betrieb; alle Funktionen filtern
 * zusätzlich nach betrieb_id. Schreibzugriffe auf Protokoll und Nachrichten
 * laufen serverseitig, weil Büro-Nutzer diese Tabellen nur lesen dürfen.
 */

/** Büro gibt den Bericht zur Abrechnung frei. */
export async function berichtGeprueft(berichtId: string) {
  const s = await sitzung();
  const db = adminDb();
  const id = Id.parse(berichtId);
  const akteur = `buero:${s.nutzerId}`;
  await statusSetzen(db, s.betriebId, id, "geprueft", akteur);
  const { data: zid } = await db.from("zusatzarbeiten").select("id").eq("betrieb_id", s.betriebId).eq("bericht_id", id).limit(1).maybeSingle();
  if (zid) {
    const zz = await ladeZusatz(db, s.betriebId, zid.id);
    if (zz.status === "erledigt" || zz.status === "unterschrieben") await zusatzStatus(db, zz, "abrechnungsbereit", akteur);
  }
  revalidatePath(`/berichte/${id}`);
  revalidatePath("/heute");
}

/** Fehlgeschlagene Verarbeitung erneut anstoßen. */
export async function auftragNeuStarten(jobId: string) {
  const s = await sitzung();
  const db = await nutzerDb();
  const { error } = await db
    .from("verarbeitung_jobs")
    .update({ status: "offen", fehler: null, versuche: 0 })
    .eq("betrieb_id", s.betriebId)
    .eq("id", Id.parse(jobId))
    .eq("status", "fehler");
  if (error) throw new Error("Neustart nicht möglich");
  after(() => auftraegeAbarbeiten(adminDb()));
  revalidatePath("/heute");
  revalidatePath("/eingang");
}

export type LinkErgebnis = { fehler: string | null; url?: string };

/** Neuer Unterschrift-Link für die aktuelle Version; geht auch an den Monteur. */
export async function unterschriftLinkNeu(berichtId: string, _v: LinkErgebnis): Promise<LinkErgebnis> {
  const s = await sitzung();
  const db = adminDb();
  const bericht = await ladeBericht(db, s.betriebId, Id.parse(berichtId));
  if (bericht.status !== "bestaetigt") return { fehler: "Nur bestätigte, noch nicht unterschriebene Berichte brauchen einen Link." };
  const link = await unterschriftLinkAnlegen(db, s.betriebId, bericht.id, `buero:${s.nutzerId}`);
  const ma = await mitarbeiterLaden(db, s.betriebId, bericht.mitarbeiter_id);
  const { data: bs } = await db.from("baustellen").select("kunden(name)").eq("betrieb_id", s.betriebId).eq("id", bericht.baustelle_id).single();
  const kunde = (bs as unknown as { kunden: { name: string } } | null)?.kunden.name ?? "den Kunden";
  if (ma) await anMonteurSenden(db, { betriebId: s.betriebId, mitarbeiter: ma, texte: [T.unterschriftLink(kunde, link.url)], antwortAuf: null, bezug: { bericht: bericht.id } });
  revalidatePath(`/berichte/${bericht.id}`);
  return { fehler: null, url: link.url };
}

/** Neuer Freigabe-Link (alter wird ungültig); geht auch an den Monteur. */
export async function freigabeLinkNeu(zusatzId: string, _v: LinkErgebnis): Promise<LinkErgebnis> {
  const s = await sitzung();
  const db = adminDb();
  const zz = await ladeZusatz(db, s.betriebId, Id.parse(zusatzId));
  if (!["beim_kunden", "keine_antwort"].includes(zz.status)) return { fehler: "Für diese Zusatzarbeit ist keine Freigabe mehr offen." };
  const link = await zurFreigabe(db, zz, `buero:${s.nutzerId}`);
  const ma = await mitarbeiterLaden(db, s.betriebId, zz.mitarbeiter_id);
  const { data: bs } = await db.from("baustellen").select("kunden(name)").eq("betrieb_id", s.betriebId).eq("id", zz.baustelle_id).single();
  const kunde = (bs as unknown as { kunden: { name: string } } | null)?.kunden.name ?? "den Kunden";
  if (ma) await anMonteurSenden(db, { betriebId: s.betriebId, mitarbeiter: ma, texte: [T.zusatzLink(kunde, link.url)], antwortAuf: null, bezug: { zusatzarbeit: zz.id } });
  revalidatePath(`/zusatzarbeiten/${zz.id}`);
  return { fehler: null, url: link.url };
}

export async function keineAntwortMarkieren(zusatzId: string) {
  const s = await sitzung();
  const db = adminDb();
  const zz = await ladeZusatz(db, s.betriebId, Id.parse(zusatzId));
  if (zz.status !== "beim_kunden") return;
  await keineAntwort(db, zz, `buero:${s.nutzerId}`);
  revalidatePath(`/zusatzarbeiten/${zz.id}`);
  revalidatePath("/heute");
}

export async function linkZurueckziehen(linkId: string, pfad: string) {
  const s = await sitzung();
  await linkWiderrufen(adminDb(), s.betriebId, Id.parse(linkId));
  if (/^\/(berichte|zusatzarbeiten)\/[0-9a-f-]{36}$/.test(pfad)) revalidatePath(pfad);
}
