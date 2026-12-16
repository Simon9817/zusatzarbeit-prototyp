import Link from "next/link";

export default function NichtGefunden() {
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <div className="blatt p-6">
        <p className="feldname">404</p>
        <h1 className="mt-1 text-xl font-bold">Diese Seite gibt es nicht.</h1>
        <p className="mt-2 text-tinte-2">Vielleicht wurde sie gelöscht, oder der Link ist unvollständig.</p>
        <Link href="/heute" className="knopf mt-5 min-h-11 px-4">
          Zur Übersicht
        </Link>
      </div>
    </main>
  );
}
