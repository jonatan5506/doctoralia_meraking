"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import BrandHeader from "@/components/BrandHeader";
import {
  Search, SlidersHorizontal, Download, Upload, Plus, MessageCircle, Mail, ChevronLeft, ChevronRight,
  FileText, FileSpreadsheet, Sheet, X, Loader2, Users, FilterX, ListChecks, UserRound, Tag, Inbox,
  Trash2, AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  searchLeads, getLeadFilterOptions, exportLeads, updateLead, bulkUpdateLeads, deleteLeads, getLeadFull,
  type LeadFilterOptions, type LeadSearchResult,
} from "./lead-actions";
import {
  LEAD_STATUSES, type LeadFilters, type LeadRow, type LeadSort, originLabel, statusLabel, genderLabel, entityTypeLabel,
  LEAD_PAGE_SIZES, DEFAULT_LEAD_PAGE_SIZE, isLeadPageSize,
} from "@/lib/leads";
import { exportCsv, exportExcel, exportPdf, PDF_ROW_LIMIT } from "@/lib/leadExport";
import FiltersPanel from "@/components/leads/FiltersPanel";
import LeadDrawer from "@/components/leads/LeadDrawer";
import ImportDialog from "@/components/leads/ImportDialog";
import {
  Avatar, StatusSelect, STATUS_STYLES, STATUS_ICONS, ORIGIN_ICONS, GENDER_ICONS, ENTITY_ICONS, formatNumber, formatPhone,
} from "@/components/leads/ui";

const PAGE_SIZE_KEY = "central-leads:page-size";

function readStoredPageSize(): number {
  try {
    const v = Number(window.localStorage.getItem(PAGE_SIZE_KEY));
    return isLeadPageSize(v) ? v : DEFAULT_LEAD_PAGE_SIZE;
  } catch {
    return DEFAULT_LEAD_PAGE_SIZE;
  }
}

// ---------- filtros <-> URL (permite compartilhar uma busca por link) ----------
const ARRAY_KEYS = ["status", "origem", "origemPerfil", "nicho", "tags", "genero", "tipoEntidade"] as const;
const BOOL_KEYS = ["temWhatsapp", "temEmail", "temInstagram"] as const;
const NUM_KEYS = ["seguidoresMin", "seguidoresMax"] as const;
const STR_KEYS = ["q", "subnicho", "uf", "cidade", "responsavel", "criadoDe", "criadoAte"] as const;

function filtersFromUrl(sp: URLSearchParams): { filters: LeadFilters; sort: LeadSort; page: number } {
  const f: LeadFilters = {};
  for (const k of ARRAY_KEYS) {
    const v = sp.get(k);
    if (v) f[k] = v.split(",").filter(Boolean);
  }
  for (const k of BOOL_KEYS) if (sp.get(k) === "1") f[k] = true;
  for (const k of NUM_KEYS) {
    const v = sp.get(k);
    if (v !== null && v !== "" && !Number.isNaN(Number(v))) f[k] = Number(v);
  }
  for (const k of STR_KEYS) {
    const v = sp.get(k);
    if (v) f[k] = v;
  }
  const sort = (sp.get("ordem") as LeadSort) || "recentes";
  const page = Math.max(1, Number(sp.get("pagina")) || 1);
  return { filters: f, sort, page };
}

function filtersToUrl(f: LeadFilters, sort: LeadSort, page: number): string {
  const sp = new URLSearchParams();
  for (const k of ARRAY_KEYS) if (f[k]?.length) sp.set(k, f[k]!.join(","));
  for (const k of BOOL_KEYS) if (f[k]) sp.set(k, "1");
  for (const k of NUM_KEYS) if (f[k] !== undefined) sp.set(k, String(f[k]));
  for (const k of STR_KEYS) if (f[k]) sp.set(k, f[k]!);
  if (sort !== "recentes") sp.set("ordem", sort);
  if (page > 1) sp.set("pagina", String(page));
  const s = sp.toString();
  return s ? `?${s}` : window.location.pathname;
}

