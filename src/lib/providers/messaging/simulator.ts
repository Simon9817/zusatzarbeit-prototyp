import "server-only";
import { randomUUID } from "node:crypto";
import type { Ausgehend, MessagingProvider } from "./types";

/**
 * Simulator: Es gibt kein externes Netz. Die Antwort wird wie jede
 * ausgehende Nachricht in `nachrichten` gespeichert (macht die Verarbeitung),
 * und der Simulator im Browser zeigt sie über Realtime an.
 */
export class SimulatorMessaging implements MessagingProvider {
  readonly kanal = "simulator" as const;
  async senden(nachricht: Ausgehend): Promise<{ anbieterId: string }> {
    void nachricht; // Inhalt wird von der Verarbeitung gespeichert
    return { anbieterId: `sim-aus-${randomUUID()}` };
  }
}
