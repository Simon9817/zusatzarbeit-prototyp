/** Eine ausgehende Antwort an den Monteur. */
export type Ausgehend = {
  betriebId: string;
  mitarbeiterId: string | null;
  an: string;
  text: string;
  /** Verweis auf die eingehende Nachricht, auf die geantwortet wird. */
  antwortAuf: string | null;
};

export interface MessagingProvider {
  readonly kanal: "simulator" | "whatsapp";
  senden(nachricht: Ausgehend): Promise<{ anbieterId: string }>;
}
