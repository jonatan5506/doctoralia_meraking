"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Briefcase, Building2, CalendarDays, Contact, ListChecks, Mail, MapPin, MessageCircle, Tag, TrendingUp,
  UserRound, Users, Waypoints,
} from "lucide-react";
import {
  BR_STATES, LEAD_ENTITY_TYPES, LEAD_GENDERS, LEAD_ORIGINS, LEAD_STATUSES, type LeadFilters,
} from "@/lib/leads";
import type { LeadFilterOptions } from "@/app/lead-actions";
import { getCitiesForUf } from "@/app/lead-actions";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ENTITY_ICONS, GENDER_ICONS, ORIGIN_ICONS, STATUS_ICONS, STATUS_STYLES, USERNAME_ICON } from "./ui";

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
}: {
  id: string;
  options: Option[];
  selected: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <div className="space-y-0.5">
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
    { id: "status", title: "Status", icon: ListChecks, active: n(filters.status), defaultOpen: true },
    { id: "origem", title: "Origem", icon: Waypoints, active: n(filters.origem) + n(filters.origemPerfil) },
    { id: "nicho", title: "Nicho", icon: Briefcase, active: n(filters.nicho) + (filters.subnicho ? 1 : 0) },
    { id: "local", title: "Localização", icon: MapPin, active: (filters.uf ? 1 : 0) + (filters.cidade ? 1 : 0) },
    { id: "genero", title: "Gênero", icon: Users, active: n(filters.genero) },
    { id: "tipo", title: "Tipo de entidade", icon: Building2, active: n(filters.tipoEntidade) },
    { id: "tags", title: "Tags", icon: Tag, active: n(filters.tags) },
    { id: "resp", title: "Responsável", icon: UserRound, active: filters.responsavel ? 1 : 0 },
    {
      id: "contato",
      title: "Contato disponível",
      icon: Contact,
      active: [filters.temWhatsapp, filters.temEmail, filters.temInstagram].filter(Boolean).length,
    },
    {
      id: "seguidores",
      title: "Seguidores",
      icon: TrendingUp,
      active: (filters.seguidoresMin !== undefined ? 1 : 0) + (filters.seguidoresMax !== undefined ? 1 : 0),
    },
    { id: "data", title: "Data de entrada", icon: CalendarDays, active: (filters.criadoDe ? 1 : 0) + (filters.criadoAte ? 1 : 0) },
  ] as const;

  // Abertas = escolha salva da pessoa; sem escolha, abre "Status" e as que têm filtro ativo.
  const raw = useSyncExternalStore(subscribeOpen, getOpenSnapshot, () => null);
  const saved = readOpenState(raw);
  const openIds = sections
    .filter((s) => saved[s.id] ?? (("defaultOpen" in s && s.defaultOpen) || s.active > 0))
    .map((s) => s.id);
  const onOpenChange = (ids: string[]) => {
    const next: Record<string, boolean> = { ...saved };
    for (const s of sections) next[s.id] = ids.includes(s.id);
    saveOpenState(next);
  };

  const content: Record<(typeof sections)[number]["id"], React.ReactNode> = {
    status: (
      <CheckList
        id="status"
        options={LEAD_STATUSES.map((s) => ({
          value: s.value,
          label: s.label,
          icon: STATUS_ICONS[s.value],
          iconClass: STATUS_STYLES[s.value]?.text,
        }))}
        selected={filters.status ?? []}
        onChange={(v) => set({ status: v })}
      />
    ),
    origem: (
      <div className="space-y-3">
        <CheckList
          id="origem"
          options={LEAD_ORIGINS.map((o) => ({ value: o.value, label: o.label, icon: ORIGIN_ICONS[o.value] }))}
          selected={filters.origem ?? []}
          onChange={(v) =>
            // Sem "Instagram" selecionado, a conta de origem não se aplica: limpa junto.
            set({ origem: v, ...(v.includes("instagram") ? {} : { origemPerfil: undefined }) })
          }
        />
        {(filters.origem ?? []).includes("instagram") && (
          <div className="space-y-1.5 border-t border-slate-100 pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Conta de origem (Instagram)</p>
            {options?.origensPerfil.length ? (
              <CheckList
                id="origemPerfil"
                options={options.origensPerfil.map((x) => ({ value: x, label: `@${x}` }))}
                selected={filters.origemPerfil ?? []}
                onChange={(v) => set({ origemPerfil: v })}
              />
            ) : (
              <p className="text-xs text-muted-foreground">Nenhuma conta de origem cadastrada ainda.</p>
            )}
          </div>
        )}
      </div>
    ),
    nicho: (
      <div className="space-y-2">
        {options?.nichos.length ? (
          <CheckList
            id="nicho"
            options={options.nichos.map((x) => ({ value: x, label: x }))}
            selected={filters.nicho ?? []}
            onChange={(v) => set({ nicho: v })}
          />
        ) : (
          <p className="text-xs text-muted-foreground">Nenhum nicho cadastrado ainda.</p>
        )}
        <Input
          placeholder="Subnicho / especialidade"
          value={filters.subnicho ?? ""}
          onChange={(e) => set({ subnicho: e.target.value || undefined })}
        />
      </div>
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
    genero: (
      <CheckList
        id="genero"
        options={LEAD_GENDERS.map((g) => ({ value: g.value, label: g.label, icon: GENDER_ICONS[g.value] }))}
        selected={filters.genero ?? []}
        onChange={(v) => set({ genero: v })}
      />
    ),
    tipo: (
      <CheckList
        id="tipo"
        options={LEAD_ENTITY_TYPES.map((t) => ({ value: t.value, label: t.label, icon: ENTITY_ICONS[t.value] }))}
        selected={filters.tipoEntidade ?? []}
        onChange={(v) => set({ tipoEntidade: v })}
      />
    ),
    tags: options?.tags.length ? (
      <div className="flex flex-wrap gap-1.5">
        {options.tags.map((t) => {
          const on = filters.tags?.includes(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => set({ tags: on ? (filters.tags ?? []).filter((x) => x !== t) : [...(filters.tags ?? []), t] })}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition",
                on ? "bg-brand text-white ring-brand" : "bg-white text-slate-600 ring-slate-200 hover:ring-brand/40"
              )}
            >
              <Tag className="size-3" aria-hidden />
              {t}
            </button>
          );
        })}
      </div>
    ) : (
      <p className="text-xs text-muted-foreground">Nenhuma tag criada ainda.</p>
    ),
    resp: (
      <select
        className={selectCls}
        value={filters.responsavel ?? ""}
        onChange={(e) => set({ responsavel: e.target.value || undefined })}
        aria-label="Responsável"
      >
        <option value="">Todos</option>
        <option value="__none__">Sem responsável</option>
        {options?.responsaveis.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
    ),
    contato: (
      <CheckList
        id="contato"
        options={[
          { value: "temWhatsapp", label: "Tem WhatsApp", icon: MessageCircle, iconClass: "text-emerald-600" },
          { value: "temEmail", label: "Tem e-mail", icon: Mail },
          { value: "temInstagram", label: "Tem username do Instagram", icon: USERNAME_ICON },
        ]}
        selected={(["temWhatsapp", "temEmail", "temInstagram"] as const).filter((k) => filters[k])}
        onChange={(v) =>
          set({
            temWhatsapp: v.includes("temWhatsapp") || undefined,
            temEmail: v.includes("temEmail") || undefined,
            temInstagram: v.includes("temInstagram") || undefined,
          })
        }
      />
    ),
    seguidores: (
      <div className="grid grid-cols-2 gap-2">
        <Input
          type="number"
          min={0}
          placeholder="Mín."
          value={filters.seguidoresMin ?? ""}
          onChange={(e) => set({ seguidoresMin: e.target.value === "" ? undefined : Number(e.target.value) })}
        />
        <Input
          type="number"
          min={0}
          placeholder="Máx."
          value={filters.seguidoresMax ?? ""}
          onChange={(e) => set({ seguidoresMax: e.target.value === "" ? undefined : Number(e.target.value) })}
        />
      </div>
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
