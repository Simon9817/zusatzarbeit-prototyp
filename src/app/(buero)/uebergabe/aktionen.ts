"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sitzung } from "@/lib/db/server";
import { adminDb } from "@/lib/db/admin";
import { ladeBericht, statusSetzen } from "@/lib/verarbeitung/bericht";
import { ladeZusatz, zusatzStatus } from "@/lib/verarbeitung/zusatz";

/** Markiert geprüfte Berichte (und ihre Zusatzarbeiten) als an die Abrechnung übergeben. */
export async function alsUebergebenMarkieren(f: FormData) {
  const s = await sitzung();
  if (f.get("bestaetigt") !== "on") redirect("/uebergabe?fehler=bestaetigen");
  const ids = z.array(z.string().uuid()).max(500).parse(f.getAll("bericht"));
  if (!ids.length) redirect("/uebergabe?fehler=auswahl");
  const db = adminDb();
  const akteur = `buero:${s.nutzerId}`;
  let n = 0;
  for (const id of ids) {
    const b = await ladeBericht(db, s.betriebId, id);
    if (b.status !== "geprueft") continue;
    await statusSetzen(db, s.betriebId, id, "uebergeben", akteur);
    n++;
    const { data: zz } = await db.from("zusatzarbeiten").select("id").eq("betrieb_id", s.betriebId).eq("bericht_id", id);
    for (const { id: zid } of zz ?? []) {
      const zus = await ladeZusatz(db, s.betriebId, zid);
      if (zus.status === "abrechnungsbereit") await zusatzStatus(db, zus, "uebergeben", akteur);
    }
  }
  revalidatePath("/", "layout");
  redirect(`/uebergabe?uebergeben=${n}`);
}
