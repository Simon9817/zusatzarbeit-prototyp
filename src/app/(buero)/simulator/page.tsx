import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { env } from "@/lib/env";
import { LiveAktualisierung } from "@/components/live";
import { LeerZustand } from "@/components/leer";
import { VORLAGEN } from "@/lib/demo/nachrichten";
import { Eingabe } from "@/components/chat/eingabe";
import { ChatVerlauf, chatLaden } from "@/components/chat/verlauf";

export const metadata: Metadata = { title: "Chat-Simulator" };

export default async function Simulator({ searchParams }: { searchParams: Promise<{ ma?: string }> }) {
  const { ma } = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const e = env();
  const [{ data: mitarbeiter }, { data: betrieb }] = await Promise.all([
    db.from("mitarbeiter").select("id, name, telefon").eq("betrieb_id", s.betriebId).eq("aktiv", true).order("name"),
    db.from("betriebe").select("gewerk").eq("id", s.betriebId).single(),
  ]);
  const aktiv = mitarbeiter?.find((m) => m.id === ma) ?? mitarbeiter?.[0];
  const chat = aktiv ? await chatLaden(db, s.betriebId, aktiv.id) : null;
  const vorlagen = VORLAGEN[betrieb?.gewerk === "shk" ? "shk" : "elektro"];

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <LiveAktualisierung
        url={e.NEXT_PUBLIC_SUPABASE_URL}
        schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
        betriebId={s.betriebId}
        tabellen={["nachrichten", "verarbeitung_jobs"]}
      />
      <p className="feldname">Testumgebung · ersetzt das Handy des Monteurs</p>
      <h1 className="text-3xl font-bold tracking-tight">Chat-Simulator</h1>
      <p className="mt-1 text-tinte-2">
        Nachrichten laufen durch dieselbe Verarbeitung wie später WhatsApp. Die Büro-Ansicht aktualisiert sich live.
      </p>

      {!mitarbeiter?.length ? (
        <div className="mt-6">
          <LeerZustand titel="Keine Mitarbeiter" text="Lege in den Einstellungen Mitarbeiter mit Handynummer an." />
        </div>
      ) : (
        <>
          <nav aria-label="Monteur wählen" className="mt-5 flex flex-wrap gap-2">
            {mitarbeiter.map((m) => (
              <Link
                key={m.id}
                href={`/simulator?ma=${m.id}`}
                aria-current={m.id === aktiv?.id ? "true" : undefined}
                className={`knopf min-h-11 text-sm ${m.id === aktiv?.id ? "knopf-haupt" : ""}`}
              >
                {m.name}
              </Link>
            ))}
          </nav>

          <section aria-label="Chat" className="mt-4 rounded-[3px] border-2 border-tinte bg-[#e9e5da]">
            <div className="flex items-center justify-between border-b-2 border-tinte bg-tinte px-4 py-2 text-blatt">
              <span className="font-semibold">Betriebs-Assistent</span>
              <span className="zahl text-xs opacity-80">{aktiv?.telefon}</span>
            </div>
            {chat && <ChatVerlauf {...chat} />}
            {aktiv && <Eingabe mitarbeiterId={aktiv.id} vorlagen={vorlagen} />}
          </section>
        </>
      )}
    </main>
  );
}
