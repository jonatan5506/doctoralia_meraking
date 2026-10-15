"use client";

import { useEffect, useState, useRef, useMemo, useDeferredValue } from "react";
import Link from "next/link";
import { 
  startScrapeSession, 
  getScrapeStatus,
  pauseScrapeSession,
  verifyTotalPages,
  getAllDoctors,
  toggleContractAcceptance,
  type DoctorResult
} from "../actions";
import { 
  Compass, 
  Terminal, 
  Loader2, 
  RefreshCw, 
  Pause,
  Play
} from "lucide-react";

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

  // A tabela só é re-renderizada quando a lista muda — digitar em outros campos
  // (ex.: "Cidade / Estado para Busca") não redesenha milhares de linhas.
  const isListEmpty = doctorsList.length === 0;
  const doctorsTable = useMemo(() => (
          isListEmpty ? (
            <div className="text-center py-12 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <p className="text-sm text-slate-500">Nenhum médico cadastrado na base de dados no momento.</p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200/60 rounded-xl shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200/60">
                    <th className="py-3.5 px-4 font-bold">Médico</th>
                    <th className="py-3.5 px-4 font-bold">Conselho / Especialidade</th>
                    <th className="py-3.5 px-4 font-bold">Localidade</th>
                    <th className="py-3.5 px-4 font-bold text-center">Contrato Ativo (Público)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
                  {visibleDoctors.map((doc) => {
                    const isAccepted = doc.contratoAceito ?? true;
                    return (
                      <tr key={doc.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-slate-900">{doc.nome}</td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-col">
                            <span className="font-semibold text-xs text-slate-500">{doc.numeroDoConselho}</span>
                            <span className="text-[11px] text-blue-600 font-semibold">{doc.especialidade}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 font-medium">
                          {doc.municipio} - {doc.uf}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="inline-flex items-center justify-center">
                            <label className="relative flex items-center justify-center cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isAccepted}
                                onChange={async (e) => {
                                  const newVal = e.target.checked;
                                  // Optimistic UI update
                                  setDoctorsList(prev =>
                                    prev.map(d => d.id === doc.id ? { ...d, contratoAceito: newVal } : d)
                                  );
                                  const res = await toggleContractAcceptance(doc.id, newVal);
                                  if (!res.success) {
                                    alert("Falha ao atualizar status: " + res.message);
                                    // Revert optimistic update
                                    setDoctorsList(prev =>
                                      prev.map(d => d.id === doc.id ? { ...d, contratoAceito: !newVal } : d)
                                    );
                                  }
                                }}
                                className="w-5 h-5 rounded border-slate-300 text-[#005CFF] focus:ring-[#005CFF] transition-all cursor-pointer accent-[#005CFF]"
                              />
                            </label>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredDoctors.length > visibleDoctors.length && (
                <div className="p-3 text-center border-t border-slate-100 bg-slate-50/50">
                  <button
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="px-4 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-600 transition-all active:scale-95"
                  >
                    Mostrar mais ({visibleDoctors.length} de {filteredDoctors.length})
                  </button>
                </div>
              )}
            </div>
          )
  ), [isListEmpty, visibleDoctors, filteredDoctors.length]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      
      {/* Header (Carteira de Saúde) */}
      <header className="bg-white border-b border-slate-100 sticky top-0 z-40 shadow-sm transition-all duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-gradient-to-tr from-[#005CFF] to-[#2B3990] rounded-xl flex items-center justify-center text-white shadow-md shadow-blue-200">
              <Compass className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <span className="text-xl sm:text-2xl font-bold tracking-tight bg-gradient-to-r from-[#005CFF] to-[#2B3990] bg-clip-text text-transparent">
                Carteira de Saúde
              </span>
              <span className="hidden sm:block text-xs font-semibold text-[#005CFF] tracking-wider uppercase ml-0.5">
                Portal de Busca Médica
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm font-bold transition-all bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200"
            >
              <Compass className="w-4 h-4" />
              <span>Médicos</span>
            </Link>

            <Link
              href="/scraper"
              className="flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm font-bold transition-all bg-slate-900 text-white shadow-md"
            >
              <Terminal className="w-4 h-4" />
              <span>Coleta (Scraper)</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Scraper Panel */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 pt-8 relative z-20">
        
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-lg p-6 mb-8 transition-all duration-300">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-100 pb-4 mb-4 gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Terminal className="w-5 h-5 text-[#005CFF]" />
                Painel de Coleta Automatizada (Doctoralia Scraping)
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Dispare o robô de raspagem para colher perfis reais diretamente do site do Doctoralia e salvar na base.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="text-slate-500">Status:</span>
              {scraperRunning ? (
                scraperPaused ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 text-amber-600 rounded-full border border-amber-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                    Pausado
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 text-[#005CFF] rounded-full border border-blue-200/55 animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#005CFF]"></span>
                    Executando...
                  </span>
                )
              ) : (
                <span className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 text-slate-600 rounded-full border border-slate-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                  Inativo
                </span>
              )}
            </div>
          </div>

          {/* Scraper Status Indicators */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div className="bg-blue-50 border border-blue-200/50 rounded-xl p-4 flex flex-col justify-between shadow-sm">
              <span className="text-[10px] uppercase font-bold text-blue-600 tracking-wider">
                Médicos Encontrados / Capturados
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-extrabold text-blue-900">
                  {scraperRunning ? statsDoctorsFound : "-"}
                </span>
                <span className="text-xs text-blue-600 font-medium ml-1">profissionais</span>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/50 rounded-xl p-4 flex flex-col justify-between shadow-sm relative">
              <div className="flex justify-between items-start">
                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                  Total de Páginas de Busca
                </span>
                {!scraperRunning && (
                  <button
                    onClick={handleVerifyPages}
                    disabled={verifyingPages || !scrapeCity.trim()}
                    className="text-[9px] font-bold text-[#005CFF] hover:underline uppercase disabled:opacity-50"
                  >
                    {verifyingPages ? "Consultando..." : "Verificar"}
                  </button>
                )}
              </div>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-extrabold text-slate-800">
                  {statsTotalPages > 0 ? statsTotalPages : "-"}
                </span>
                <span className="text-xs text-slate-500 font-medium ml-1">
                  {verifyingPages ? "consultando Doctoralia..." : "detectadas na paginação"}
                </span>
              </div>
            </div>

            <div className="bg-emerald-50 border border-emerald-200/50 rounded-xl p-4 flex flex-col justify-between shadow-sm">
              <span className="text-[10px] uppercase font-bold text-emerald-600 tracking-wider">
                Progresso da Coleta
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-extrabold text-emerald-800">
                  {scraperRunning && statsCurrentPage > 0 ? `Página ${statsCurrentPage}` : "Página -"}
                </span>
                <span className="text-xs text-emerald-500 font-medium ml-1">
                  {scraperRunning && statsTotalPages > 0 ? `de ${statsTotalPages}` : ""}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Form Input fields */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Cidade / Estado para Busca
                </label>
                <input
                  type="text"
                  value={scrapeCity}
                  onChange={(e) => setScrapeCity(e.target.value)}
                  placeholder="Ex: Curitiba, PR"
                  disabled={scraperRunning || initiatingScraper}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all disabled:opacity-50"
                />
              </div>

              {/* Start Page & Item Resume Settings */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Página Inicial
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={startPageInput}
                    onChange={(e) => setStartPageInput(e.target.value)}
                    placeholder="Ex: 277"
                    disabled={scraperRunning || initiatingScraper}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Item Inicial
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={startItemInput}
                    onChange={(e) => setStartItemInput(e.target.value)}
                    placeholder="Ex: 13"
                    disabled={scraperRunning || initiatingScraper}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <button
                  onClick={triggerScraper}
                  disabled={scraperRunning || initiatingScraper || !scrapeCity.trim()}
                  className="w-full py-2.5 px-4 bg-[#005CFF] text-white rounded-lg text-sm font-semibold hover:bg-[#005CFF]/90 active:bg-[#005CFF]/85 transition-colors shadow-md shadow-blue-100 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {initiatingScraper ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Iniciando...
                    </>
                  ) : scraperRunning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Coletando dados...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      Iniciar Coleta no Doctoralia
                    </>
                  )}
                </button>

                {scraperRunning && (
                  <button
                    onClick={async () => {
                      const newPaused = !scraperPaused;
                      await pauseScrapeSession(newPaused);
                      setScraperPaused(newPaused);
                    }}
                    className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 border ${
                      scraperPaused
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-500 shadow-md shadow-emerald-100"
                        : "bg-amber-500 hover:bg-amber-600 text-white border-amber-400 shadow-md shadow-amber-100"
                    }`}
                  >
                    {scraperPaused ? (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        Retomar Coleta
                      </>
                    ) : (
                      <>
                        <Pause className="w-4 h-4 fill-current" />
                        Pausar Coleta
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Logs Console Terminal */}
            <div 
              ref={consoleContainerRef}
              className="lg:col-span-2 flex flex-col h-56 bg-slate-950 text-emerald-400 rounded-xl p-4 font-mono text-xs overflow-y-auto shadow-inner border border-slate-800 relative scrollbar-thin scrollbar-thumb-slate-800"
            >
              <div className="sticky top-0 right-0 float-right text-slate-600 select-none text-[10px] uppercase font-bold tracking-wider bg-slate-950/80 px-2 py-0.5 rounded backdrop-blur-sm z-10">
                Terminal Logs
              </div>
              <div className="space-y-1 mt-6">
                {scraperLogs ? (
                  scraperLogs.split("\n").map((line, idx) => (
                    <div key={idx} className={line.startsWith("[ERRO]") ? "text-red-400" : line.startsWith("[DB]") ? "text-cyan-400" : ""}>
                      {line}
                    </div>
                  ))
                ) : (
                  <div className="text-slate-500 italic">Nenhum log de coleta disponível. Pressione 'Iniciar Coleta' para ver o progresso aqui.</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Doctors Contract Management Section */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-lg p-6 mt-8 transition-all duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-4 mb-6 gap-2">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Compass className="w-5 h-5 text-[#005CFF]" />
                Gerenciamento de Médicos (Liberação de Contratos)
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Marque ou desmarque os médicos para liberar a exibição pública na busca e no mapa.
              </p>
            </div>
            <button
              onClick={refreshDoctors}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-600 transition-all active:scale-95 w-fit"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Atualizar Lista</span>
            </button>
          </div>

          {/* Search/Filter Input */}
          <div className="mb-6 max-w-sm">
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
              Buscar Médico por Nome
            </label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Digite o nome do médico para filtrar..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all"
            />
          </div>

          {doctorsTable}
        </div>

      </main>

    </div>
  );
}
