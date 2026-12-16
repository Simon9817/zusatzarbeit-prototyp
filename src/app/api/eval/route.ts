import { bueroZugang } from "@/lib/export/zugang";
import { aiProvider } from "@/lib/providers";
import { evalLaufen } from "@/lib/eval/lauf";

// 30 Anfragen an die KI, vier gleichzeitig: braucht mehr als die üblichen Sekunden.
export const maxDuration = 300;

let laeuft = false;

/** Testsatz ausführen. Nur für angemeldete Chefs, nur per POST (kostet bei echter KI Geld). */
export async function POST() {
  const z = await bueroZugang();
  if (!z) return Response.json({ fehler: "Nicht angemeldet" }, { status: 401 });
  const { data } = await z.db.from("nutzer").select("rolle").eq("id", z.nutzerId).single();
  if (data?.rolle !== "chef") return Response.json({ fehler: "Nur für die Geschäftsführung" }, { status: 403 });
  if (laeuft) return Response.json({ fehler: "Der Testsatz läuft gerade schon. Bitte kurz warten." }, { status: 409 });
  laeuft = true;
  try {
    return Response.json(await evalLaufen(aiProvider()), { headers: { "Cache-Control": "no-store" } });
  } finally {
    laeuft = false;
  }
}
