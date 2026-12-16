"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Lädt die Büro-Ansicht rechts neu, sobald links im Chat etwas Neues steht.
 * Die Kundenseite bleibt unangetastet, damit dort keine Eingabe verloren geht.
 */
export function RahmenNachladen({ stand }: { stand: string }) {
  const vorher = useRef(stand);
  useEffect(() => {
    if (vorher.current === stand) return;
    vorher.current = stand;
    const rahmen = document.querySelector<HTMLIFrameElement>('iframe[name="rechts"]');
    try {
      const fenster = rahmen?.contentWindow;
      if (fenster && !fenster.location.pathname.startsWith("/k/")) fenster.location.reload();
    } catch {
      // Anderer Ursprung: nichts tun.
    }
  }, [stand]);
  return null;
}

/**
 * Sicherheitsnetz für die Vorführung: lädt die Seite alle paar Sekunden nach,
 * falls ein Live-Ereignis unterwegs verloren geht (z. B. im WLAN beim Kunden).
 */
export function RegelmaessigNachladen({ sekunden = 3 }: { sekunden?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, sekunden * 1000);
    return () => clearInterval(t);
  }, [router, sekunden]);
  return null;
}