function countActive(f: LeadFilters): number {
  let n = 0;
  for (const k of ARRAY_KEYS) n += f[k]?.length ?? 0;
  for (const k of BOOL_KEYS) if (f[k]) n++;
  for (const k of NUM_KEYS) if (f[k] !== undefined) n++;
  for (const k of STR_KEYS) if (k !== "q" && f[k]) n++;
  return n;
}

function describeFilters(f: LeadFilters): string {
  const parts: string[] = [];
  if (f.q) parts.push(`busca "${f.q}"`);
  if (f.status?.length) parts.push(`status: ${f.status.map(statusLabel).join(", ")}`);
  if (f.origem?.length) parts.push(`origem: ${f.origem.map(originLabel).join(", ")}`);
  if (f.nicho?.length) parts.push(`nicho: ${f.nicho.join(", ")}`);
  if (f.subnicho) parts.push(`subnicho: ${f.subnicho}`);
  if (f.uf || f.cidade) parts.push(`local: ${[f.cidade, f.uf].filter(Boolean).join(" / ")}`);
  if (f.tags?.length) parts.push(`tags: ${f.tags.join(", ")}`);
  if (f.origemPerfil?.length) parts.push(`conta de origem: ${f.origemPerfil.map((x) => "@" + x).join(", ")}`);
  if (f.genero?.length) parts.push(`gênero: ${f.genero.map(genderLabel).join(", ")}`);
  if (f.tipoEntidade?.length) parts.push(`tipo: ${f.tipoEntidade.map(entityTypeLabel).join(", ")}`);
  if (f.responsavel) parts.push(`responsável: ${f.responsavel === "__none__" ? "nenhum" : f.responsavel}`);
  if (f.temWhatsapp) parts.push("com WhatsApp");
  if (f.temEmail) parts.push("com e-mail");
  if (f.temInstagram) parts.push("com Instagram");
  if (f.seguidoresMin !== undefined || f.seguidoresMax !== undefined)
    parts.push(`seguidores: ${f.seguidoresMin ?? 0}–${f.seguidoresMax ?? "∞"}`);
  if (f.criadoDe || f.criadoAte) parts.push(`entrada: ${f.criadoDe ?? "…"} a ${f.criadoAte ?? "…"}`);
  return parts.join(" · ");
}

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <LeadsPage />
    </Suspense>
  );
}

