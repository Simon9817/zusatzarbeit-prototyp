import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminDb } from "@/lib/db/admin";
import { demoZuruecksetzen } from "@/lib/seed/demo";

export const metadata: Metadata = { title: "Einrichten" };
export const dynamic = "force-dynamic";

/** Leere Datenbank? Dann legt ein Klick die erfundenen Demo-Betriebe an. */
async function leer() {
  const { count } = await adminDb().from("betriebe").select("id", { count: "exact", head: true });
  return (count ?? 0) === 0;
}

async function demoAnlegen() {
  "use server";
  if (!(await leer())) redirect("/anmelden");
  await demoZuruecksetzen(adminDb());
  redirect("/anmelden");
}

export default async function Einrichten() {
  if (!(await leer())) redirect("/anmelden");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <p className="feldname mb-2">Erster Start</p>
      <h1 className="mb-4 text-3xl font-bold tracking-tight">Demo einrichten</h1>
      <div className="blatt p-5">
        <p>Die Datenbank ist noch leer. Mit einem Klick werden zwei erfundene Betriebe (Elektro und SHK) mit Kunden, Baustellen und Mitarbeitern angelegt.</p>
        <form action={demoAnlegen} className="mt-5">
          <button className="knopf knopf-haupt w-full" type="submit">
            Demo-Daten anlegen
          </button>
        </form>
        <p className="mt-3 text-sm text-tinte-2">Diese Seite funktioniert nur, solange die Datenbank leer ist.</p>
      </div>
    </main>
  );
}
