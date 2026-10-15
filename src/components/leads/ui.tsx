"use client";

import type { LucideIcon } from "lucide-react";
import {
  AtSign, Building2, Camera, CircleCheck, CircleHelp, CircleX, FileUp, Handshake, Mars, PhoneCall,
  Sparkles, Stethoscope, User, UserPen, Venus,
} from "lucide-react";
import { LEAD_STATUSES } from "@/lib/leads";

/** Ícones (lucide, biblioteca padrão do shadcn/ui) para cada valor dos campos de lead. */
export const STATUS_ICONS: Record<string, LucideIcon> = {
  novo: Sparkles,
  contatado: PhoneCall,
  negociando: Handshake,
  convertido: CircleCheck,
  perdido: CircleX,
};
export const ORIGIN_ICONS: Record<string, LucideIcon> = {
  instagram: Camera,
  doctoralia: Stethoscope,
  importacao: FileUp,
  manual: UserPen,
};
export const GENDER_ICONS: Record<string, LucideIcon> = {
  feminino: Venus,
  masculino: Mars,
  desconhecido: CircleHelp,
};
export const ENTITY_ICONS: Record<string, LucideIcon> = {
  pessoal: User,
  empresarial: Building2,
};
export const USERNAME_ICON = AtSign;

export const STATUS_STYLES: Record<string, { dot: string; chip: string; text: string; soft: string }> = {
  novo: { dot: "bg-sky-500", chip: "bg-sky-50 text-sky-700 ring-sky-200", text: "text-sky-600", soft: "bg-sky-50" },
  contatado: { dot: "bg-amber-500", chip: "bg-amber-50 text-amber-800 ring-amber-200", text: "text-amber-600", soft: "bg-amber-50" },
  negociando: { dot: "bg-violet-500", chip: "bg-violet-50 text-violet-700 ring-violet-200", text: "text-violet-600", soft: "bg-violet-50" },
  convertido: { dot: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", text: "text-emerald-600", soft: "bg-emerald-50" },
  perdido: { dot: "bg-rose-500", chip: "bg-rose-50 text-rose-700 ring-rose-200", text: "text-rose-600", soft: "bg-rose-50" },
};

export function StatusSelect({
  value,
  onChange,
  disabled,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const st = STATUS_STYLES[value] ?? STATUS_STYLES.novo;
  const Icon = STATUS_ICONS[value] ?? Sparkles;
  return (
    <div className={`relative inline-flex ${st.chip.split(" ").find((c) => c.startsWith("text-")) ?? ""} ${className}`}>
      <Icon className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2" aria-hidden />
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        className={`appearance-none cursor-pointer rounded-full py-1 pl-7 pr-6 text-xs font-semibold ring-1 ring-inset ${st.chip} focus:outline-none focus:ring-2 focus:ring-brand disabled:opacity-60`}
        aria-label="Status do lead"
      >
        {LEAD_STATUSES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <svg className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 opacity-60" viewBox="0 0 12 12" fill="none" aria-hidden>
        <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function Avatar({ nome, fotoUrl, size = 36 }: { nome: string; fotoUrl: string | null; size?: number }) {
  const initials = nome
    .replace(/^(dra?\.?|dr\.?)\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  if (fotoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fotoUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        className="rounded-full object-cover bg-slate-100 shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="rounded-full bg-gradient-to-br from-slate-200 to-slate-300 text-slate-600 font-bold flex items-center justify-center shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden
    >
      {initials || "?"}
    </div>
  );
}

export function formatPhone(p: string | null): string {
  if (!p) return "";
  const d = p.replace(/\D/g, "");
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : p;
}

export function formatNumber(n: number | null): string {
  if (n === null || n === undefined) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} mi`;
  if (n >= 100_000) return `${Math.round(n / 1000)} mil`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1).replace(".", ",").replace(",0", "")} mil`;
  return n.toLocaleString("pt-BR");
}

export function TagInput({
  value,
  onChange,
  suggestions = [],
  placeholder = "Adicionar tag…",
}: {
  value: string[];
  onChange: (v: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
}) {
  const listId = "tag-suggestions";
  return (
    <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 focus-within:ring-2 focus-within:ring-brand/40 focus-within:border-brand">
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          {t}
          <button
            type="button"
            onClick={() => onChange(value.filter((x) => x !== t))}
            className="text-slate-400 hover:text-slate-700"
            aria-label={`Remover tag ${t}`}
          >
            ×
          </button>
        </span>
      ))}
      <input
        list={listId}
        placeholder={placeholder}
        className="min-w-[8rem] flex-1 bg-transparent text-sm outline-none py-0.5"
        onKeyDown={(e) => {
          const input = e.currentTarget;
          if ((e.key === "Enter" || e.key === ",") && input.value.trim()) {
            e.preventDefault();
            const t = input.value.trim().replace(/,$/, "");
            if (!value.includes(t)) onChange([...value, t]);
            input.value = "";
          } else if (e.key === "Backspace" && !input.value && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={(e) => {
          const t = e.currentTarget.value.trim();
          if (t && !value.includes(t)) onChange([...value, t]);
          e.currentTarget.value = "";
        }}
      />
      <datalist id={listId}>
        {suggestions.filter((s) => !value.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}