function LeadsPage() {
  // estado inicial a partir da URL (filtros compartilháveis por link)
  const searchParams = useSearchParams();
  const [initial] = useState(() => filtersFromUrl(new URLSearchParams(searchParams.toString())));
  const [filters, setFiltersState] = useState<LeadFilters>(initial.filters);
  const [sort, setSort] = useState<LeadSort>(initial.sort);
  const [page, setPage] = useState(initial.page);
  const [searchText, setSearchText] = useState(initial.filters.q ?? "");
  const [reloadTick, setReloadTick] = useState(0);

  const [rows, setRows] = useState<LeadRow[]>([]);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  // Últimos resultados já carregados (chave = filtros + página + ordem + tamanho + recarga).
  const cacheRef = useRef(new Map<string, LeadSearchResult>());
  const cachePut = useCallback((key: string, value: LeadSearchResult) => {
    const c = cacheRef.current;
    c.delete(key);
    c.set(key, value);
    if (c.size > 20) c.delete(c.keys().next().value as string);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<LeadFilterOptions | null>(null);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Tamanho da página escolhido pelo usuário (lembrado neste navegador).
  // A lista só renderiza no cliente, então ler o localStorage na inicialização não causa diferença de hidratação.
  const [pageSize, setPageSize] = useState<number>(() =>
    typeof window === "undefined" ? DEFAULT_LEAD_PAGE_SIZE : readStoredPageSize()
  );
  const changePageSize = useCallback((n: number) => {
    setPageSize(n);
    setPage(1);
    setSelected(new Set());
    try {
      window.localStorage.setItem(PAGE_SIZE_KEY, String(n));
    } catch {
      // sem localStorage (navegador privado): a escolha vale só nesta sessão
    }
  }, []);
  const [drawer, setDrawer] = useState<{ lead: LeadRow | null } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [filtersOpenMobile, setFiltersOpenMobile] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 4000);
  }, []);

  const loadOptions = useCallback(() => {
    getLeadFilterOptions().then(setOptions).catch(() => {});
  }, []);
  useEffect(loadOptions, [loadOptions]);

  const setFilters = useCallback((f: LeadFilters) => {
    setFiltersState(f);
    setPage(1);
    setSelected(new Set());
  }, []);

  // busca textual com atraso (não consulta o banco a cada tecla)
  useEffect(() => {
    const t = window.setTimeout(() => {
      const q = searchText.trim() || undefined;
      setFiltersState((prev) => {
        if ((prev.q ?? undefined) === q) return prev;
        setPage(1);
        return { ...prev, q };
      });
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchText]);

  // Recarrega a lista sempre que filtros/página/ordem mudam (ou load() é chamado).
  const requestKey = JSON.stringify([filters, page, sort, pageSize, reloadTick]);
  const loading = loadedKey !== requestKey;
  const load = useCallback(() => setReloadTick((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;
    window.history.replaceState(null, "", filtersToUrl(filters, sort, page));

    const apply = (res: LeadSearchResult) => {
      setRows(res.rows);
      setTotal(res.total);
      setStatusCounts(res.statusCounts);
      setError(null);
      setLoadedKey(requestKey);
    };

    // Voltou a um filtro já visto: mostra na hora, sem consultar o banco.
    const cached = cacheRef.current.get(requestKey);
    if (cached) {
      apply(cached);
      return;
    }

    // Espera 200 ms: cliques seguidos em filtros geram uma consulta só.
    const timer = window.setTimeout(() => {
      searchLeads(filters, page, pageSize, sort)
        .then((res) => {
          if (cancelled) return;
          cachePut(requestKey, res);
          apply(res);
        })
        .catch((e) => {
          if (cancelled) return;
          setError(e instanceof Error ? e.message : String(e));
          setLoadedKey(requestKey);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // requestKey já inclui filters/page/sort/reloadTick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const activeCount = countActive(filters);
  const allOnPageSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const statusTotal = useMemo(() => Object.values(statusCounts).reduce((a, b) => a + b, 0), [statusCounts]);

  // Abre o painel com o lead completo (a lista só traz as colunas da tabela).
  async function openLead(l: LeadRow) {
    const full = await getLeadFull(l.id).catch(() => null);
    setDrawer({ lead: full ?? l });
  }

  function patchRow(updated: LeadRow) {
    cacheRef.current.clear(); // o cache pode mostrar a versão antiga do lead
    setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  }

  async function changeStatus(lead: LeadRow, status: string) {
    patchRow({ ...lead, status });
    const res = await updateLead(lead.id, { status });
    if (res.success) {
      patchRow(res.lead);
      load();
    } else {
      patchRow(lead);
      showToast(`Erro: ${res.message}`);
    }
  }

  async function runBulk(action: Parameters<typeof bulkUpdateLeads>[1], label: string) {
    const ids = Array.from(selected);
    const res = await bulkUpdateLeads(ids, action);
    if (res.success) {
      showToast(`${res.count} leads atualizados: ${label}`);
      setSelected(new Set());
      load();
      loadOptions();
    } else showToast(`Erro: ${res.message}`);
  }

  function deleteSelected() {
    const ids = Array.from(selected);
    if (!ids.length) return;
    setConfirmDelete(ids);
  }

  async function confirmDeleteNow() {
    if (!confirmDelete) return;
    setDeleting(true);
    const res = await deleteLeads(confirmDelete);
    setDeleting(false);
    setConfirmDelete(null);
    if (res.success) {
      showToast(`${res.count.toLocaleString("pt-BR")} lead(s) excluídos`);
      setSelected(new Set());
      load();
      loadOptions();
    } else showToast(`Erro: ${res.message ?? "falha ao excluir"}`);
  }

  async function doExport(kind: "csv" | "xlsx" | "pdf", onlySelected: boolean) {
    setExportOpen(false);
    setExporting(kind);
    try {
      const f = onlySelected ? { ids: Array.from(selected) } : filters;
      const { rows: data, truncated, total: t } = await exportLeads(f, sort);
      if (!data.length) {
        showToast("Nenhum lead para exportar.");
        return;
      }
      if (kind === "csv") exportCsv(data);
      else if (kind === "xlsx") await exportExcel(data);
      else await exportPdf(data, onlySelected ? `${data.length} leads selecionados` : describeFilters(filters));
      const notes: string[] = [];
      if (truncated) notes.push(`limitado a ${data.length.toLocaleString("pt-BR")} de ${t.toLocaleString("pt-BR")}`);
      if (kind === "pdf" && data.length > PDF_ROW_LIMIT) notes.push(`PDF com os primeiros ${PDF_ROW_LIMIT.toLocaleString("pt-BR")} — use Excel/CSV para a lista completa`);
      showToast(`Exportados ${Math.min(data.length, kind === "pdf" ? PDF_ROW_LIMIT : data.length).toLocaleString("pt-BR")} leads${notes.length ? ` (${notes.join("; ")})` : ""}.`);
    } catch (e) {
      showToast(`Falha ao exportar: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setExporting(null);
    }
  }

  const filtersPanel = <FiltersPanel filters={filters} setFilters={setFilters} options={options} />;

  return (
    <div className="min-h-screen bg-brand-soft text-slate-800 font-sans">
      <BrandHeader />

      <div className="mx-auto flex w-full max-w-[1600px] gap-6 px-4 py-5 sm:px-6 sm:py-8">
        {/* Filtros (desktop) */}
        <aside className="hidden lg:block w-64 shrink-0">
          <div className="sticky top-28 max-h-[calc(100vh-8.5rem)] overflow-y-auto rounded-2xl bg-white px-4 shadow-[0_4px_24px_rgba(43,57,144,0.08)]">
            <div className="flex items-center justify-between pt-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-brand-dark">
                <SlidersHorizontal className="size-4 text-brand" /> Filtros
              </h2>
              {activeCount > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setFilters({ q: filters.q })} className="h-7 px-2 text-xs text-brand">
                  <FilterX /> Limpar ({activeCount})
                </Button>
              )}
            </div>
            {filtersPanel}
          </div>
        </aside>

        <main className="min-w-0 flex-1 space-y-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-brand sm:text-3xl">Central de Leads</h1>
            <p className="mt-0.5 text-sm text-slate-500">Busque, filtre, acompanhe e exporte os leads da Carteira de Saúde.</p>
          </div>

          {/* Funil por status: rolagem horizontal no celular, grade a partir do tablet */}
          <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-6">
            <button
              onClick={() => setFilters({ ...filters, status: [] })}
              className={`min-w-[8.5rem] shrink-0 snap-start rounded-2xl border bg-white px-3 py-2.5 text-left shadow-[0_2px_12px_rgba(43,57,144,0.06)] transition sm:min-w-0 ${
                !filters.status?.length ? "border-brand ring-1 ring-brand" : "border-transparent hover:border-brand-soft-strong"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Users className="size-4" aria-hidden />
                </span>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Todos</div>
                  <div className="text-xl font-bold leading-tight tabular-nums text-slate-900">{statusTotal.toLocaleString("pt-BR")}</div>
                </div>
              </div>
            </button>
            {LEAD_STATUSES.map((s) => {
              const on = filters.status?.length === 1 && filters.status[0] === s.value;
              const Icon = STATUS_ICONS[s.value];
              return (
                <button
                  key={s.value}
                  onClick={() => setFilters({ ...filters, status: on ? [] : [s.value] })}
                  className={`min-w-[8.5rem] shrink-0 snap-start rounded-2xl border bg-white px-3 py-2.5 text-left shadow-[0_2px_12px_rgba(43,57,144,0.06)] transition sm:min-w-0 ${
                    on ? "border-brand ring-1 ring-brand" : "border-transparent hover:border-brand-soft-strong"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`flex size-8 items-center justify-center rounded-xl ${STATUS_STYLES[s.value].soft} ${STATUS_STYLES[s.value].text}`}>
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{s.label}</div>
                      <div className="text-xl font-bold leading-tight tabular-nums text-slate-900">{(statusCounts[s.value] ?? 0).toLocaleString("pt-BR")}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Barra de ferramentas */}
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
            <div className="relative min-w-0 xl:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar por nome, @username, e-mail, telefone, bio ou observação…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-sm shadow-sm placeholder-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
              {searchText && (
                <button onClick={() => setSearchText("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700" aria-label="Limpar busca">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
            <Button
              onClick={() => setFiltersOpenMobile(true)}
              aria-label="Filtros"
              variant="outline" className="h-10 rounded-xl bg-white text-slate-700 lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" /> <span className="hidden sm:inline">Filtros</span>
              {activeCount ? <span className="rounded-full bg-brand px-1.5 text-[10px] font-bold leading-4 text-white">{activeCount}</span> : null}
            </Button>
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as LeadSort);
                setPage(1);
              }}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 shadow-sm xl:flex-none"
              aria-label="Ordenar"
            >
              <option value="recentes">Mais recentes</option>
              <option value="antigos">Mais antigos</option>
              <option value="nome">Nome (A–Z)</option>
              <option value="seguidores">Mais seguidores</option>
            </select>
            <div className="relative">
              <Button
                onClick={() => setExportOpen((o) => !o)}
                aria-label="Exportar"
                disabled={!!exporting || total === 0}
                variant="outline" className="h-10 rounded-xl bg-white text-slate-700"
              >
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} <span className="hidden sm:inline">Exportar</span>
              </Button>
              {exportOpen && (
                <>
                  <button className="fixed inset-0 z-30 cursor-default" onClick={() => setExportOpen(false)} aria-label="Fechar menu" />
                  <div className="absolute right-0 z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                    <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {total.toLocaleString("pt-BR")} leads do filtro atual
                    </div>
                    {(
                      [
                        ["xlsx", "Excel (.xlsx)", FileSpreadsheet],
                        ["csv", "CSV", Sheet],
                        ["pdf", "PDF", FileText],
                      ] as const
                    ).map(([k, label, Icon]) => (
                      <button key={k} onClick={() => doExport(k, false)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50">
                        <Icon className="h-4 w-4 text-slate-400" /> {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <Button
              onClick={() => setImportOpen(true)}
              aria-label="Importar"
              variant="outline" className="h-10 rounded-xl bg-white text-slate-700"
            >
              <Upload className="h-4 w-4" /> <span className="hidden sm:inline">Importar</span>
            </Button>
            <Button
              onClick={() => setDrawer({ lead: null })}
              aria-label="Novo lead"
              className="h-10 rounded-full px-4 font-bold"
            >
              <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Novo lead</span>
            </Button>
            </div>
          </div>

          {/* Ações em massa */}
          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-brand/5 px-3 py-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-bold text-brand-dark">
                <ListChecks className="size-4" /> {selected.size} selecionado(s)
              </span>
              <span className="text-slate-300">|</span>
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) runBulk({ type: "status", status: e.target.value }, `status → ${statusLabel(e.target.value)}`);
                  e.target.value = "";
                }}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
              >
                <option value="">Mudar status…</option>
                {LEAD_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <form
                className="flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget).get("resp")?.toString().trim() ?? "";
                  runBulk({ type: "responsavel", responsavel: v || null }, v ? `responsável → ${v}` : "responsável removido");
                  e.currentTarget.reset();
                }}
              >
                <span className="relative">
                  <UserRound className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                  <input name="resp" list="bulk-resp" placeholder="Responsável" className="w-36 rounded-lg border border-slate-200 bg-white py-1 pl-7 pr-2 text-xs" />
                </span>
                <datalist id="bulk-resp">
                  {options?.responsaveis.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
                <button className="rounded-lg bg-white px-2 py-1 text-xs font-semibold ring-1 ring-slate-200 hover:ring-slate-300">Atribuir</button>
              </form>
              <form
                className="flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget).get("tag")?.toString().trim() ?? "";
                  if (v) runBulk({ type: "addTag", tag: v }, `tag "${v}" adicionada`);
                  e.currentTarget.reset();
                }}
              >
                <span className="relative">
                  <Tag className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                  <input name="tag" list="bulk-tags" placeholder="Tag" className="w-32 rounded-lg border border-slate-200 bg-white py-1 pl-7 pr-2 text-xs" />
                </span>
                <datalist id="bulk-tags">
                  {options?.tags.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                <button className="rounded-lg bg-white px-2 py-1 text-xs font-semibold ring-1 ring-slate-200 hover:ring-slate-300">+ Tag</button>
              </form>
              <span className="text-slate-300">|</span>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Download className="size-3.5" /> Exportar:</span>
              {(["xlsx", "csv", "pdf"] as const).map((k) => (
                <button key={k} onClick={() => doExport(k, true)} className="rounded-lg bg-white px-2 py-1 text-xs font-semibold uppercase ring-1 ring-slate-200 hover:ring-slate-300">
                  {k === "xlsx" ? "Excel" : k}
                </button>
              ))}
              <button
                onClick={deleteSelected}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> Excluir
              </button>
              <button onClick={() => setSelected(new Set())} className="ml-auto text-xs font-semibold text-slate-500 hover:text-slate-800">
                Limpar seleção
              </button>
            </div>
          )}

          {/* Tabela */}
          <div className="overflow-hidden rounded-2xl bg-white shadow-[0_4px_24px_rgba(43,57,144,0.08)]">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500">
              <span>
                {loading ? "Carregando…" : `${total.toLocaleString("pt-BR")} leads encontrados`}
                {options && !loading && activeCount + (filters.q ? 1 : 0) > 0 ? ` de ${options.total.toLocaleString("pt-BR")}` : ""}
              </span>
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            </div>
            {error ? (
              <div className="px-6 py-12 text-center text-sm text-rose-600">
                Erro ao carregar leads: {error}
                <div className="mt-2 text-xs text-slate-500">
                  Se a tabela de leads ainda não existe, rode <code className="rounded bg-slate-100 px-1">npx prisma db push</code>.
                </div>
              </div>
            ) : !loading && rows.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                  <Inbox className="size-6" aria-hidden />
                </span>
                <p className="text-sm font-semibold text-slate-700">Nenhum lead encontrado</p>
                <p className="mt-1 text-xs text-slate-500">
                  {activeCount || filters.q ? "Tente remover alguns filtros." : "Importe um CSV do Instagram ou cadastre um lead."}
                </p>
              </div>
            ) : (
              <>
              <div className="hidden overflow-auto md:block max-h-[calc(100vh-18rem)]">
                <table className={`w-full text-left text-sm ${loading ? "opacity-60" : ""}`}>
                  <thead className="sticky top-0 z-10 bg-slate-50">
                    <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          checked={allOnPageSelected}
                          onChange={() =>
                            setSelected((prev) => {
                              const n = new Set(prev);
                              if (allOnPageSelected) rows.forEach((r) => n.delete(r.id));
                              else rows.forEach((r) => n.add(r.id));
                              return n;
                            })
                          }
                          className="h-4 w-4 rounded accent-brand"
                          aria-label="Selecionar todos da página"
                        />
                      </th>
                      <th className="px-3 py-3">Lead</th>
                      <th className="px-3 py-3">Contato</th>
                      <th className="hidden xl:table-cell px-3 py-3">Perfil</th>
                      <th className="hidden lg:table-cell px-3 py-3">Nicho</th>
                      <th className="px-3 py-3">Local</th>
                      <th className="hidden 2xl:table-cell px-3 py-3">Tags</th>
                      <th className="hidden xl:table-cell px-3 py-3 text-right">Seguidores</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="hidden lg:table-cell px-3 py-3">Responsável</th>
                      <th className="hidden xl:table-cell px-3 py-3">Entrada</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((l) => (
                      <tr
                        key={l.id}
                        onClick={() => openLead(l)}
                        className={`cursor-pointer transition-colors hover:bg-slate-50 ${selected.has(l.id) ? "bg-brand/[0.04]" : ""}`}
                      >
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selected.has(l.id)}
                            onChange={() =>
                              setSelected((prev) => {
                                const n = new Set(prev);
                                if (n.has(l.id)) n.delete(l.id);
                                else n.add(l.id);
                                return n;
                              })
                            }
                            className="h-4 w-4 rounded accent-brand"
                            aria-label={`Selecionar ${l.nome}`}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3 min-w-[14rem]">
                            <Avatar nome={l.nome} fotoUrl={l.fotoUrl} />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-900 max-w-[16rem]">{l.nome}</div>
                              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                                {l.instagram ? <span className="truncate max-w-[10rem]">@{l.instagram}</span> : null}
                                <OriginBadge origem={l.origem} />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-col gap-0.5 text-xs">
                            {l.whatsapp && (
                              <a href={`https://wa.me/${l.whatsapp}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 whitespace-nowrap text-emerald-700 hover:underline">
                                <MessageCircle className="h-3.5 w-3.5" /> {formatPhone(l.whatsapp)}
                              </a>
                            )}
                            {l.email && (
                              <a href={`mailto:${l.email}`} className="inline-flex items-center gap-1 truncate max-w-[13rem] text-slate-600 hover:underline">
                                <Mail className="h-3.5 w-3.5 shrink-0" /> {l.email}
                              </a>
                            )}
                            {!l.whatsapp && !l.email && <span className="text-slate-300">—</span>}
                          </div>
                        </td>
                        <td className="hidden xl:table-cell whitespace-nowrap px-3 py-3 text-xs">
                          <ProfileCell tipo={l.tipoEntidade} genero={l.genero} />
                        </td>
                        <td className="hidden lg:table-cell px-3 py-3 text-xs">
                          <div className="font-medium text-slate-700">{l.nicho ?? <span className="text-slate-300">—</span>}</div>
                          {l.subnicho && <div className="truncate max-w-[10rem] text-slate-500">{l.subnicho}</div>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">
                          {l.cidade || l.uf ? [l.cidade, l.uf].filter(Boolean).join(" / ") : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="hidden 2xl:table-cell px-3 py-3">
                          <div className="flex max-w-[12rem] flex-wrap gap-1">
                            {l.tags.slice(0, 3).map((t) => (
                              <span key={t} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                                {t}
                              </span>
                            ))}
                            {l.tags.length > 3 && <span className="text-[11px] text-slate-400">+{l.tags.length - 3}</span>}
                          </div>
                        </td>
                        <td className="hidden xl:table-cell px-3 py-3 text-right text-xs tabular-nums text-slate-600">{formatNumber(l.seguidores) || <span className="text-slate-300">—</span>}</td>
                        <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                          <StatusSelect value={l.status} onChange={(v) => changeStatus(l, v)} />
                        </td>
                        <td className="hidden lg:table-cell whitespace-nowrap px-3 py-3 text-xs text-slate-600">{l.responsavel ?? <span className="text-slate-300">—</span>}</td>
                        <td className="hidden xl:table-cell whitespace-nowrap px-3 py-3 text-xs text-slate-500">{new Date(l.createdAt).toLocaleDateString("pt-BR")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Lista em cartões (celular) */}
              <ul className={`divide-y divide-slate-100 md:hidden ${loading ? "opacity-60" : ""}`}>
                {rows.map((l) => (
                  <li key={l.id} className={`flex gap-3 px-4 py-3 ${selected.has(l.id) ? "bg-brand/[0.04]" : ""}`}>
                    <input
                      type="checkbox"
                      checked={selected.has(l.id)}
                      onChange={() =>
                        setSelected((prev) => {
                          const n = new Set(prev);
                          if (n.has(l.id)) n.delete(l.id);
                          else n.add(l.id);
                          return n;
                        })
                      }
                      className="mt-2.5 h-4 w-4 shrink-0 rounded accent-brand"
                      aria-label={`Selecionar ${l.nome}`}
                    />
                    <button type="button" onClick={() => openLead(l)} className="flex min-w-0 flex-1 gap-3 text-left">
                      <Avatar nome={l.nome} fotoUrl={l.fotoUrl} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-slate-900">{l.nome}</div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          {l.instagram && <span className="truncate">@{l.instagram}</span>}
                          {(l.cidade || l.uf) && <span>{[l.cidade, l.uf].filter(Boolean).join(" / ")}</span>}
                          {l.nicho && <span>· {l.nicho}</span>}
                        </div>
                      </div>
                    </button>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <StatusSelect value={l.status} onChange={(v) => changeStatus(l, v)} />
                      {l.whatsapp && (
                        <a
                          href={`https://wa.me/${l.whatsapp}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
                          aria-label={`WhatsApp de ${l.nome}`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              </>
            )}
            {total > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                <span>
                  {((page - 1) * pageSize + 1).toLocaleString("pt-BR")}–{Math.min(page * pageSize, total).toLocaleString("pt-BR")} de {total.toLocaleString("pt-BR")}
                </span>
                <label className="flex items-center gap-1.5">
                  Por página
                  <select
                    value={pageSize}
                    onChange={(e) => changePageSize(Number(e.target.value))}
                    className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs font-semibold text-slate-700"
                  >
                    {LEAD_PAGE_SIZES.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded-lg p-1.5 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
                    aria-label="Página anterior"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-2 font-semibold text-slate-700">
                    {page} / {totalPages}
                  </span>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg p-1.5 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
                    aria-label="Próxima página"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Filtros (mobile) */}
      {filtersOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-slate-900/30" onClick={() => setFiltersOpenMobile(false)} aria-label="Fechar filtros" />
          <div className="absolute inset-y-0 left-0 w-80 max-w-[85vw] overflow-y-auto bg-white px-4 shadow-2xl">
            <div className="flex items-center justify-between pt-4">
              <h2 className="text-sm font-bold">Filtros</h2>
              <button onClick={() => setFiltersOpenMobile(false)} className="rounded p-1 text-slate-400" aria-label="Fechar">
                <X className="h-5 w-5" />
              </button>
            </div>
            {filtersPanel}
          </div>
        </div>
      )}

      {drawer && (
        <LeadDrawer
          key={drawer.lead?.id ?? "new"}
          lead={drawer.lead}
          onClose={() => setDrawer(null)}
          onSaved={(l, isNew) => {
            setDrawer(null);
            showToast(isNew ? "Lead criado." : "Lead salvo.");
            if (!isNew) patchRow(l);
            load();
            loadOptions();
          }}
          onDeleted={() => {
            setDrawer(null);
            showToast("Lead excluído.");
            load();
          }}
          tagSuggestions={options?.tags ?? []}
          nichoSuggestions={options?.nichos ?? []}
          responsavelSuggestions={options?.responsaveis ?? []}
        />
      )}

      {importOpen && (
        <ImportDialog
          onClose={() => setImportOpen(false)}
          onDone={() => {
            load();
            loadOptions();
          }}
        />
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-delete-title">
          <button
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            onClick={() => !deleting && setConfirmDelete(null)}
            aria-label="Fechar"
          />
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start gap-3 px-6 pt-6">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="size-5" />
              </span>
              <div>
                <h2 id="confirm-delete-title" className="text-base font-bold text-slate-900">
                  Excluir {confirmDelete.length.toLocaleString("pt-BR")} lead(s)
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Tem certeza que deseja excluir estes itens?
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Os leads serão removidos da Neon e do banco local. Essa ação não pode ser desfeita.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-6 py-5">
              <button
                onClick={() => setConfirmDelete(null)}
                disabled={deleting}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={confirmDeleteNow}
                disabled={deleting}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-40"
              >
                {deleting ? "Excluindo…" : "Excluir leads"}
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

function OriginBadge({ origem }: { origem: string }) {
  const Icon = ORIGIN_ICONS[origem];
  return (
    <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[10px] font-semibold">
      {Icon && <Icon aria-hidden />}
      {originLabel(origem)}
    </Badge>
  );
}

function ProfileCell({ tipo, genero }: { tipo: string; genero: string }) {
  const EIcon = ENTITY_ICONS[tipo];
  const GIcon = GENDER_ICONS[genero];
  return (
    <div className="space-y-0.5">
      <div className={`flex items-center gap-1.5 font-medium ${tipo === "empresarial" ? "text-brand-dark" : "text-slate-700"}`}>
        {EIcon && <EIcon className="size-3.5" aria-hidden />}
        {entityTypeLabel(tipo)}
      </div>
      <div className="flex items-center gap-1.5 text-slate-500">
        {GIcon && <GIcon className="size-3.5" aria-hidden />}
        {genderLabel(genero)}
      </div>
    </div>
  );
}
