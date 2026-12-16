"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sitzung } from "@/lib/db/server";
import { adminDb } from "@/lib/db/admin";
import { BearbeitungSchema, berichtBearbeiten } from "@/lib/verarbeitung/bearbeiten";

export type BearbeitenZustand = { fehler: string | null };

const zahl = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").trim().replace(",", ".");
  return t === "" ? null : Number(t);
};
const text = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").trim();
  return t === "" ? null : t;
};

export async function speichern(berichtId: string, _v: BearbeitenZustand, f: FormData): Promise<BearbeitenZustand> {
  const s = await sitzung();
  const id = z.string().uuid().parse(berichtId);
  const sIds = f.getAll("s_id");
  const mIds = f.getAll("m_id");
  const roh = {
    taetigkeit: String(f.get("taetigkeit") ?? ""),
    behinderung: String(f.get("behinderung") ?? ""),
    grund: String(f.get("grund") ?? ""),
    stunden: sIds.map((sid, i) => {
      const von = text(f.getAll("s_von")[i]);
      const bis = text(f.getAll("s_bis")[i]);
      return {
        id: text(sid),
        name: String(f.getAll("s_name")[i] ?? ""),
        von,
        bis,
        pause: zahl(f.getAll("s_pause")[i]),
        dauer: von && bis ? null : zahl(f.getAll("s_dauer")[i]),
      };
    }),
    material: mIds.map((mid, i) => ({
      id: text(mid),
      bezeichnung: String(f.getAll("m_bezeichnung")[i] ?? ""),
      menge: zahl(f.getAll("m_menge")[i]),
      einheit: String(f.getAll("m_einheit")[i] ?? ""),
    })),
  };
  const e = BearbeitungSchema.safeParse(roh);
  if (!e.success) return { fehler: e.error.issues[0]?.message ?? "Bitte Eingaben prüfen." };
  const r = await berichtBearbeiten(adminDb(), s.betriebId, id, e.data, `buero:${s.nutzerId}`);
  if (!r.ok) return { fehler: r.fehler };
  revalidatePath(`/berichte/${id}`);
  redirect(`/berichte/${id}`);
}
