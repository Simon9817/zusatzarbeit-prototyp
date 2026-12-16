"use client";
import { useEffect, useId, useRef } from "react";
import { useRouter } from "next/navigation";
import { browserDb } from "@/lib/db/browser";

/**
 * Lädt die Seite neu, sobald sich in den genannten Tabellen etwas für den
 * eigenen Betrieb ändert (Supabase Realtime, Row Level Security greift).
 */
export function LiveAktualisierung({
  url,
  schluessel,
  betriebId,
  tabellen,
}: {
  url: string;
  schluessel: string;
  betriebId: string;
  tabellen: string[];
}) {
  const router = useRouter();
  // Eigener Kanalname je Einbindung: Supabase verbietet zwei gleichnamige Kanäle.
  const kennung = useId().replace(/[^a-zA-Z0-9]/g, "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liste = tabellen.join(",");
  useEffect(() => {
    const db = browserDb(url, schluessel);
    const kanal = db.channel(`live-${betriebId}-${liste.replace(/,/g, "-")}-${kennung}`);
    for (const t of liste.split(",")) {
      kanal.on("postgres_changes", { event: "*", schema: "public", table: t, filter: `betrieb_id=eq.${betriebId}` }, () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => router.refresh(), 250);
      });
    }
    // Erst mit der Anmeldung verbinden: sonst gilt der Kanal als anonym und
    // die Zeilenrechte (RLS) lassen keine Ereignisse durch.
    let aktiv = true;
    void db.auth.getSession().then(({ data }) => {
      if (!aktiv) return;
      if (data.session) db.realtime.setAuth(data.session.access_token);
      kanal.subscribe();
    });
    return () => {
      aktiv = false;
      if (timer.current) clearTimeout(timer.current);
      void db.removeChannel(kanal);
    };
  }, [url, schluessel, betriebId, liste, router, kennung]);
  return null;
}
