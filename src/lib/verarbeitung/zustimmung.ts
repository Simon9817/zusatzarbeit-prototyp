const JA_WOERTER = new Set(["ja", "jaa", "jo", "jep", "jup", "passt", "stimmt", "ok", "okay", "korrekt", "richtig", "genau", "alles", "so", "👍", "danke", "super", "perfekt"]);
const JA_KERN = new Set(["ja", "jaa", "jo", "jep", "jup", "passt", "stimmt", "ok", "okay", "korrekt", "richtig", "genau", "👍", "perfekt"]);
/** Reine Zustimmung wie "ja", "ja passt", "passt so, danke". */
export function istZustimmung(text: string): boolean {
  const woerter = text.toLowerCase().replace(/[.,!]/g, " ").split(/\s+/).filter(Boolean);
  return woerter.length > 0 && woerter.length <= 5 && woerter.every((w) => JA_WOERTER.has(w)) && woerter.some((w) => JA_KERN.has(w));
}
