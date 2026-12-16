import { linkZurueckziehen } from "@/app/(buero)/aktionen";
import { istVorbei } from "@/lib/domain/zeit";

type Link = {
  id: string;
  zweck: "freigabe" | "unterschrift";
  bericht_version: number | null;
  gueltig_bis: string;
  widerrufen_am: string | null;
  zuletzt_geoeffnet_am: string | null;
  erstellt_am: string;
};

const kurz = (iso: string) => new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" });

/** Liste der Kundenlinks mit Zustand. Offene Links lassen sich zurückziehen. */
export function KundenLinks({
  links,
  pfad,
  erledigtVersionen = [],
  beantwortet = false,
}: {
  links: Link[];
  pfad: string;
  erledigtVersionen?: number[];
  beantwortet?: boolean;
}) {
  if (!links.length) return <p className="p-4 text-sm text-tinte-2">Noch kein Link erstellt.</p>;
  return (
    <ul className="divide-y divide-linie">
      {links.map((l) => {
        const abgelaufen = istVorbei(l.gueltig_bis);
        const erledigt = l.bericht_version !== null && erledigtVersionen.includes(l.bericht_version);
        const zustand = erledigt ? "unterschrieben" : beantwortet && l.zweck === "freigabe" && !l.widerrufen_am ? "beantwortet" : l.widerrufen_am ? "zurückgezogen" : abgelaufen ? "abgelaufen" : "aktiv";
        return (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
            <div>
              <p className="font-medium">
                {l.zweck === "freigabe" ? "Freigabe-Link" : `Unterschrift-Link, Version ${l.bericht_version}`}{" "}
                <span className={`stempel ml-1 ${zustand === "aktiv" ? "text-signal" : zustand === "unterschrieben" || zustand === "beantwortet" ? "text-ok" : "text-tinte-3"}`}>{zustand}</span>
              </p>
              <p className="zahl text-xs text-tinte-2">
                erstellt {kurz(l.erstellt_am)} · {l.zuletzt_geoeffnet_am ? `zuletzt geöffnet ${kurz(l.zuletzt_geoeffnet_am)}` : "noch nicht geöffnet"} · gültig bis{" "}
                {kurz(l.gueltig_bis)}
              </p>
            </div>
            {zustand === "aktiv" && (
              <form action={linkZurueckziehen.bind(null, l.id, pfad)}>
                <button className="min-h-10 px-2 text-sm text-fehler underline underline-offset-4">Zurückziehen</button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
