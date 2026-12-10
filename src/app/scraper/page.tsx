"use client";

import { useEffect, useState, useRef, useMemo, useDeferredValue } from "react";
import BrandHeader from "@/components/BrandHeader";
import { 
  startScrapeSession, 
  getScrapeStatus,
  getCollectionProgress,
  pauseScrapeSession,
  verifyTotalPages,
  getAllDoctors,
  toggleContractAcceptance,
  type DoctorResult
} from "../actions";
import type { ScrapeProgress } from "@/scraper/doctoralia_scraper";
import {
  Terminal, Loader2, RefreshCw, Pause, Play, MapPin, Hash, ListOrdered, Stethoscope, Layers, Gauge, Search,
  Rocket, CircleDot, Users, IdCard, BadgeCheck, Info, SearchCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Avatar } from "@/components/leads/ui";

export default function ScraperPage() {
  const [scrapeCity, setScrapeCity] = useState("Curitiba, PR");
  const [scraperRunning, setScraperRunning] = useState(false);
  const [scraperLogs, setScraperLogs] = useState("");
  const [initiatingScraper, setInitiatingScraper] = useState(false);
  const [doctorsList, setDoctorsList] = useState<DoctorResult[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [startPageInput, setStartPageInput] = useState("");
  const [startItemInput, setStartItemInput] = useState("");

  // Scraper Progress Stats State
  const [statsDoctorsFound, setStatsDoctorsFound] = useState(0);
  const [statsTotalPages, setStatsTotalPages] = useState(0);
  const [statsCurrentPage, setStatsCurrentPage] = useState(0);
  const [scraperPaused, setScraperPaused] = useState(false);
  const [collection, setCollection] = useState<ScrapeProgress | null>(null);

  const consoleContainerRef = useRef<HTMLDivElement>(null);
  const [verifyingPages, setVerifyingPages] = useState(false);

  async function handleVerifyPages() {
    if (!scrapeCity.trim()) return;
    setVerifyingPages(true);
    try {
      const res = await verifyTotalPages(scrapeCity);
      if (res.success) {
        setStatsTotalPages(res.totalPages);
      } else {
        alert(res.message);
      }
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      alert("Erro ao verificar: " + errorMessage);
    } finally {
      setVerifyingPages(false);
    }
  }

  async function refreshDoctors() {
    const list = await getAllDoctors();
    setDoctorsList(list);
  }

  // Check if scraper is already running in background
  useEffect(() => {
    async function init() {
      const status = await getScrapeStatus();
      setScraperLogs(status.logs);
      setStatsDoctorsFound(status.doctorsFound);
      setStatsTotalPages(status.totalPages);
      setStatsCurrentPage(status.currentPage);
      setScraperPaused(status.paused);
      setCollection(await getCollectionProgress());
        if (status.isRunning) {
          setScraperRunning(true);
        }
        refreshDoctors();
      }
      init();
    }, []);

  // Poll scraper logs if it is running
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (scraperRunning) {
      interval = setInterval(async () => {
        const status = await getScrapeStatus();
        setScraperLogs(status.logs);
        setStatsDoctorsFound(status.doctorsFound);
        setStatsTotalPages(status.totalPages);
        setStatsCurrentPage(status.currentPage);
        setScraperPaused(status.paused);
        setCollection(await getCollectionProgress());
        if (!status.isRunning) {
          setScraperRunning(false);
          refreshDoctors();
        }
      }, 1500);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [scraperRunning]);

  // Scroll scraper console internally to bottom when logs update
  useEffect(() => {
    if (consoleContainerRef.current) {
      consoleContainerRef.current.scrollTop = consoleContainerRef.current.scrollHeight;
    }
  }, [scraperLogs]);

  async function triggerScraper() {
    if (!scrapeCity.trim()) {
      alert("Por favor, digite uma cidade para coletar.");
      return;
    }
    setInitiatingScraper(true);
    setScraperLogs("Enviando requisição de coleta...");
    try {
      const pageVal = startPageInput ? parseInt(startPageInput, 10) : undefined;
      const itemVal = startItemInput ? parseInt(startItemInput, 10) : undefined;
      const res = await startScrapeSession(scrapeCity, pageVal, itemVal);
      if (res.success) {
        setStatsDoctorsFound(0);
        setStatsTotalPages(0);
        setStatsCurrentPage(0);
        setScraperRunning(true);
      } else {
        alert(res.message);
      }
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      alert("Falha ao iniciar: " + errorMessage);
    } finally {
      setInitiatingScraper(false);
    }
  }

  // Filtro adiado: digitar no campo de nome não trava enquanto a lista é recalculada
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const filteredDoctors = useMemo(() => {
    const q = deferredSearchQuery.toLowerCase();
    return q ? doctorsList.filter((doc) => doc.nome.toLowerCase().includes(q)) : doctorsList;
  }, [doctorsList, deferredSearchQuery]);

  // Renderiza a tabela em blocos para não montar milhares de linhas de uma vez
  const PAGE_SIZE = 100;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const visibleDoctors = useMemo(
    () => filteredDoctors.slice(0, visibleCount),
    [filteredDoctors, visibleCount]
  );

  // Libera/bloqueia a exibição pública do médico (atualização otimista)
  async function toggleContract(id: string, accepted: boolean) {
    setDoctorsList((prev) => prev.map((d) => (d.id === id ? { ...d, contratoAceito: accepted } : d)));
    const res = await toggleContractAcceptance(id, accepted);
    if (!res.success) {
      alert("Falha ao atualizar status: " + res.message);
      setDoctorsList((prev) => prev.map((d) => (d.id === id ? { ...d, contratoAceito: !accepted } : d)));
    }
  }

  const fotoUrl = (slug: string) => (slug && slug !== "default.jpg" ? `/doctors/${slug}` : null);

  // A tabela só é re-renderizada quando a lista muda — digitar em outros campos
  // (ex.: "Cidade / Estado para Busca") não redesenha milhares de linhas.
  const isListEmpty = doctorsList.length === 0;
  const doctorsTable = useMemo(
    () =>
      isListEmpty ? (
        <div className="px-6 py-14 text-center">
          <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Stethoscope className="size-6" aria-hidden />
          </span>
          <p className="text-sm font-semibold text-slate-700">Nenhum médico coletado ainda</p>
          <p className="mt-1 text-xs text-slate-500">Inicie uma coleta acima para preencher a base.</p>
        </div>
      ) : (
        <>
          {/* Tabela (tablet e desktop) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Médico</th>
                  <th className="px-3 py-3">Conselho / Especialidade</th>
                  <th className="px-3 py-3">Localidade</th>
                  <th className="px-4 py-3 text-center">Exibição pública</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {visibleDoctors.map((doc) => {
                  const isAccepted = doc.contratoAceito ?? true;
                  return (
                    <tr key={doc.id} className="transition-colors hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar nome={doc.nome} fotoUrl={fotoUrl(doc.slugFoto)} />
                          <span className="font-semibold text-slate-900">{doc.nome}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                            <IdCard className="size-3.5" aria-hidden /> {doc.numeroDoConselho}
                          </span>
                          <Badge variant="secondary" className="gap-1 text-[11px]">
                            <Stethoscope aria-hidden /> {doc.especialidade}
                          </Badge>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="size-3.5 text-slate-400" aria-hidden /> {doc.municipio} / {doc.uf}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-2">
                          <Switch
                            checked={isAccepted}
                            onCheckedChange={(v) => toggleContract(doc.id, v)}
                            aria-label={`Exibição pública de ${doc.nome}`}
                          />
                          <span className={`w-14 text-xs font-medium ${isAccepted ? "text-brand" : "text-slate-400"}`}>
                            {isAccepted ? "Ativo" : "Oculto"}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Cartões (celular) */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {visibleDoctors.map((doc) => {
              const isAccepted = doc.contratoAceito ?? true;
              return (
                <li key={doc.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar nome={doc.nome} fotoUrl={fotoUrl(doc.slugFoto)} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-900">{doc.nome}</div>
                    <div className="truncate text-xs text-slate-500">{doc.especialidade}</div>
                    <div className="flex items-center gap-1 text-xs text-slate-400">
                      <MapPin className="size-3" aria-hidden /> {doc.municipio} / {doc.uf}
                    </div>
                  </div>
                  <Switch
                    checked={isAccepted}
                    onCheckedChange={(v) => toggleContract(doc.id, v)}
                    aria-label={`Exibição pública de ${doc.nome}`}
                  />
                </li>
              );
            })}
          </ul>

          {filteredDoctors.length > visibleDoctors.length && (
            <div className="border-t border-slate-100 bg-slate-50/50 p-3 text-center">
              <Button variant="outline" size="sm" onClick={() => setVisibleCount((c) => c + PAGE_SIZE)} className="rounded-full bg-white">
                Mostrar mais ({visibleDoctors.length.toLocaleString("pt-BR")} de {filteredDoctors.length.toLocaleString("pt-BR")})
              </Button>
            </div>
          )}
        </>
      ),
    [isListEmpty, visibleDoctors, filteredDoctors.length]
  );

  const progress =
    scraperRunning && statsTotalPages > 0 ? Math.min(100, Math.round((statsCurrentPage / statsTotalPages) * 100)) : 0;
  const collectionRatio = collection && collection.jobsTotal ? collection.jobsDone / collection.jobsTotal : 0;
  const collectionPct = Math.round(collectionRatio * 100);
  const collectionElapsed = collection ? Date.now() - Date.parse(collection.startedAt) : 0;
  const collectionEta =
    collection && collection.state === "running" && collection.jobsDone > 0
      ? Math.round((collectionElapsed / collection.jobsDone) * (collection.jobsTotal - collection.jobsDone) / 60000)
      : null;
  const disabledForm = scraperRunning || initiatingScraper;
  const cardCls = "rounded-2xl bg-white shadow-[0_4px_24px_rgba(43,57,144,0.08)]";

  return (
    <div className="min-h-screen bg-brand-soft font-sans text-slate-800">
      <BrandHeader />

      <main className="mx-auto w-full max-w-[1600px] space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        {/* Título + status */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-brand sm:text-3xl">Coleta de dados</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Colete perfis do Doctoralia por cidade. Cada médico coletado entra automaticamente em Gerenciamento.
            </p>
          </div>
          {scraperRunning ? (
            scraperPaused ? (
              <Badge className="h-8 gap-1.5 rounded-full border-amber-200 bg-amber-50 px-3 text-sm text-amber-700">
                <Pause aria-hidden /> Pausado
              </Badge>
            ) : (
              <Badge className="h-8 gap-1.5 rounded-full border-brand-soft-strong bg-white px-3 text-sm text-brand">
                <Loader2 className="animate-spin" aria-hidden /> Coletando…
              </Badge>
            )
          ) : (
            <Badge variant="outline" className="h-8 gap-1.5 rounded-full bg-white px-3 text-sm text-slate-600">
              <CircleDot aria-hidden /> Inativo
            </Badge>
          )}
        </div>

        {/* Indicadores */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className={`${cardCls} flex items-center gap-3 p-4`}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Users className="size-5" aria-hidden />
            </span>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Médicos capturados</div>
              <div className="text-2xl font-bold tabular-nums text-slate-900">
                {scraperRunning ? statsDoctorsFound.toLocaleString("pt-BR") : "—"}
              </div>
            </div>
          </div>

          <div className={`${cardCls} flex items-center gap-3 p-4`}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <Layers className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Páginas de busca</div>
              <div className="text-2xl font-bold tabular-nums text-slate-900">{statsTotalPages > 0 ? statsTotalPages : "—"}</div>
            </div>
            {!scraperRunning && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleVerifyPages}
                disabled={verifyingPages || !scrapeCity.trim()}
                className="text-brand"
              >
                {verifyingPages ? <Loader2 className="animate-spin" /> : <SearchCheck />}
                {verifyingPages ? "Consultando…" : "Verificar"}
              </Button>
            )}
          </div>

          <div className={`${cardCls} flex items-center gap-3 p-4`}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Gauge className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Progresso</span>
                {scraperRunning && statsTotalPages > 0 && <span className="text-xs font-semibold text-emerald-700">{progress}%</span>}
              </div>
              <div className="text-2xl font-bold tabular-nums text-slate-900">
                {scraperRunning && statsCurrentPage > 0 ? `Pág. ${statsCurrentPage}` : "—"}
                {scraperRunning && statsTotalPages > 0 && (
                  <span className="ml-1 text-sm font-medium text-slate-400">de {statsTotalPages}</span>
                )}
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
          </div>
        </div>

        {/* Progresso da coleta por tarefas (cidade × especialidade) */}
        {collection && (
          <div className={`${cardCls} p-4`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Coleta por tarefas · {collection.state === "running" ? "em andamento" : collection.state === "done" ? "concluída" : "erro"}
              </span>
              <span className="text-xs font-semibold text-emerald-700">
                {collection.jobsDone}/{collection.jobsTotal} · {collectionPct}%
              </span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${collectionPct}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
              <span>Atual: <strong className="text-slate-800">{collection.specialty || "—"}</strong> — {collection.city || "—"}</span>
              <span>Médicos salvos: <strong className="text-slate-800">{collection.doctorsSaved}</strong></span>
              {collectionEta !== null && <span>Estimativa restante: <strong className="text-slate-800">~{collectionEta} min</strong></span>}
            </div>
            {collection.state === "error" && collection.lastError && (
              <p className="mt-2 text-xs text-red-600">Erro: {collection.lastError}</p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Configuração */}
          <section className={`${cardCls} space-y-4 p-5`}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-brand-dark">
              <Rocket className="size-4 text-brand" aria-hidden /> Configurar coleta
            </h2>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <MapPin className="size-3.5 text-brand" aria-hidden /> Cidade / Estado
              </span>
              <Input
                value={scrapeCity}
                onChange={(e) => setScrapeCity(e.target.value)}
                placeholder="Ex.: Curitiba, PR"
                disabled={disabledForm}
              />
              <span className="flex items-start gap-1 text-[11px] text-slate-400">
                <Info className="mt-px size-3 shrink-0" aria-hidden /> Para várias cidades, separe com “;” — ex.: Niterói, RJ; Maricá, RJ
              </span>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <Hash className="size-3.5 text-brand" aria-hidden /> Página inicial
                </span>
                <Input
                  type="number"
                  min={1}
                  value={startPageInput}
                  onChange={(e) => setStartPageInput(e.target.value)}
                  placeholder="Ex.: 12"
                  disabled={disabledForm}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <ListOrdered className="size-3.5 text-brand" aria-hidden /> Item inicial
                </span>
                <Input
                  type="number"
                  min={1}
                  value={startItemInput}
                  onChange={(e) => setStartItemInput(e.target.value)}
                  placeholder="Ex.: 5"
                  disabled={disabledForm}
                />
              </label>
            </div>

            <div className="space-y-2 pt-1">
              <Button onClick={triggerScraper} disabled={disabledForm || !scrapeCity.trim()} className="h-11 w-full rounded-full font-bold">
                {initiatingScraper ? (
                  <>
                    <Loader2 className="animate-spin" /> Iniciando…
                  </>
                ) : scraperRunning ? (
                  <>
                    <Loader2 className="animate-spin" /> Coletando dados…
                  </>
                ) : (
                  <>
                    <Play /> Iniciar coleta
                  </>
                )}
              </Button>

              {scraperRunning && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    const newPaused = !scraperPaused;
                    await pauseScrapeSession(newPaused);
                    setScraperPaused(newPaused);
                  }}
                  className={`h-11 w-full rounded-full font-bold ${
                    scraperPaused
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      : "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                  }`}
                >
                  {scraperPaused ? (
                    <>
                      <Play /> Retomar coleta
                    </>
                  ) : (
                    <>
                      <Pause /> Pausar coleta
                    </>
                  )}
                </Button>
              )}
            </div>
          </section>

          {/* Log */}
          <section className="flex min-h-[18rem] flex-col overflow-hidden rounded-2xl bg-slate-950 shadow-[0_4px_24px_rgba(43,57,144,0.12)] lg:col-span-2">
            <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-2.5">
              <Terminal className="size-4 text-emerald-400" aria-hidden />
              <span className="text-xs font-semibold text-slate-300">Log da coleta</span>
              {scraperRunning && !scraperPaused && (
                <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                  <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" /> ao vivo
                </span>
              )}
            </div>
            <div
              ref={consoleContainerRef}
              className="h-64 flex-1 space-y-1 overflow-y-auto p-4 font-mono text-xs text-emerald-400 lg:h-auto lg:max-h-[22rem]"
            >
              {scraperLogs ? (
                scraperLogs.split("\n").map((line, idx) => (
                  <div
                    key={idx}
                    className={line.startsWith("[ERRO]") ? "text-red-400" : line.startsWith("[SISTEMA]") ? "text-sky-300" : ""}
                  >
                    {line}
                  </div>
                ))
              ) : (
                <div className="italic text-slate-500">Nenhum log ainda. Clique em “Iniciar coleta” para acompanhar o progresso aqui.</div>
              )}
            </div>
          </section>
        </div>

        {/* Médicos coletados */}
        <section className={`${cardCls} overflow-hidden`}>
          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-brand-dark">
                <BadgeCheck className="size-4 text-brand" aria-hidden /> Médicos coletados
                <Badge variant="secondary" className="rounded-full">
                  {doctorsList.length.toLocaleString("pt-BR")}
                </Badge>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">Ative ou oculte a exibição pública de cada médico na busca e no mapa.</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1 md:w-72 md:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  placeholder="Buscar médico pelo nome…"
                  className="pl-9"
                />
              </div>
              <Button variant="outline" onClick={refreshDoctors} className="shrink-0" aria-label="Atualizar lista">
                <RefreshCw /> <span className="hidden sm:inline">Atualizar</span>
              </Button>
            </div>
          </div>
          {doctorsTable}
        </section>
      </main>
    </div>
  );
}
