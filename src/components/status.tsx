import {
  BERICHT_STATUS_TEXT,
  ZUSATZARBEIT_STATUS_TEXT,
  type BerichtStatus,
  type ZusatzarbeitStatus,
} from "@/lib/domain/zustaende";

const FARBE: Record<BerichtStatus, string> = {
  entwurf: "text-tinte-3",
  bestaetigt: "text-signal",
  unterschrieben: "text-signal",
  geprueft: "text-ok",
  uebergeben: "text-durchschlag",
};

export function BerichtStempel({ status }: { status: BerichtStatus }) {
  return <span className={`stempel ${FARBE[status]}`}>{BERICHT_STATUS_TEXT[status]}</span>;
}

const ZFARBE: Record<ZusatzarbeitStatus, string> = {
  entwurf: "text-tinte-3",
  beim_kunden: "text-signal",
  keine_antwort: "text-signal",
  freigegeben: "text-ok",
  abgelehnt: "text-fehler",
  erledigt: "text-tinte",
  unterschrieben: "text-tinte",
  abrechnungsbereit: "text-ok",
  uebergeben: "text-durchschlag",
};

export function ZusatzStempel({ status }: { status: ZusatzarbeitStatus }) {
  return <span className={`stempel ${ZFARBE[status]}`}>{ZUSATZARBEIT_STATUS_TEXT[status]}</span>;
}

/** Dauerhafte Markierung: nie entfernbar, immer sichtbar. */
export function OhneFreigabe() {
  return <span className="stempel border-signal bg-signal-hell text-signal">Ohne vorherige Freigabe</span>;
}
