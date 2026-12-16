import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { minutenAlsDezimal } from "@/lib/domain/zeit";
import { Formular } from "./formular";
import { speichern } from "./aktion";

export const metadata: Metadata = { title: "Bericht bearbeiten" };

export default async function Bearbeiten({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const s = await sitzung();
  const db = await nutzerDb();
  const { data: b } = await db
    .from("berichte")
    .select("id, status, version, taetigkeit, behinderung, baustellen(bezeichnung, kunden(name))")
    .eq("betrieb_id", s.betriebId)
    .eq("id", id)
    .maybeSingle();
  if (!b) notFound();
  const [{ data: stunden }, { data: material }] = await Promise.all([
    db.from("stunden").select("*").eq("betrieb_id", s.betriebId).eq("bericht_id", id).order("erstellt_am"),
    db.from("material").select("*").eq("betrieb_id", s.betriebId).eq("bericht_id", id).order("erstellt_am"),
  ]);
  const { data: verkn } = await db.from("bericht_nachrichten").select("nachricht_id").eq("betrieb_id", s.betriebId).eq("bericht_id", id);
  const ids = (verkn ?? []).map((v) => v.nachricht_id as string);
  const { data: original } = await db
    .from("nachrichten")
    .select("id, typ, text, transkript, empfangen_am")
    .eq("betrieb_id", s.betriebId)
    .eq("richtung", "eingang")
    .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"])
    .order("empfangen_am");
  const bs = b.baustellen as unknown as { bezeichnung: string; kunden: { name: string } };
  const gesperrt = b.status === "entwurf" || b.status === "uebergeben";

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <Link href={`/berichte/${id}`} className="text-sm text-tinte-2 underline underline-offset-4">
        ← Zurück zum Bericht
      </Link>
      <p className="feldname mt-3">Bearbeiten · aktuell Version {b.version}</p>
      <h1 className="text-2xl font-bold tracking-tight">{bs.kunden.name}</h1>
      <p className="mb-5 text-tinte-2">{bs.bezeichnung}</p>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div>
      {gesperrt ? (
        <p className="border-l-4 border-warnung bg-warnung-hell p-4">
          {b.status === "entwurf" ? "Der Monteur hat den Bericht noch nicht bestätigt." : "Der Bericht ist schon übergeben."} Bearbeiten ist nicht möglich.
        </p>
      ) : (
        <Formular
          aktion={speichern.bind(null, id)}
          taetigkeit={b.taetigkeit ?? ""}
          behinderung={b.behinderung ?? ""}
          unterschrieben={b.status === "unterschrieben"}
          stunden={(stunden ?? []).map((x) => ({
            id: x.id,
            name: x.mitarbeiter_name ?? "",
            von: x.von?.slice(0, 5) ?? "",
            bis: x.bis?.slice(0, 5) ?? "",
            pause: x.pause_minuten ? String(x.pause_minuten) : "",
            dauer: x.von && x.bis ? "" : minutenAlsDezimal(x.dauer_minuten),
            quelle: x.quelle_zitat,
          }))}
          material={(material ?? []).map((x) => ({
            id: x.id,
            bezeichnung: x.bezeichnung,
            menge: x.menge === null ? "" : String(Number(x.menge)).replace(".", ","),
            einheit: x.einheit ?? "",
            quelle: x.quelle_zitat,
          }))}
        />
      )}
      </div>
      <aside aria-labelledby="original" className="lg:sticky lg:top-4 lg:self-start">
        <div className="blatt">
          <h2 id="original" className="zeile px-4 py-3 text-lg font-semibold">
            Originalnachrichten
          </h2>
          <ol className="space-y-3 p-4">
            {(original ?? []).map((n) => (
              <li key={n.id} className="border border-linie-stark bg-white p-3">
                <p className="feldname mb-1">
                  {n.typ === "sprache" ? "Sprachnachricht (Transkript)" : n.typ === "bild" ? "Foto" : "Monteur"} ·{" "}
                  {new Date(n.empfangen_am).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}
                </p>
                <p className="whitespace-pre-wrap break-words">{n.text ?? n.transkript ?? ""}</p>
              </li>
            ))}
          </ol>
          <p className="border-t border-linie px-4 py-3 text-xs text-tinte-2">Unverändert gespeichert. Änderungen im Büro stehen mit Grund in der Versionsliste.</p>
        </div>
      </aside>
      </div>
    </main>
  );
}
