"use client";
import { useActionState } from "react";

export type Meldung = { fehler: string | null; ok?: string | null };

/** Formular für eine Server-Aktion mit Rückmeldung (Fehler oder Erfolg) direkt darunter. */
export function AktionFormular({
  aktion,
  knopf,
  knopfKlasse = "knopf",
  className,
  children,
  encType,
}: {
  aktion: (v: Meldung, f: FormData) => Promise<Meldung>;
  knopf: string;
  knopfKlasse?: string;
  className?: string;
  children?: React.ReactNode;
  encType?: "multipart/form-data";
}) {
  const [zustand, senden, laeuft] = useActionState(aktion, { fehler: null });
  return (
    <form action={senden} className={className} encType={encType}>
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className={knopfKlasse} type="submit" disabled={laeuft}>
          {laeuft ? "Bitte warten …" : knopf}
        </button>
        <p aria-live="polite" className="text-sm">
          {zustand.fehler && <span className="text-fehler">{zustand.fehler}</span>}
          {!zustand.fehler && zustand.ok && <span className="text-ok">{zustand.ok}</span>}
        </p>
      </div>
    </form>
  );
}

export function Feld({ label, children, hinweis }: { label: string; children: React.ReactNode; hinweis?: string }) {
  return (
    <label className="block">
      <span className="feldname mb-1 block">{label}</span>
      {children}
      {hinweis && <span className="mt-1 block text-xs text-tinte-3">{hinweis}</span>}
    </label>
  );
}
