// Exportação de registros no navegador: CSV, Excel (.xlsx) e PDF.
// As bibliotecas pesadas (exceljs, jspdf) são carregadas só quando usadas.
import { EXPORT_COLUMNS, type LeadRow, statusLabel, genderLabel, entityTypeLabel } from "./leads";

function cellValue(row: LeadRow, key: keyof LeadRow): string | number {
  const v = row[key];
  if (v === null || v === undefined) return "";
  if (key === "tags") return (v as string[]).join(", ");
  if (key === "status") return statusLabel(v as string);
  if (key === "genero") return genderLabel(v as string);
  if (key === "tipoEntidade") return entityTypeLabel(v as string);
  if (key === "whatsapp" || key === "telefone") return String(v);
  if (key === "createdAt" || key === "updatedAt") {
    return new Date(v as string).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  }
  return v as string | number;
}

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportCsv(rows: LeadRow[]) {
  // ";" e BOM UTF-8: abre direto no Excel em português com acentos corretos
  const esc = (v: string | number) => {
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = EXPORT_COLUMNS.map((c) => esc(c.label)).join(";");
  const lines = rows.map((r) => EXPORT_COLUMNS.map((c) => esc(cellValue(r, c.key))).join(";"));
  const blob = new Blob(["﻿" + [header, ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
  download(blob, `medicos_${stamp()}.csv`);
}

export async function exportExcel(rows: LeadRow[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gerenciamento";
  const ws = wb.addWorksheet("Médicos", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = EXPORT_COLUMNS.map((c) => ({
    header: c.label,
    key: c.key,
    width: c.key === "observacoes" ? 50 : c.key === "nome" ? 34 : 18,
  }));
  for (const r of rows) {
    const obj: Record<string, string | number> = {};
    for (const c of EXPORT_COLUMNS) obj[c.key] = cellValue(r, c.key);
    // WhatsApp/telefone como texto para o Excel não virar notação científica
    ws.addRow(obj);
  }
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3A93" } };
  header.alignment = { vertical: "middle" };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: EXPORT_COLUMNS.length } };
  for (const key of ["whatsapp", "telefone"] as const) {
    ws.getColumn(key).numFmt = "@";
  }
  const buf = await wb.xlsx.writeBuffer();
  download(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `medicos_${stamp()}.xlsx`
  );
}

export const PDF_ROW_LIMIT = 5000;

export async function exportPdf(rows: LeadRow[], filtersSummary: string) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const cols = EXPORT_COLUMNS.filter((c) => c.pdf);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const generated = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Médicos — Gerenciamento", 32, 36);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  doc.text(`${rows.length} registros · gerado em ${generated}`, 32, 52);
  const summary = doc.splitTextToSize(`Filtros: ${filtersSummary || "nenhum"}`, 770);
  doc.text(summary, 32, 64);
  autoTable(doc, {
    startY: 64 + summary.length * 10 + 6,
    head: [cols.map((c) => c.label)],
    body: rows.slice(0, PDF_ROW_LIMIT).map((r) => cols.map((c) => String(cellValue(r, c.key)))),
    styles: { fontSize: 7.5, cellPadding: 3, overflow: "linebreak" },
    headStyles: { fillColor: [31, 58, 147], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [245, 247, 251] },
    margin: { left: 32, right: 32 },
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(140);
      doc.text(`Página ${n}`, doc.internal.pageSize.getWidth() - 70, doc.internal.pageSize.getHeight() - 16);
    },
  });
  doc.save(`medicos_${stamp()}.pdf`);
}
