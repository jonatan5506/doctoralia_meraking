"use client";

import { useMemo, useState } from "react";
import { X, Upload, CheckCircle2, MinusCircle, XCircle, AlertTriangle } from "lucide-react";
import { LEAD_ORIGINS, IMPORT_COLUMNS, IMPORT_IGNORED_COLUMNS, validateImportHeaders, isImportAllowed } from "@/lib/leads";
import {
  isBrazilianMobile, joinPhone, normalizeEntityType, normalizeGender,
} from "@/lib/leads";
import { checkImportHeaders, importLeads, type LeadInput } from "@/app/lead-actions";
import { readSpreadsheet } from "@/lib/leadExport";
import { IMPORT_MAX_FILE_BYTES, IMPORT_MAX_TOTAL_ROWS } from "@/lib/importValidation";

/** "12500", "12.500", "12,5K", "1.2M" → número */
function parseFollowers(v: string): number | null {
  const t = v.trim().toLowerCase().replace(/\s/g, "");
  const m = t.match(/^([\d.,]+)(k|mil|m|mi)?$/);
  if (!m) return Number(t.replace(/\D/g, "")) || null;
  if (m[2]) {
    const n = parseFloat(m[1].replace(",", "."));
    return Number.isNaN(n) ? null : Math.round(n * (m[2].startsWith("k") || m[2] === "mil" ? 1e3 : 1e6));
  }
  return Number(m[1].replace(/\D/g, "")) || null;
}

// Lotes de 1.000 linhas mantêm cada envio abaixo do limite de 1 MB das server actions do Next.js.
const BATCH = 1000;

