import { BERICHT_STATUS_TEXT, type BerichtStatus } from "@/lib/domain/zustaende";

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
