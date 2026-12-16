"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PUNKTE = [
  { href: "/heute", text: "Heute" },
  { href: "/zusatzarbeiten", text: "Zusatzarbeiten" },
  { href: "/simulator", text: "Chat-Simulator" },
];

export function Navigation() {
  const pfad = usePathname();
  return (
    <nav aria-label="Hauptnavigation" className="order-last flex w-full gap-1 sm:order-none sm:w-auto">
      {PUNKTE.map((p) => {
        const aktiv = pfad.startsWith(p.href);
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={aktiv ? "page" : undefined}
            className={`flex min-h-11 items-center border-b-[3px] px-3 font-medium no-underline ${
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
