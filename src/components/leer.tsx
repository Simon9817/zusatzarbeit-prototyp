export function LeerZustand({ titel, text }: { titel: string; text: string }) {
  return (
    <div className="border border-dashed border-linie-stark bg-blatt/60 px-4 py-6 text-center">
      <p className="font-semibold">{titel}</p>
      <p className="mt-1 text-sm text-tinte-2">{text}</p>
    </div>
  );
}
