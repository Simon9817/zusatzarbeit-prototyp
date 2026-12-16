"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Vorlage } from "@/lib/demo/nachrichten";
import { simulatorSenden } from "./senden";

export function Eingabe({
  mitarbeiterId,
  vorlagen = [],
}: {
  mitarbeiterId: string;
  vorlagen?: Vorlage[];
}) {
  const [text, setText] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();
  const [aufnahme, setAufnahme] = useState<MediaRecorder | null>(null);
  const stuecke = useRef<Blob[]>([]);
  const fotoFeld = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function senden(body: FormData) {
    setFehler(null);
    const f = await simulatorSenden(body);
    if (f) setFehler(f);
    else router.refresh();
  }

  function textSenden(t: string, sprache = false) {
    const inhalt = t.trim();
    if (!inhalt) return;
    const f = new FormData();
    f.set("mitarbeiterId", mitarbeiterId);
    if (sprache) {
      f.set("typ", "sprache");
      f.set("beispielTranskript", inhalt);
    } else {
      f.set("typ", "text");
      f.set("text", inhalt);
    }
    starte(async () => {
      await senden(f);
      if (!sprache) setText("");
    });
  }

  function fotoSenden(datei: Blob, name: string) {
    const f = new FormData();
    f.set("mitarbeiterId", mitarbeiterId);
    f.set("typ", "bild");
    f.set("foto", datei, name);
    if (text.trim()) f.set("text", text.trim());
    starte(async () => {
      await senden(f);
      setText("");
    });
  }

  async function demoFoto(pfad: string) {
    const res = await fetch(pfad);
    if (!res.ok) {
      setFehler("Beispielfoto nicht gefunden.");
      return;
    }
    fotoSenden(await res.blob(), pfad.split("/").pop() ?? "foto.jpg");
  }

  async function aufnahmeUmschalten() {
    if (aufnahme) {
      aufnahme.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      stuecke.current = [];
      rec.ondataavailable = (ev) => stuecke.current.push(ev.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setAufnahme(null);
        const blob = new Blob(stuecke.current, {
          type: rec.mimeType || "audio/webm",
        });
        const f = new FormData();
        f.set("mitarbeiterId", mitarbeiterId);
        f.set("typ", "sprache");
        f.set("audio", blob, "aufnahme.webm");
        starte(() => senden(f));
      };
      rec.start();
      setAufnahme(rec);
    } catch {
      setFehler("Kein Zugriff aufs Mikrofon. Bitte im Browser erlauben.");
    }
  }

  return (
    <div className="@container border-t-2 border-tinte bg-blatt p-3">
      {vorlagen.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2" aria-label="Vorlagen">
          {vorlagen.map((v) => (
            <button
              key={v.titel}
              type="button"
              disabled={laeuft}
              onClick={() =>
                v.foto ? demoFoto(v.foto) : textSenden(v.text, v.sprache)
              }
              className="min-h-10 rounded-[3px] border border-linie-stark bg-white px-3 text-sm hover:border-tinte"
              title={v.foto ? "Schickt ein erfundenes Beispielfoto" : v.text}
            >
              {v.titel}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          textSenden(text);
        }}
        className="flex flex-wrap gap-2 @md:flex-nowrap"
      >
        <label className="sr-only" htmlFor="nachricht">
          Nachricht
        </label>
        <textarea
          id="nachricht"
          value={text}
          onChange={(ev) => setText(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && !ev.shiftKey) {
              ev.preventDefault();
              textSenden(text);
            }
          }}
          rows={2}
          placeholder="Nachricht als Monteur schreiben …"
          className="eingabe min-h-12 w-full resize-none @md:w-auto @md:flex-1"
        />
        <input
          ref={fotoFeld}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label="Foto auswählen"
          onChange={(ev) => {
            const d = ev.target.files?.[0];
            if (d) fotoSenden(d, d.name);
            ev.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fotoFeld.current?.click()}
          className="knopf min-w-12 px-3"
          aria-label="Foto senden"
        >
          Foto
        </button>
        <button
          type="button"
          onClick={aufnahmeUmschalten}
          className={`knopf min-w-12 px-3 ${aufnahme ? "knopf-signal" : ""}`}
          aria-pressed={Boolean(aufnahme)}
          aria-label={
            aufnahme
              ? "Aufnahme beenden und senden"
              : "Sprachnachricht aufnehmen"
          }
        >
          {aufnahme ? "Stopp" : "Mikro"}
        </button>
        <button
          type="submit"
          disabled={laeuft || !text.trim()}
          className="knopf knopf-haupt flex-1 @md:flex-none"
        >
          Senden
        </button>
      </form>
      {fehler && (
        <p role="alert" className="mt-2 text-sm text-fehler">
          {fehler}
        </p>
      )}
    </div>
  );
}