export default function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [origem, setOrigem] = useState("instagram");
  const [ignoreUnknown, setIgnoreUnknown] = useState(false);
  const [tag, setTag] = useState("");
  const [contaOrigem, setContaOrigem] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{
    created: number;
    skipped: number;
    errors: string[];
    rejected: number;
    rejectedRows: { line: number; message: string }[];
  } | null>(null);

  const headers = useMemo(() => rows?.[0] ?? [], [rows]);
  const check = useMemo(() => (rows ? validateImportHeaders(headers) : null), [rows, headers]);
  const body = rows ? rows.slice(1) : [];
  const allowed = !!check && isImportAllowed(check, ignoreUnknown);

  async function onFile(f: File) {
    setFileName(f.name);
    setResult(null);
    setReadError(null);
    setRows(null);
    if (!/\.(csv|xlsx)$/i.test(f.name)) {
      setReadError("Formato não suportado. Envie um arquivo .csv ou .xlsx.");
      return;
    }
    if (f.size > IMPORT_MAX_FILE_BYTES) {
      setReadError("Arquivo muito grande (máximo de 50 MB).");
      return;
    }
    setReading(true);
    try {
      setRows(await readSpreadsheet(f));
    } catch (e) {
      setReadError(`Não foi possível ler o arquivo: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setReading(false);
    }
  }

  function toInput(r: string[]): LeadInput {
    const o: Record<string, unknown> = {};
    for (const col of check!.columns) {
      if (col.status !== "mapeada" || !col.field) continue;
      const v = (r[col.index] ?? "").trim();
      if (!v) continue;
      switch (col.field) {
        case "seguidores":
          o.seguidores = parseFollowers(v);
          break;
        case "genero":
          o.genero = normalizeGender(v);
          break;
        case "tipoEntidade":
          o.tipoEntidade = normalizeEntityType(v);
          break;
        default:
          o[col.field] = v;
      }
    }
    // full_name só vale como nome quando first_name não veio preenchido
    if (!o.nome && o.nomeCompleto) o.nome = o.nomeCompleto;
    delete o.nomeCompleto;
    // phone_extension (DDI) + phone_number → telefone; também WhatsApp se for celular
    const full = joinPhone(o.phone as string, o.phoneExt as string);
    delete o.phone;
    delete o.phoneExt;
    if (full) {
      o.telefone = full;
      if (isBrazilianMobile(full) || !full.startsWith("55")) o.whatsapp = full;
    }
    if (origem === "instagram" && contaOrigem.trim()) o.origemPerfil = contaOrigem.trim();
    if (tag.trim()) o.tags = [tag.trim()];
    return { nome: (o.nome as string) ?? "", ...o } as LeadInput;
  }

  async function run() {
    if (!rows || !allowed) return;
    if (body.length > IMPORT_MAX_TOTAL_ROWS) {
      setReadError(`Planilha com mais de ${IMPORT_MAX_TOTAL_ROWS.toLocaleString("pt-BR")} linhas. Divida o arquivo e importe em partes.`);
      return;
    }
    setProgress("Conferindo colunas no servidor…");
    const server = await checkImportHeaders(headers, ignoreUnknown);
    if (!server.ok) {
      setProgress(null);
      setReadError("O servidor recusou o arquivo: colunas fora do layout.");
      return;
    }
    const inputs = body.map(toInput);
    let created = 0;
    let skipped = 0;
    const errors: string[] = [];
    let rejected = 0;
    const rejectedRows: { line: number; message: string }[] = [];
    for (let i = 0; i < inputs.length; i += BATCH) {
      setProgress(`Importando ${Math.min(i + BATCH, inputs.length).toLocaleString("pt-BR")} de ${inputs.length.toLocaleString("pt-BR")}…`);
      const res = await importLeads(inputs.slice(i, i + BATCH), origem, headers, ignoreUnknown);
      if (res.success) {
        created += res.created;
        skipped += res.skipped;
        rejected += res.invalid ?? 0;
        for (const r of res.invalidRows ?? []) {
          // linha do arquivo: cabeçalho é a linha 1, e o lote começa na posição i da lista de dados
          if (rejectedRows.length < 5) rejectedRows.push({ line: i + r.line + 1, message: r.message });
        }
      } else {
        errors.push(res.message ?? "Erro desconhecido");
        break;
      }
    }
    setProgress(null);
    setResult({ created, skipped, errors, rejected, rejectedRows });
    onDone();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button className="absolute inset-0 bg-slate-900/30" onClick={onClose} aria-label="Fechar" />
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Importar leads (CSV ou Excel)</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 px-4 py-7 text-center cursor-pointer hover:border-brand/50">
            <Upload className="h-6 w-6 text-slate-400" />
            <span className="text-sm font-semibold text-slate-700">
              {reading ? "Lendo arquivo…" : fileName || "Escolher arquivo .csv ou .xlsx"}
            </span>
            <span className="text-xs text-slate-500">A primeira linha deve conter exatamente as colunas do layout abaixo.</span>
            <input
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
            />
          </label>

          {!rows && !readError && (
            <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <p className="font-bold text-slate-700 mb-1">Layout aceito</p>
              <p>
                {IMPORT_COLUMNS.map((c) => c.header).join(", ")}
                {", "}
                <span className="text-slate-400">{IMPORT_IGNORED_COLUMNS.join(", ")} (aceitas, não gravadas)</span>
              </p>
              <p className="mt-1">Qualquer outra coluna faz o arquivo ser recusado. <b>username</b> é obrigatória.</p>
            </div>
          )}

          {readError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{readError}</p>}

          {check && (
            <>
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Verificação das colunas · {body.length.toLocaleString("pt-BR")} linhas
                  </p>
                  {allowed ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">Arquivo válido</span>
                  ) : (
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">Arquivo recusado</span>
                  )}
                </div>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-left font-bold">Coluna do arquivo</th>
                        <th className="px-3 py-2 text-left font-bold">Destino no banco</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {check.columns.map((c) => (
                        <tr key={c.index} className={(c.status === "desconhecida" && !ignoreUnknown) || c.status === "duplicada" ? "bg-rose-50/60" : ""}>
                          <td className="px-3 py-1.5 font-mono text-xs text-slate-700">{c.header}</td>
                          <td className="px-3 py-1.5 text-xs">
                            {c.status === "mapeada" && (
                              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" /> {c.dbColumn}
                              </span>
                            )}
                            {c.status === "ignorada" && (
                              <span className="inline-flex items-center gap-1.5 text-slate-400">
                                <MinusCircle className="h-3.5 w-3.5" /> ignorada (não vai para o banco)
                              </span>
                            )}
                            {c.status === "desconhecida" && ignoreUnknown && (
                              <span className="inline-flex items-center gap-1.5 text-slate-400">
                                <MinusCircle className="h-3.5 w-3.5" /> ignorada (não vai para o banco)
                              </span>
                            )}
                            {c.status === "desconhecida" && !ignoreUnknown && (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                                <XCircle className="h-3.5 w-3.5" /> coluna não reconhecida
                              </span>
                            )}
                            {c.status === "duplicada" && (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                                <XCircle className="h-3.5 w-3.5" /> coluna repetida
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {check.missingRequired.length > 0 && (
                  <p className="mt-2 text-xs font-semibold text-rose-700">
                    Coluna obrigatória ausente: {check.missingRequired.join(", ")}.
                  </p>
                )}
                {check.unknown.length > 0 && (
                  <label className="mt-3 flex items-start gap-2 text-xs text-slate-700">
                    <input type="checkbox" checked={ignoreUnknown} onChange={(e) => setIgnoreUnknown(e.target.checked)} className="mt-0.5" />
                    <span>Ignorar as colunas não reconhecidas ({check.unknown.join(", ")}) e importar mesmo assim. Elas não serão gravadas.</span>
                  </label>
                )}
                {check.unknown.length > 0 && !ignoreUnknown && (
                  <p className="mt-2 text-xs text-rose-700">
                    Remova ou renomeie as colunas não reconhecidas, ou marque a opção acima. Nenhum dado foi gravado.
                  </p>
                )}
                {allowed && check.missingOptional.length > 0 && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
                    <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                    Colunas do layout que não vieram no arquivo (ficarão vazias): {check.missingOptional.join(", ")}.
                  </p>
                )}
              </div>

              {allowed && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Origem</span>
                    <select value={origem} onChange={(e) => setOrigem(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm">
                      {LEAD_ORIGINS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {origem === "instagram" && (
                    <label className="block">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Conta de origem (opcional)</span>
                      <input value={contaOrigem} onChange={(e) => setContaOrigem(e.target.value)} placeholder="@carteiradesaude" className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
                    </label>
                  )}
                  <label className="block">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Tag do lote (opcional)</span>
                    <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Ex.: lista-outubro" className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
                  </label>
                </div>
              )}
              {allowed && <p className="text-xs text-slate-500">Leads com @username que já existe na base são ignorados.</p>}
            </>
          )}

          {result && (
            <div className={`rounded-lg px-4 py-3 text-sm ${result.errors.length ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
              {result.created.toLocaleString("pt-BR")} leads importados
              {result.skipped ? `, ${result.skipped.toLocaleString("pt-BR")} ignorados (duplicados ou sem username)` : ""}.
              {result.errors.length > 0 && <div className="mt-1">Erro: {result.errors.join("; ")}</div>}
              {result.rejected > 0 && (
                <div className="mt-1">
                  {result.rejected.toLocaleString("pt-BR")} linhas rejeitadas por dados inválidos.
                  {result.rejectedRows.map((r) => ` Linha ${r.line}: ${r.message}.`).join("")}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-6 py-4">
          {progress && <span className="mr-auto text-xs text-slate-500">{progress}</span>}
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            {result ? "Fechar" : "Cancelar"}
          </button>
          {!result && (
            <button
              onClick={run}
              disabled={!allowed || !!progress || body.length === 0}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-bold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              Importar {body.length ? body.length.toLocaleString("pt-BR") : ""} leads
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
