"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";
import {
  BR_STATES, LEAD_ENTITY_TYPES, LEAD_GENDERS, LEAD_ORIGINS, LEAD_STATUSES, type LeadFilters,
} from "@/lib/leads";
import type { LeadFilterOptions } from "@/app/lead-actions";
import { getCitiesForUf } from "@/app/lead-actions";
import { STATUS_STYLES } from "./ui";

const OPEN_KEY = "leads.filters.open";

// Estado aberto/fechado das seções guardado no navegador. useSyncExternalStore
// evita diferença entre o HTML do servidor e o do navegador (hydration).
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
function readOpenState(raw: string | null = getOpenSnapshot()): Record<string, boolean> {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}
function saveOpenState(id: string, value: boolean) {
  try {
    window.localStorage.setItem(OPEN_KEY, JSON.stringify({ ...readOpenState(), [id]: value }));
  } catch {}
  openListeners.forEach((l) => l());
}

/** Seção de filtro em sanfona: clica no título para abrir/fechar (lembra a escolha). */
function Section({
  id,
  title,
  active = 0,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  active?: number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const raw = useSyncExternalStore(subscribeOpen, getOpenSnapshot, () => null);
  const saved = raw === null ? undefined : readOpenState(raw)[id];
  const open = saved ?? (defaultOpen || active > 0);
  const toggle = () => saveOpenState(id, !open);
  return (
    <div className="border-b border-slate-100 last:border-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 py-3.5 text-left"
      >
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{title}</span>
        {active > 0 && (
          <span className="rounded-full bg-[#005CFF] px-1.5 text-[10px] font-bold leading-4 text-white">{active}</span>
        )}
        <ChevronDown className={`ml-auto h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="pb-4">{children}</div>}
    </div>
  );
}

function CheckList({
  options,
  selected,
  onChange,
  render,
}: {
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (v: string[]) => void;
  render?: (o: { value: string; label: string }) => React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      {options.map((o) => {
        const checked = selected.includes(o.value);
        return (
          <label key={o.value} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer rounded-md px-1.5 py-1 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onChange(checked ? selected.filter((x) => x !== o.value) : [...selected, o.value])}
              className="h-4 w-4 rounded border-slate-300 accent-[#005CFF]"
            />
            {render ? render(o) : o.label}
          </label>
        );
      })}
    </div>
  );
}

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005CFF]/40 focus:border-[#005CFF]";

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

  const origins = LEAD_ORIGINS.map((o) => ({ value: o.value, label: o.label }));
  const n = (v?: unknown[]) => v?.length ?? 0;

  return (
    <div>
      <Section id="status" title="Status" defaultOpen active={n(filters.status)}>
        <CheckList
          options={LEAD_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
          selected={filters.status ?? []}
          onChange={(v) => set({ status: v })}
          render={(o) => (
            <span className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${STATUS_STYLES[o.value]?.dot}`} />
              {o.label}
            </span>
          )}
        />
      </Section>

      <Section id="origem" title="Origem" active={n(filters.origem)}>
        <CheckList options={origins} selected={filters.origem ?? []} onChange={(v) => set({ origem: v })} />
      </Section>

      <Section id="nicho" title="Nicho" active={n(filters.nicho) + (filters.subnicho ? 1 : 0)}>
        {options?.nichos.length ? (
          <CheckList
            options={options.nichos.map((n) => ({ value: n, label: n }))}
            selected={filters.nicho ?? []}
            onChange={(v) => set({ nicho: v })}
          />
        ) : (
          <p className="text-xs text-slate-400">Nenhum nicho cadastrado ainda.</p>
        )}
        <input
          className={`${inputCls} mt-2`}
          placeholder="Subnicho / especialidade"
          value={filters.subnicho ?? ""}
          onChange={(e) => set({ subnicho: e.target.value || undefined })}
        />
      </Section>

      <Section id="local" title="Localização" active={(filters.uf ? 1 : 0) + (filters.cidade ? 1 : 0)}>
        <div className="grid gap-2">
          <select
            className={inputCls}
            value={filters.uf ?? ""}
            onChange={(e) => set({ uf: e.target.value || undefined, cidade: undefined })}
            aria-label="UF"
          >
            <option value="">Todos os estados</option>
            {BR_STATES.map((s) => (
              <option key={s.uf} value={s.uf}>
                {s.uf} — {s.nome}
              </option>
            ))}
          </select>
          <input
            className={inputCls}
            list="lead-cities"
            placeholder={filters.uf ? "Cidade" : "Cidade (escolha a UF)"}
            value={filters.cidade ?? ""}
            onChange={(e) => set({ cidade: e.target.value || undefined })}
          />
          <datalist id="lead-cities">
            {cities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      </Section>

      <Section id="genero" title="Gênero" active={n(filters.genero)}>
        <CheckList
          options={LEAD_GENDERS.map((g) => ({ value: g.value, label: g.label }))}
          selected={filters.genero ?? []}
          onChange={(v) => set({ genero: v })}
        />
      </Section>

      <Section id="tipo" title="Tipo de entidade" active={n(filters.tipoEntidade)}>
        <CheckList
          options={LEAD_ENTITY_TYPES.map((t) => ({ value: t.value, label: t.label }))}
          selected={filters.tipoEntidade ?? []}
          onChange={(v) => set({ tipoEntidade: v })}
        />
      </Section>

      <Section id="tags" title="Tags" active={n(filters.tags)}>
        {options?.tags.length ? (
          <div className="flex flex-wrap gap-1.5">
            {options.tags.map((t) => {
              const on = filters.tags?.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    set({ tags: on ? (filters.tags ?? []).filter((x) => x !== t) : [...(filters.tags ?? []), t] })
                  }
                  className={`rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset transition ${
                    on ? "bg-[#005CFF] text-white ring-[#005CFF]" : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-300"
                  }`}
                >
                  {t}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-slate-400">Nenhuma tag criada ainda.</p>
        )}
      </Section>

      <Section id="resp" title="Responsável" active={filters.responsavel ? 1 : 0}>
        <select
          className={inputCls}
          value={filters.responsavel ?? ""}
          onChange={(e) => set({ responsavel: e.target.value || undefined })}
        >
          <option value="">Todos</option>
          <option value="__none__">Sem responsável</option>
          {options?.responsaveis.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </Section>

      <Section
        id="contato"
        title="Contato disponível"
        active={[filters.temWhatsapp, filters.temEmail, filters.temInstagram].filter(Boolean).length}
      >
        <div className="space-y-1">
          {(
            [
              ["temWhatsapp", "Tem WhatsApp"],
              ["temEmail", "Tem e-mail"],
              ["temInstagram", "Tem Instagram"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer rounded-md px-1.5 py-1 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={!!filters[k]}
                onChange={(e) => set({ [k]: e.target.checked || undefined })}
                className="h-4 w-4 rounded border-slate-300 accent-[#005CFF]"
              />
              {label}
            </label>
          ))}
        </div>
      </Section>

      <Section
        id="seguidores"
        title="Seguidores"
        active={(filters.seguidoresMin !== undefined ? 1 : 0) + (filters.seguidoresMax !== undefined ? 1 : 0)}
      >
        <div className="grid grid-cols-2 gap-2">
          <input
            className={inputCls}
            type="number"
            min={0}
            placeholder="Mín."
            value={filters.seguidoresMin ?? ""}
            onChange={(e) => set({ seguidoresMin: e.target.value === "" ? undefined : Number(e.target.value) })}
          />
          <input
            className={inputCls}
            type="number"
            min={0}
            placeholder="Máx."
            value={filters.seguidoresMax ?? ""}
            onChange={(e) => set({ seguidoresMax: e.target.value === "" ? undefined : Number(e.target.value) })}
          />
        </div>
      </Section>

      <Section id="data" title="Data de entrada" active={(filters.criadoDe ? 1 : 0) + (filters.criadoAte ? 1 : 0)}>
        <div className="grid grid-cols-2 gap-2">
          <input
            className={inputCls}
            type="date"
            value={filters.criadoDe ?? ""}
            onChange={(e) => set({ criadoDe: e.target.value || undefined })}
            aria-label="De"
          />
          <input
            className={inputCls}
            type="date"
            value={filters.criadoAte ?? ""}
            onChange={(e) => set({ criadoAte: e.target.value || undefined })}
            aria-label="Até"
          />
        </div>
      </Section>
    </div>
  );
}
