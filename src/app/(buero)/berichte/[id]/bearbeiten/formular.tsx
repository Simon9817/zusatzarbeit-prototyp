"use client";
import { useActionState, useState } from "react";
import type { BearbeitenZustand } from "./aktion";

export type SZeile = { id: string | null; name: string; von: string; bis: string; pause: string; dauer: string; quelle: string | null };
export type MZeile = { id: string | null; bezeichnung: string; menge: string; einheit: string; quelle: string | null };

let zaehler = 0;
const neuKey = () => `neu-${++zaehler}`;

export function Formular({
  aktion,
  taetigkeit,
  behinderung,
  stunden,
  material,
  unterschrieben,
}: {
  aktion: (v: BearbeitenZustand, f: FormData) => Promise<BearbeitenZustand>;
  taetigkeit: string;
  behinderung: string;
  stunden: SZeile[];
  material: MZeile[];
  unterschrieben: boolean;
}) {
  const [zustand, senden, laeuft] = useActionState(aktion, { fehler: null });
  const [st, setSt] = useState(stunden.map((s) => ({ ...s, key: s.id ?? neuKey() })));
  const [ma, setMa] = useState(material.map((m) => ({ ...m, key: m.id ?? neuKey() })));

  return (
    <form action={senden} className="blatt">
      <div className="zeile space-y-4 p-4 sm:p-5">
        <Feld label="Ausgeführte Arbeit" id="taetigkeit">
          <textarea id="taetigkeit" name="taetigkeit" defaultValue={taetigkeit} rows={3} className="eingabe w-full" required />
        </Feld>
        <Feld label="Behinderung (falls vorhanden)" id="behinderung">
          <textarea id="behinderung" name="behinderung" defaultValue={behinderung} rows={2} className="eingabe w-full" />
        </Feld>
      </div>

      <fieldset className="zeile p-4 sm:p-5">
        <legend className="feldname px-1">Arbeitszeit</legend>
        <p className="mb-3 text-sm text-tinte-2">Von–bis eintragen, oder nur die Dauer in Stunden. Die Summe rechnet die App.</p>
        <ul className="space-y-3">
          {st.map((s, i) => (
            <li key={s.key} className="grid grid-cols-2 gap-2 border border-linie p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] sm:items-end">
              <input type="hidden" name="s_id" value={s.id ?? ""} />
              <Klein label="Person" id={`s-name-${s.key}`} breit>
                <input id={`s-name-${s.key}`} name="s_name" defaultValue={s.name} className="eingabe w-full" required />
              </Klein>
              <Klein label="Von" id={`s-von-${s.key}`}>
                <input id={`s-von-${s.key}`} name="s_von" type="time" defaultValue={s.von} className="eingabe w-full" />
              </Klein>
              <Klein label="Bis" id={`s-bis-${s.key}`}>
                <input id={`s-bis-${s.key}`} name="s_bis" type="time" defaultValue={s.bis} className="eingabe w-full" />
              </Klein>
              <Klein label="Pause (Min.)" id={`s-pause-${s.key}`}>
                <input id={`s-pause-${s.key}`} name="s_pause" inputMode="numeric" defaultValue={s.pause} className="eingabe w-full" />
              </Klein>
              <Klein label="Dauer (Std.)" id={`s-dauer-${s.key}`}>
                <input id={`s-dauer-${s.key}`} name="s_dauer" inputMode="decimal" defaultValue={s.dauer} className="eingabe w-full" />
              </Klein>
              <button type="button" onClick={() => setSt(st.filter((_, j) => j !== i))} className="min-h-11 text-sm text-fehler underline underline-offset-4">
                Entfernen
              </button>
              {s.quelle && <p className="col-span-full text-xs text-tinte-2">Aus der Nachricht: „{s.quelle}“</p>}
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="knopf mt-3 min-h-10 text-sm"
          onClick={() => setSt([...st, { id: null, name: "", von: "", bis: "", pause: "", dauer: "", quelle: null, key: neuKey() }])}
        >
          Zeit hinzufügen
        </button>
      </fieldset>

      <fieldset className="zeile p-4 sm:p-5">
        <legend className="feldname px-1">Material</legend>
        <ul className="space-y-3">
          {ma.map((m, i) => (
            <li key={m.key} className="grid grid-cols-2 gap-2 border border-linie p-3 sm:grid-cols-[3fr_1fr_1fr_auto] sm:items-end">
              <input type="hidden" name="m_id" value={m.id ?? ""} />
              <Klein label="Bezeichnung" id={`m-bez-${m.key}`} breit>
                <input id={`m-bez-${m.key}`} name="m_bezeichnung" defaultValue={m.bezeichnung} className="eingabe w-full" required />
              </Klein>
              <Klein label="Menge" id={`m-menge-${m.key}`}>
                <input id={`m-menge-${m.key}`} name="m_menge" inputMode="decimal" defaultValue={m.menge} className="eingabe w-full" />
              </Klein>
              <Klein label="Einheit" id={`m-einheit-${m.key}`}>
                <input id={`m-einheit-${m.key}`} name="m_einheit" defaultValue={m.einheit} className="eingabe w-full" />
              </Klein>
              <button type="button" onClick={() => setMa(ma.filter((_, j) => j !== i))} className="min-h-11 text-sm text-fehler underline underline-offset-4">
                Entfernen
              </button>
              {m.quelle && <p className="col-span-full text-xs text-tinte-2">Aus der Nachricht: „{m.quelle}“</p>}
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="knopf mt-3 min-h-10 text-sm"
          onClick={() => setMa([...ma, { id: null, bezeichnung: "", menge: "", einheit: "", quelle: null, key: neuKey() }])}
        >
          Material hinzufügen
        </button>
      </fieldset>

      <div className="space-y-3 p-4 sm:p-5">
        <Feld label="Grund der Änderung (Pflicht)" id="grund">
          <input id="grund" name="grund" className="eingabe w-full" required minLength={3} placeholder="z. B. Monteur hat telefonisch 20 m statt 18 m gemeldet" />
        </Feld>
        <p className="border-l-4 border-warnung bg-warnung-hell p-3 text-sm">
          Speichern legt eine neue Version an. Die Originalnachrichten bleiben unverändert.
          {unterschrieben ? " Die Unterschrift des Kunden gilt nur für die bisherige Version; die neue muss neu unterschrieben werden." : ""}
        </p>
        {zustand.fehler && (
          <p role="alert" className="border-l-4 border-fehler bg-fehler-hell p-3 text-sm">
            {zustand.fehler}
          </p>
        )}
        <button className="knopf knopf-haupt" disabled={laeuft}>
          {laeuft ? "Wird gespeichert …" : "Als neue Version speichern"}
        </button>
      </div>
    </form>
  );
}

function Feld({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
      </label>
      {children}
    </div>
  );
}

function Klein({ label, id, breit, children }: { label: string; id: string; breit?: boolean; children: React.ReactNode }) {
  return (
    <div className={breit ? "col-span-2 sm:col-span-1" : ""}>
      <label htmlFor={id} className="feldname mb-1 block">
        {label}
      </label>
      {children}
    </div>
  );
}
