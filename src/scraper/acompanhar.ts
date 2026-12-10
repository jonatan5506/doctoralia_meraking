// Barra de progresso da coleta no terminal. Lê prisma/scraper_progress.json,
// que o scraper atualiza a cada página e a cada médico salvo.
//
// Uso: npm run coleta:acompanhar            (atualiza a cada 2 segundos)
//      npm run coleta:acompanhar -- --once  (mostra uma vez e sai)

import * as fs from "fs";
import * as path from "path";
import type { ScrapeProgress } from "./doctoralia_scraper";

const PROGRESS_PATH = path.join(process.cwd(), "prisma", "scraper_progress.json");
const BAR_WIDTH = 40;
const once = process.argv.includes("--once");

function readProgress(): ScrapeProgress | null {
  try {
    return JSON.parse(fs.readFileSync(PROGRESS_PATH, "utf-8")) as ScrapeProgress;
  } catch {
    return null;
  }
}

function bar(ratio: number): string {
  const r = Math.min(1, Math.max(0, ratio));
  const filled = Math.round(r * BAR_WIDTH);
  return "█".repeat(filled) + "░".repeat(BAR_WIDTH - filled);
}

function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}h${pad(m)}m` : `${pad(m)}m${pad(s)}s`;
}

function render(p: ScrapeProgress | null): string {
  if (!p) {
    return "Nenhuma coleta registrada ainda. Inicie com: npm run coleta -- RJ\n";
  }
  const elapsed = Date.now() - Date.parse(p.startedAt);
  const ratio = p.jobsTotal ? p.jobsDone / p.jobsTotal : 0;
  // Estimativa grosseira: média por tarefa concluída × tarefas restantes.
  const eta = p.jobsDone > 0 && p.state === "running"
    ? fmtDuration((elapsed / p.jobsDone) * (p.jobsTotal - p.jobsDone))
    : "—";
  const pageInfo = p.totalPages ? `${p.page}/${p.totalPages}` : "—";
  const stateLabel = {
    running: "EM ANDAMENTO",
    done: "CONCLUÍDA",
    error: "ERRO",
  }[p.state];

  const lines = [
    "Coleta Doctoralia",
    "─────────────────────────────────────────────────────────────",
    `Estado:        ${stateLabel}`,
    `Progresso:     [${bar(ratio)}] ${(ratio * 100).toFixed(1).padStart(5)}%`,
    `Tarefas:       ${p.jobsDone}/${p.jobsTotal} (cidade × especialidade)`,
    `Atual:         ${p.specialty || "(sem especialidade)"} — ${p.city || "—"}`,
    `Página:        ${pageInfo}   [${bar(p.totalPages ? p.page / p.totalPages : 0)}]`,
    `Médicos salvos:${String(p.doctorsSaved).padStart(6)}`,
    `Decorrido:     ${fmtDuration(elapsed)}    Estimativa restante: ${eta}`,
    `Atualizado em: ${new Date(p.updatedAt).toLocaleTimeString("pt-BR")}`,
  ];
  if (p.state === "error" && p.lastError) lines.push(`Erro:          ${p.lastError}`);
  return lines.join("\n") + "\n";
}

function draw(p: ScrapeProgress | null) {
  // Limpa a tela e volta o cursor ao topo para a barra atualizar no mesmo lugar.
  process.stdout.write("\x1b[2J\x1b[H" + render(p));
}

if (once) {
  draw(readProgress());
  process.exit(0);
}

const tick = () => {
  const p = readProgress();
  draw(p);
  if (p && p.state !== "running") {
    console.log("\nColeta finalizada. Saindo do acompanhamento.");
    clearInterval(timer);
    process.exit(0);
  }
};
const timer = setInterval(tick, 2000);
tick();
