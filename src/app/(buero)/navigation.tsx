"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PUNKTE = [
  { href: "/heute", text: "Heute" },
  { href: "/baustellen", text: "Baustellen" },
  { href: "/berichte", text: "Berichte" },
  { href: "/zusatzarbeiten", text: "Zusatzarbeiten" },
  { href: "/stunden", text: "Stunden" },
  { href: "/uebergabe", text: "Übergabe" },
  { href: "/eingang", text: "Eingang" },
  { href: "/einstellungen", text: "Einstellungen" },
  { href: "/simulator", text: "Chat-Simulator" },
  { href: "/demo", text: "Vorführung" },
];

export function Navigation() {
  const pfad = usePathname();
  return (
    <nav aria-label="Hauptnavigation" className="order-last -mx-4 -mb-3 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 lg:mx-0 lg:w-full lg:px-0">
      {PUNKTE.map((p) => {
        const aktiv = pfad === p.href || pfad.startsWith(`${p.href}/`);
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={aktiv ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center border-b-[3px] px-2.5 font-medium whitespace-nowrap no-underline ${
              aktiv ? "border-tinte text-tinte" : "border-transparent text-tinte-2 hover:text-tinte"
            }`}
          >
            {p.text}
          </Link>
        );
      })}
    </nav>
  );
}
