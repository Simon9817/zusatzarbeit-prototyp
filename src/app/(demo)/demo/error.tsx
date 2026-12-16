"use client";
import { FehlerAnzeige } from "@/components/zustaende";

export default function Fehler({ error, retry }: { error: unknown; retry: () => void }) {
  return <FehlerAnzeige error={error} retry={retry} zurueck={{ href: "/heute", text: "Vorführung verlassen" }} />;
}
