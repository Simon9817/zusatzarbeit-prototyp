import type { Metadata } from "next";
import { AnmeldeFormular } from "./formular";

export const metadata: Metadata = { title: "Anmelden" };

export default function Anmelden() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <p className="feldname mb-2">Regiebuch · Büro</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">Anmelden</h1>
      <div className="blatt p-5 sm:p-6">
        <AnmeldeFormular />
      </div>
      <div className="mt-6 border-l-4 border-durchschlag bg-durchschlag-hell p-4 text-sm">
        <p className="font-semibold">Demo-Zugänge (erfundene Betriebe)</p>
        <p className="mt-1">
          Elektro: <span className="zahl">buero@elektro-kraemer.test</span> / <span className="zahl">Demo-Elektro-2026!</span>
        </p>
        <p>
          SHK: <span className="zahl">buero@sommer-haustechnik.test</span> / <span className="zahl">Demo-SHK-2026!</span>
        </p>
      </div>
    </main>
  );
}
