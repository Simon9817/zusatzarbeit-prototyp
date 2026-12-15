"use client";
import { useEffect, useRef } from "react";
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
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const db = browserDb(url, schluessel);
    const kanal = db.channel(`live-${betriebId}-${tabellen.join("-")}`);
    for (const t of tabellen) {
      kanal.on("postgres_changes", { event: "*", schema: "public", table: t, filter: `betrieb_id=eq.${betriebId}` }, () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => router.refresh(), 250);
      });
    }
    kanal.subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      void db.removeChannel(kanal);
    };
  }, [url, schluessel, betriebId, tabellen, router]);
  return null;
}
