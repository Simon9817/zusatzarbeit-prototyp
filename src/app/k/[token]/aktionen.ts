"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminDb } from "@/lib/db/admin";
import { linkAufloesen } from "@/lib/verarbeitung/kundenlink";
import { freigabeEntscheiden } from "@/lib/verarbeitung/zusatz";
import { unterschreiben } from "@/lib/verarbeitung/unterschrift";

export type FormularZustand = { fehler: string | null; erledigt?: boolean };

const Name = z.string().trim().min(2, "Bitte geben Sie Ihren Namen an.").max(100);

const EntscheidungSchema = z.object({
  entscheidung: z.enum(["freigegeben", "abgelehnt"]),
  name: Name,
  kommentar: z
    .string()
    .trim()
    .max(500)
    .transform((v) => v || null),
});

/** Kunde gibt eine Zusatzarbeit frei oder lehnt sie ab. Kein Konto, nur der Link. */
export async function entscheiden(token: string, _vorher: FormularZustand, form: FormData): Promise<FormularZustand> {
  const e = EntscheidungSchema.safeParse({
    entscheidung: form.get("entscheidung"),
    name: form.get("name") ?? "",
    kommentar: form.get("kommentar") ?? "",
  });
  if (!e.success) return { fehler: e.error.issues[0]?.message ?? "Bitte prüfen Sie Ihre Eingaben." };
  const db = adminDb();
  const l = await linkAufloesen(db, token);
  if (l.zustand !== "gueltig" || l.link.zweck !== "freigabe") return { fehler: "Dieser Link ist nicht mehr gültig." };
  const r = await freigabeEntscheiden(db, l.link, e.data);
  if (!r.ok) return { fehler: r.grund === "schon_entschieden" ? "Hierzu gibt es schon eine Entscheidung." : "Das ist leider nicht möglich." };
  revalidatePath(`/k/${token}`);
  return { fehler: null, erledigt: true };
}

const UnterschriftSchema = z.object({
  name: Name,
  bild: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "Bitte unterschreiben Sie im Feld."),
  bestaetigt: z.literal("ja", { message: "Bitte bestätigen Sie, dass Sie den Bericht gelesen haben." }),
});

export async function unterschreibenAktion(token: string, _vorher: FormularZustand, form: FormData): Promise<FormularZustand> {
  const e = UnterschriftSchema.safeParse({ name: form.get("name") ?? "", bild: form.get("bild") ?? "", bestaetigt: form.get("bestaetigt") ?? "" });
  if (!e.success) return { fehler: e.error.issues[0]?.message ?? "Bitte prüfen Sie Ihre Eingaben." };
  const db = adminDb();
  const l = await linkAufloesen(db, token);
  if (l.zustand !== "gueltig" || l.link.zweck !== "unterschrift") return { fehler: "Dieser Link ist nicht mehr gültig." };
  const bild = Buffer.from(e.data.bild.split(",")[1], "base64");
  const r = await unterschreiben(db, l.link, { name: e.data.name, bild: new Uint8Array(bild) });
  if (!r.ok) {
    const texte = {
      veraltet: "Der Bericht wurde inzwischen geändert. Bitte laden Sie die Seite neu oder fragen Sie nach dem neuen Link.",
      schon_unterschrieben: "Dieser Bericht ist bereits unterschrieben.",
      ungueltig: "Die Unterschrift konnte nicht gespeichert werden. Bitte versuchen Sie es noch einmal.",
    } as const;
    return { fehler: texte[r.grund] };
  }
  revalidatePath(`/k/${token}`);
  return { fehler: null, erledigt: true };
}
