"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Sicherheitsnetz zur Live-Aktualisierung: Solange der Assistent noch schreibt,
 * wird alle 1,5 Sekunden nachgeladen, falls ein Realtime-Ereignis verloren geht.
 */
export function NachladenSolange({ aktiv }: { aktiv: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!aktiv) return;
    const t = setInterval(() => router.refresh(), 1500);
    return () => clearInterval(t);
  }, [aktiv, router]);
  return null;
}
