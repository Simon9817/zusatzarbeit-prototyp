"use client";

/** Schickt eine Simulator-Nachricht. Gibt eine Fehlermeldung zurück oder null. */
export async function simulatorSenden(body: FormData): Promise<string | null> {
  const res = await fetch("/api/simulator", { method: "POST", body });
  if (res.ok) return null;
  const j = (await res.json().catch(() => null)) as { fehler?: string } | null;
  return j?.fehler ?? "Senden fehlgeschlagen. Bitte nochmal versuchen.";
}

export function textFormular(mitarbeiterId: string, text: string, sprache = false) {
  const f = new FormData();
  f.set("mitarbeiterId", mitarbeiterId);
  if (sprache) {
    f.set("typ", "sprache");
    f.set("beispielTranskript", text);
  } else {
    f.set("typ", "text");
    f.set("text", text);
  }
  return f;
}

export async function fotoFormular(mitarbeiterId: string, pfad: string) {
  const res = await fetch(pfad);
  if (!res.ok) return null;
  const f = new FormData();
  f.set("mitarbeiterId", mitarbeiterId);
  f.set("typ", "bild");
  f.set("foto", await res.blob(), pfad.split("/").pop() ?? "foto.jpg");
  return f;
}
