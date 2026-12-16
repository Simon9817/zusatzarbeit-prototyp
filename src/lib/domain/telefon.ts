/**
 * Bringt eine deutsche Handynummer in die Form +49…, wie WhatsApp sie liefert.
 * Gibt null zurück, wenn die Eingabe keine plausible Nummer ist.
 */
export function telefonNormalisieren(eingabe: string): string | null {
  let t = eingabe.trim().replace(/[\s()/-]/g, "");
  if (t.startsWith("00")) t = `+${t.slice(2)}`;
  else if (t.startsWith("0")) t = `+49${t.slice(1)}`;
  else if (/^49\d/.test(t)) t = `+${t}`;
  if (!/^\+\d{8,15}$/.test(t)) return null;
  return t;
}
