import { z } from "zod";
import { nutzerDb } from "@/lib/db/server";
import { regieberichtPdf } from "@/lib/pdf/regiebericht";
import { datumDeutsch } from "@/lib/domain/zeit";
import type { BerichtInhalt } from "@/lib/verarbeitung/bericht";

/** PDF der aktuellen, unveränderlichen Berichtsversion. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return new Response("Nicht gefunden", { status: 404 });
  const db = await nutzerDb();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return new Response("Nicht angemeldet", { status: 401 });

  // RLS sorgt dafür, dass nur Berichte des eigenen Betriebs gefunden werden.
  const { data: v } = await db
    .from("bericht_versionen")
    .select("version, hash, inhalt, betrieb_id")
    .eq("bericht_id", id)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!v) return new Response("Für diesen Bericht gibt es noch keine bestätigte Version.", { status: 409 });

  const [{ data: betrieb }, { data: unterschrift }] = await Promise.all([
    db.from("betriebe").select("anschrift, telefon, email").eq("id", v.betrieb_id).single(),
    db.from("unterschriften").select("name, unterschrieben_am").eq("bericht_id", id).eq("bericht_version", v.version).maybeSingle(),
  ]);
  const inhalt = v.inhalt as BerichtInhalt;
  const pdf = await regieberichtPdf({
    inhalt,
    version: v.version,
    hash: v.hash,
    betriebAnschrift: betrieb?.anschrift ?? null,
    betriebKontakt: [betrieb?.telefon, betrieb?.email].filter(Boolean).join(" · ") || null,
    unterschrift: unterschrift
      ? { name: unterschrift.name, zeitpunkt: new Date(unterschrift.unterschrieben_am).toLocaleString("de-DE", { timeZone: "Europe/Berlin" }) }
      : null,
  });
  await db.from("exporte").insert({ betrieb_id: v.betrieb_id, art: "pdf", bericht_ids: [id], erstellt_von: auth.user.id });
  const name = `Regiebericht_${inhalt.kunde.replace(/[^A-Za-z0-9äöüÄÖÜß]+/g, "_")}_${datumDeutsch(inhalt.datum)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
