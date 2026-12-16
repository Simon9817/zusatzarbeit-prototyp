import { z } from "zod";
import { csv, stunden } from "@/lib/export/csv";
import { bueroZugang, dateiAntwort } from "@/lib/export/zugang";

const Datum = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Stundenliste eines Zeitraums als CSV (z. B. für Lohnbüro oder Steuerberatung). */
export async function GET(request: Request) {
  const z_ = await bueroZugang();
  if (!z_) return new Response("Nicht angemeldet", { status: 401 });
  const url = new URL(request.url);
  const von = Datum.safeParse(url.searchParams.get("von"));
  const bis = Datum.safeParse(url.searchParams.get("bis"));
  if (!von.success || !bis.success) return new Response("Zeitraum fehlt", { status: 400 });
  const baustelle = z.string().uuid().safeParse(url.searchParams.get("baustelle"));
  let q = z_.db
    .from("stunden")
    .select("datum, von, bis, pause_minuten, dauer_minuten, mitarbeiter_name, unsicher, mitarbeiter(personalnummer), berichte!inner(id, art, status, baustelle_id, baustellen(bezeichnung, auftragsnummer, kunden(name)))")
    .eq("betrieb_id", z_.betriebId)
    .gte("datum", von.data)
    .lte("datum", bis.data)
    .order("datum");
  if (baustelle.success) q = q.eq("berichte.baustelle_id", baustelle.data);
  const { data } = await q;
  type Zeile = {
    datum: string;
    von: string | null;
    bis: string | null;
    pause_minuten: number | null;
    dauer_minuten: number;
    mitarbeiter_name: string | null;
    unsicher: boolean;
    mitarbeiter: { personalnummer: string | null } | null;
    berichte: { id: string; art: string; status: string; baustellen: { bezeichnung: string; auftragsnummer: string | null; kunden: { name: string } } };
  };
  const zeilen = ((data ?? []) as unknown as Zeile[]).sort((a, b) => (a.mitarbeiter_name ?? "").localeCompare(b.mitarbeiter_name ?? "", "de") || a.datum.localeCompare(b.datum));
  const inhalt = csv(
    ["Datum", "Mitarbeiter", "Personalnummer", "Kunde", "Baustelle", "Auftragsnummer", "Berichtsart", "Von", "Bis", "Pause (Min.)", "Stunden", "Bestätigt", "Unsicher", "Bericht-ID"],
    zeilen.map((r) => [
      r.datum.split("-").reverse().join("."),
      r.mitarbeiter_name,
      r.mitarbeiter?.personalnummer,
      r.berichte.baustellen.kunden.name,
      r.berichte.baustellen.bezeichnung,
      r.berichte.baustellen.auftragsnummer,
      r.berichte.art === "tages" ? "Tagesbericht" : "Regiebericht",
      r.von?.slice(0, 5),
      r.bis?.slice(0, 5),
      r.pause_minuten,
      stunden(r.dauer_minuten),
      r.berichte.status === "entwurf" ? "nein" : "ja",
      r.unsicher ? "ja" : "nein",
      r.berichte.id,
    ]),
  );
  return dateiAntwort(inhalt, "text/csv; charset=utf-8", `Stunden_${von.data}_bis_${bis.data}.csv`);
}
