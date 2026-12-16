"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sitzung } from "@/lib/db/server";
import { adminDb } from "@/lib/db/admin";
import { DEMO, demoZuruecksetzen } from "@/lib/seed/demo";

/**
 * Setzt den eigenen Demo-Betrieb auf den Ausgangszustand zurück.
 * Nur für die erfundenen Demo-Betriebe erlaubt, nie für echte Betriebe.
 */
export async function demoNeu(f: FormData) {
  const s = await sitzung();
  const schluessel = (Object.keys(DEMO) as ("elektro" | "shk")[]).find((k) => DEMO[k].betrieb.name === s.betriebName);
  if (!schluessel) redirect("/demo?fehler=kein-demo");
  await demoZuruecksetzen(adminDb(), { nur: schluessel });
  revalidatePath("/", "layout");
  const szenario = String(f.get("szenario") ?? "").replace(/[^a-z-]/g, "");
  redirect(`/demo?zurueckgesetzt=${Date.now()}${szenario ? `&szenario=${szenario}` : ""}`);
}
