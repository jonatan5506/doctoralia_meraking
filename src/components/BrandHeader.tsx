"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Database, Users } from "lucide-react";

const NAV = [
  { href: "/", label: "Gerenciamento", short: "Gerenciamento", icon: Users },
  { href: "/scraper", label: "Coleta", short: "Coleta", icon: Database },
];

/** Cabeçalho da aplicação: título e navegação entre Gerenciamento e Coleta. */
export default function BrandHeader() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-brand-soft-strong bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-4 sm:h-20 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-3" aria-label="Gerenciamento">
          <span className="text-base font-bold text-brand-dark sm:text-lg">Gerenciamento</span>
        </Link>
        <nav className="ml-auto flex items-center gap-1">
          {NAV.map(({ href, label, short, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-sm font-bold transition-colors sm:px-4 ${
                  active ? "bg-brand text-white shadow-sm" : "text-brand-dark hover:bg-brand-soft"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="sm:hidden">{short}</span>
                <span className="hidden sm:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
