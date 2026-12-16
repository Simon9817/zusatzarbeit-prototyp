/** Ladezustand der Büro-Seiten: grobe Platzhalter statt leerer Seite. */
export default function Laden() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-6" aria-busy="true">
      <p className="sr-only" role="status">
        Wird geladen …
      </p>
      <div className="mb-6 h-9 w-48 animate-pulse rounded-sm bg-linie" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="blatt mb-6 p-4">
          <div className="mb-4 h-5 w-56 animate-pulse rounded-sm bg-linie" />
          <div className="space-y-3">
            <div className="h-4 w-full animate-pulse rounded-sm bg-linie/70" />
            <div className="h-4 w-4/5 animate-pulse rounded-sm bg-linie/70" />
          </div>
        </div>
      ))}
    </main>
  );
}
