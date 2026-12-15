import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";

/** Datenbankzugang als angemeldete Büro-Person. Row Level Security greift. */
export async function nutzerDb() {
  const e = env();
  const cookieStore = await cookies();
  return createServerClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (liste) => {
        try {
          for (const { name, value, options } of liste) cookieStore.set(name, value, options);
        } catch {
          // In Server Components dürfen keine Cookies gesetzt werden; die Sitzung
          // wird dann beim nächsten Server-Action- oder Proxy-Aufruf erneuert.
        }
      },
    },
  });
}

export type Sitzung = {
  nutzerId: string;
  betriebId: string;
  name: string;
  betriebName: string;
};

/** Liefert die angemeldete Person oder leitet zur Anmeldung um. */
export async function sitzung(): Promise<Sitzung> {
  const db = await nutzerDb();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) redirect("/anmelden");
  const { data } = await db
    .from("nutzer")
    .select("id, betrieb_id, name, betriebe(name)")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!data) redirect("/anmelden?fehler=kein-betrieb");
  const betrieb = data.betriebe as unknown as { name: string } | null;
  return {
    nutzerId: data.id,
    betriebId: data.betrieb_id,
    name: data.name,
    betriebName: betrieb?.name ?? "",
  };
}
