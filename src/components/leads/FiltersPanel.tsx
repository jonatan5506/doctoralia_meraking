"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { LucideIcon } from "lucide-react";
import {
  CalendarDays, Contact, MapPin, MessageCircle, Stethoscope,
} from "lucide-react";
import { BR_STATES, type LeadFilters } from "@/lib/leads";
import type { LeadFilterOptions } from "@/app/lead-actions";
import { getCitiesForUf } from "@/app/lead-actions";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Seções abertas/fechadas ficam salvas no navegador. useSyncExternalStore evita
// diferença entre o HTML do servidor e o do navegador (hydration).
// ---------------------------------------------------------------------------
const OPEN_KEY = "leads.filters.open";
const openListeners = new Set<() => void>();
function subscribeOpen(cb: () => void) {
  openListeners.add(cb);
  return () => openListeners.delete(cb);
}
function getOpenSnapshot(): string {
  try {
    return window.localStorage.getItem(OPEN_KEY) || "{}";
  } catch {
    return "{}";
  }
}
function readOpenState(raw: string | null): Record<string, boolean> {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}
function saveOpenState(state: Record<string, boolean>) {
  try {
    window.localStorage.setItem(OPEN_KEY, JSON.stringify(state));
  } catch {}
  openListeners.forEach((l) => l());
}

type Option = { value: string; label: string; icon?: LucideIcon; iconClass?: string };

function CheckList({
  id,
  options,
  selected,
  onChange,
  maxHeight,
}: {
  id: string;
  options: Option[];
  selected: string[];
  onChange: (v: string[]) => void;
  maxHeight?: string;
}) {
  return (
    <div className={cn("space-y-0.5", maxHeight && `${maxHeight} overflow-y-auto pr-1`)}>
      {options.map((o) => {
        const checked = selected.includes(o.value);
        const Icon = o.icon;
        const htmlId = `f-${id}-${o.value}`;
        return (
          <label
            key={o.value}
            htmlFor={htmlId}
            className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1.5 text-sm text-slate-700 hover:bg-brand-soft"
          >
            <Checkbox
              id={htmlId}
              checked={checked}
              onCheckedChange={(v) => onChange(v ? [...selected, o.value] : selected.filter((x) => x !== o.value))}
            />
            {Icon && <Icon className={cn("size-4 text-muted-foreground", o.iconClass)} aria-hidden />}
            <span>{o.label}</span>
          </label>
        );
      })}
    </div>
  );
}

function SectionTitle({ icon: Icon, title, active }: { icon: LucideIcon; title: string; active: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-7 items-center justify-center rounded-lg bg-brand-soft text-brand">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="text-[13px] font-semibold text-brand-dark">{title}</span>
      {active > 0 && <Badge className="h-5 min-w-5 rounded-full px-1.5 text-[10px]">{active}</Badge>}
    </span>
  );
}

const selectCls =
  "h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export default function FiltersPanel({
  filters,
  setFilters,
  options,
}: {
  filters: LeadFilters;
  setFilters: (f: LeadFilters) => void;
  options: LeadFilterOptions | null;
}) {
  const [cities, setCities] = useState<string[]>([]);
  const set = (patch: Partial<LeadFilters>) => setFilters({ ...filters, ...patch });

  useEffect(() => {
    let alive = true;
    if (filters.uf) getCitiesForUf(filters.uf).then((c) => alive && setCities(c)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [filters.uf]);

  const n = (v?: unknown[]) => v?.length ?? 0;
  const sections = [
    { id: "especialidade", title: "Especialidade", icon: Stethoscope, active: n(filters.especialidades) },
    { id: "local", title: "Localização", icon: MapPin, active: (filters.uf ? 1 : 0) + (filters.cidade ? 1 : 0) },
    { id: "contato", title: "Contato disponível", icon: Contact, active: filters.temWhatsapp ? 1 : 0 },
    { id: "data", title: "Data de entrada", icon: CalendarDays, active: (filters.criadoDe ? 1 : 0) + (filters.criadoAte ? 1 : 0) },
  ] as const;

  // Abertas = escolha salva da pessoa; sem escolha, abre as que têm filtro ativo.
  const raw = useSyncExternalStore(subscribeOpen, getOpenSnapshot, () => null);
  const saved = readOpenState(raw);
  const openIds = sections
    .filter((s) => saved[s.id] ?? s.active > 0)
    .map((s) => s.id);
  const onOpenChange = (ids: string[]) => {
    const next: Record<string, boolean> = { ...saved };
    for (const s of sections) next[s.id] = ids.includes(s.id);
    saveOpenState(next);
  };

  const content: Record<(typeof sections)[number]["id"], React.ReactNode> = {
    especialidade: options?.especialidades.length ? (
      <CheckList
        id="especialidade"
        options={options.especialidades.map((x) => ({ value: x, label: x }))}
        selected={filters.especialidades ?? []}
        onChange={(v) => set({ especialidades: v })}
        maxHeight="max-h-72"
      />
    ) : (
      <p className="text-xs text-muted-foreground">Nenhuma especialidade cadastrada ainda.</p>
    ),
    local: (
      <div className="grid gap-2">
        <select
          className={selectCls}
          value={filters.uf ?? ""}
          onChange={(e) => set({ uf: e.target.value || undefined, cidade: undefined })}
          aria-label="Estado"
        >
          <option value="">Todos os estados</option>
          {BR_STATES.map((s) => (
            <option key={s.uf} value={s.uf}>
              {s.uf} — {s.nome}
            </option>
          ))}
        </select>
        <Input
          list="lead-cities"
          placeholder={filters.uf ? "Cidade" : "Cidade (escolha o estado)"}
          value={filters.cidade ?? ""}
          onChange={(e) => set({ cidade: e.target.value || undefined })}
        />
        <datalist id="lead-cities">
          {cities.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
    ),
    contato: (
      <CheckList
        id="contato"
        options={[
          { value: "temWhatsapp", label: "Tem WhatsApp", icon: MessageCircle, iconClass: "text-emerald-600" },
        ]}
        selected={filters.temWhatsapp ? ["temWhatsapp"] : []}
        onChange={(v) => set({ temWhatsapp: v.includes("temWhatsapp") || undefined })}
      />
    ),
    data: (
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-[11px] text-muted-foreground">De</span>
          <Input type="date" value={filters.criadoDe ?? ""} onChange={(e) => set({ criadoDe: e.target.value || undefined })} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-muted-foreground">Até</span>
          <Input type="date" value={filters.criadoAte ?? ""} onChange={(e) => set({ criadoAte: e.target.value || undefined })} />
        </label>
      </div>
    ),
  };

  return (
    <Accordion type="multiple" value={openIds} onValueChange={onOpenChange}>
      {sections.map((s) => (
        <AccordionItem key={s.id} value={s.id} className="border-slate-100">
          <AccordionTrigger className="py-3 hover:no-underline">
            <SectionTitle icon={s.icon} title={s.title} active={s.active} />
          </AccordionTrigger>
          <AccordionContent className="pb-4 pl-0.5">{content[s.id]}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
