"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { adminDb } from "@/lib/db/admin";
import { auftraegeAbarbeiten } from "@/lib/verarbeitung/worker";
import { statusSetzen } from "@/lib/verarbeitung/bericht";

const Id = z.string().uuid();

/** Büro gibt den Bericht zur Abrechnung frei. */
export async function berichtGeprueft(berichtId: string) {
  const s = await sitzung();
  const db = await nutzerDb();
  await statusSetzen(db, s.betriebId, Id.parse(berichtId), "geprueft", `buero:${s.nutzerId}`);
  revalidatePath(`/berichte/${berichtId}`);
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
}
