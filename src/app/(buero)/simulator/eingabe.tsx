"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Vorlage } from "@/lib/demo/nachrichten";

export function Eingabe({ mitarbeiterId, vorlagen }: { mitarbeiterId: string; vorlagen: Vorlage[] }) {
  const [text, setText] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();
  const [aufnahme, setAufnahme] = useState<MediaRecorder | null>(null);
  const stuecke = useRef<Blob[]>([]);
  const router = useRouter();

  async function senden(body: FormData) {
    setFehler(null);
    const res = await fetch("/api/simulator", { method: "POST", body });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { fehler?: string } | null;
      setFehler(j?.fehler ?? "Senden fehlgeschlagen. Bitte nochmal versuchen.");
      return;
    }
    router.refresh();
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
        const blob = new Blob(stuecke.current, { type: rec.mimeType || "audio/webm" });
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
    <div className="border-t-2 border-tinte bg-blatt p-3">
      <div className="mb-3 flex flex-wrap gap-2" aria-label="Vorlagen">
        {vorlagen.map((v) => (
          <button
            key={v.titel}
            type="button"
            disabled={laeuft}
            onClick={() => textSenden(v.text, v.sprache)}
            className="min-h-10 rounded-[3px] border border-linie-stark bg-white px-3 text-sm hover:border-tinte"
            title={v.text}
          >
            {v.titel}
          </button>
        ))}
      </div>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          textSenden(text);
        }}
        className="flex gap-2"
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
          className="eingabe min-h-12 flex-1 resize-none"
        />
        <button
          type="button"
          onClick={aufnahmeUmschalten}
          className={`knopf min-w-12 px-3 ${aufnahme ? "knopf-signal" : ""}`}
          aria-pressed={Boolean(aufnahme)}
          aria-label={aufnahme ? "Aufnahme beenden und senden" : "Sprachnachricht aufnehmen"}
        >
          {aufnahme ? "Stopp" : "Mikro"}
        </button>
        <button type="submit" disabled={laeuft || !text.trim()} className="knopf knopf-haupt">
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
