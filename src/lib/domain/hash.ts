import { createHash } from "node:crypto";

/** JSON mit sortierten Schlüsseln, damit der Hash stabil ist. */
export function kanonischesJson(wert: unknown): string {
  return JSON.stringify(sortiere(wert));
}

function sortiere(wert: unknown): unknown {
  if (Array.isArray(wert)) return wert.map(sortiere);
  if (wert && typeof wert === "object") {
    return Object.fromEntries(
      Object.keys(wert as Record<string, unknown>)
        .sort()
        .map((k) => [k, sortiere((wert as Record<string, unknown>)[k])]),
    );
  }
  return wert;
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function inhaltsHash(wert: unknown): string {
  return sha256(kanonischesJson(wert));
}
