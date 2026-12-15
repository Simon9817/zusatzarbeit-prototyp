"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { nutzerDb } from "@/lib/db/server";

const Anmeldung = z.object({ email: z.string().email(), passwort: z.string().min(6).max(200) });

export type AnmeldeZustand = { fehler: string | null };

export async function anmelden(_vorher: AnmeldeZustand, form: FormData): Promise<AnmeldeZustand> {
  const eingabe = Anmeldung.safeParse({ email: form.get("email"), passwort: form.get("passwort") });
  if (!eingabe.success) return { fehler: "Bitte E-Mail und Passwort eingeben." };
  const db = await nutzerDb();
  const { error } = await db.auth.signInWithPassword({ email: eingabe.data.email, password: eingabe.data.passwort });
  if (error) return { fehler: "E-Mail oder Passwort stimmt nicht." };
  redirect("/heute");
}

export async function abmelden() {
  const db = await nutzerDb();
  await db.auth.signOut();
  redirect("/anmelden");
}
