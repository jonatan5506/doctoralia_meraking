"use server";

import { prisma } from "@/lib/prisma";
import { DEFAULT_LEAD_PAGE_SIZE, isLeadPageSize } from "@/lib/leads";
import { dualWrite, readDb } from "@/lib/dualWrite";
import { randomUUID } from "crypto";
import municipiosData from "@/lib/municipios_brasil.json";
import { Prisma } from "@prisma/client";
import {
  type LeadFilters,
  type LeadRow,
  type LeadSort,
  type LeadEditable,
  LEAD_STATUSES,
  LEAD_GENDERS,
  LEAD_ENTITY_TYPES,
  normalizeInstagram,
  normalizePhone,
  validateImportHeaders,
  IMPORT_ALLOWED_FIELDS,
  type ImportHeaderValidation,
} from "@/lib/leads";
import { isImportAllowed } from "@/lib/leads";
import { IMPORT_MAX_ROWS, isImportOrigem, validateImportRow } from "@/lib/importValidation";

const EXPORT_LIMIT = 50000;

function clean(v: string | null | undefined): string | null {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t ? t : null;
}

function buildWhere(f: LeadFilters): Prisma.LeadWhereInput {
  const AND: Prisma.LeadWhereInput[] = [];
  const ci = Prisma.QueryMode.insensitive;

  if (f.ids && f.ids.length) AND.push({ id: { in: f.ids } });

  const q = f.q?.trim();
  if (q) {
    const digits = q.replace(/\D/g, "");
    const handle = q.replace(/^@/, "");
    const OR: Prisma.LeadWhereInput[] = [
      { nome: { contains: q, mode: ci } },
      { instagram: { contains: handle, mode: ci } },
      { email: { contains: q, mode: ci } },
      { bio: { contains: q, mode: ci } },
      { observacoes: { contains: q, mode: ci } },
      { registro: { contains: q, mode: ci } },
    ];
    if (digits.length >= 4) {
      OR.push({ whatsapp: { contains: digits } }, { telefone: { contains: digits } });
    }
    AND.push({ OR });
  }

  if (f.status?.length) AND.push({ status: { in: f.status } });
  if (f.origem?.length) AND.push({ origem: { in: f.origem } });
  if (f.origemPerfil?.length)
    AND.push({ origemPerfil: { in: f.origemPerfil.map((x) => normalizeInstagram(x)).filter((x): x is string => !!x) } });
  if (f.nicho?.length) AND.push({ nicho: { in: f.nicho } });
  if (f.subnicho?.trim()) AND.push({ subnicho: { contains: f.subnicho.trim(), mode: ci } });
  if (f.uf) AND.push({ uf: f.uf });
  if (f.cidade?.trim()) AND.push({ cidade: { contains: f.cidade.trim(), mode: ci } });
  if (f.tags?.length) AND.push({ tags: { hasSome: f.tags } });
  if (f.genero?.length) AND.push({ genero: { in: f.genero } });
  if (f.tipoEntidade?.length) AND.push({ tipoEntidade: { in: f.tipoEntidade } });
  if (f.responsavel === "__none__") AND.push({ responsavel: null });
  else if (f.responsavel) AND.push({ responsavel: f.responsavel });
  if (f.temWhatsapp) AND.push({ whatsapp: { not: null } }, { NOT: { whatsapp: "" } });
  if (f.temEmail) AND.push({ email: { not: null } }, { NOT: { email: "" } });
  if (f.temInstagram) AND.push({ instagram: { not: null } }, { NOT: { instagram: "" } });
  if (f.seguidoresMin !== undefined && !Number.isNaN(f.seguidoresMin))
    AND.push({ seguidores: { gte: f.seguidoresMin } });
  if (f.seguidoresMax !== undefined && !Number.isNaN(f.seguidoresMax))
    AND.push({ seguidores: { lte: f.seguidoresMax } });
  if (f.criadoDe) AND.push({ createdAt: { gte: new Date(`${f.criadoDe}T00:00:00-03:00`) } });
  if (f.criadoAte) AND.push({ createdAt: { lte: new Date(`${f.criadoAte}T23:59:59.999-03:00`) } });

  return AND.length ? { AND } : {};
}

function orderBy(sort: LeadSort | undefined): Prisma.LeadOrderByWithRelationInput[] {
  switch (sort) {
    case "antigos":
      return [{ createdAt: "asc" }, { id: "asc" }];
    case "nome":
      return [{ nome: "asc" }, { id: "asc" }];
    case "seguidores":
      return [{ seguidores: { sort: "desc", nulls: "last" } }, { id: "asc" }];
    default:
      return [{ createdAt: "desc" }, { id: "asc" }];
  }
}

type LeadModel = Prisma.LeadGetPayload<object>;

// Colunas usadas na tabela. Campos longos (bio, observações etc.) só vêm ao abrir o lead.
const LIST_SELECT = {
  id: true, nome: true, instagram: true, whatsapp: true, telefone: true, email: true,
  nicho: true, subnicho: true, cidade: true, uf: true, tags: true, seguidores: true,
  fotoUrl: true, genero: true, tipoEntidade: true, status: true, responsavel: true,
  origem: true, origemPerfil: true, createdAt: true, updatedAt: true,
} as const;
type ListLead = Prisma.LeadGetPayload<{ select: typeof LIST_SELECT }>;

function toListRow(l: ListLead): LeadRow {
  return {
    ...l,
    bio: null,
    perfilUrl: null,
    site: null,
    registro: null,
    observacoes: null,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  };
}

function toRow(l: LeadModel): LeadRow {
  return {
    ...l,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  };
}

export interface LeadSearchResult {
  rows: LeadRow[];
  total: number;
  statusCounts: Record<string, number>;
}

export async function searchLeads(
  filters: LeadFilters,
  page = 1,
  pageSize = 50,
  sort: LeadSort = "recentes"
): Promise<LeadSearchResult> {
  // Só aceita os tamanhos da lista; qualquer outro valor cai no padrão.
  const size = isLeadPageSize(pageSize) ? pageSize : DEFAULT_LEAD_PAGE_SIZE;
  const where = buildWhere(filters);
  // Contagem por status ignora o próprio filtro de status, para os chips
  // mostrarem quantos leads existem em cada etapa dentro dos demais filtros.
  const whereNoStatus = buildWhere({ ...filters, status: undefined });
  // Duas consultas no total (linhas da página + contagem por status), sem um count separado.
  const [rows, grouped] = await Promise.all([
    prisma.lead.findMany({
      where,
      select: LIST_SELECT,
      orderBy: orderBy(sort),
      skip: (Math.max(page, 1) - 1) * size,
      take: size,
    }),
    prisma.lead.groupBy({ by: ["status"], where: whereNoStatus, _count: { _all: true } }),
  ]);
  const statusCounts: Record<string, number> = {};
  for (const g of grouped) statusCounts[g.status] = g._count._all;
  // Total = soma dos status que passam pelo filtro de status (ou todos, se não há filtro de status).
  const statusFilter = filters.status?.length ? new Set(filters.status) : null;
  const total = Object.entries(statusCounts).reduce(
    (sum, [st, n]) => (!statusFilter || statusFilter.has(st) ? sum + n : sum),
    0
  );
  return { rows: rows.map(toListRow), total, statusCounts };
}

/** Lead completo, para o painel de edição. */
export async function getLeadFull(id: string): Promise<LeadRow | null> {
  const l = await prisma.lead.findUnique({ where: { id } });
  return l ? toRow(l) : null;
}

export interface LeadFilterOptions {
  nichos: string[];
  ufs: string[];
  tags: string[];
  responsaveis: string[];
  origens: string[];
  origensPerfil: string[];
  total: number;
}

export async function getLeadFilterOptions(): Promise<LeadFilterOptions> {
  const [nichos, ufs, resp, origens, tagRows, total, perfis] = await Promise.all([
    prisma.lead.findMany({ where: { nicho: { not: null } }, distinct: ["nicho"], select: { nicho: true } }),
    prisma.lead.findMany({ where: { uf: { not: null } }, distinct: ["uf"], select: { uf: true } }),
    prisma.lead.findMany({ where: { responsavel: { not: null } }, distinct: ["responsavel"], select: { responsavel: true } }),
    prisma.lead.findMany({ distinct: ["origem"], select: { origem: true } }),
    prisma.$queryRaw<{ tag: string }[]>`SELECT DISTINCT unnest("tags") AS tag FROM "Lead" ORDER BY 1 LIMIT 1000`,
    prisma.lead.count(),
    prisma.lead.findMany({ where: { origemPerfil: { not: null } }, distinct: ["origemPerfil"], select: { origemPerfil: true } }),
  ]);
  const sorted = (a: (string | null)[]) =>
    Array.from(new Set(a.filter((x): x is string => !!x))).sort((x, y) => x.localeCompare(y, "pt-BR"));
  return {
    nichos: sorted(nichos.map((n) => n.nicho)),
    ufs: sorted(ufs.map((u) => u.uf)),
    responsaveis: sorted(resp.map((r) => r.responsavel)),
    origens: sorted(origens.map((o) => o.origem)),
    origensPerfil: sorted(perfis.map((p) => p.origemPerfil)),
    tags: sorted(tagRows.map((t) => t.tag)),
    total,
  };
}

/** Municípios da UF (lista oficial) + cidades já cadastradas nos leads. */
export async function getCitiesForUf(uf: string): Promise<string[]> {
  if (!uf) return [];
  const official = (municipiosData as { municipio: string; estado: string }[])
    .filter((m) => m.estado === uf)
    .map((m) => m.municipio);
  const rows = await prisma.lead.findMany({
    where: { uf, cidade: { not: null } },
    distinct: ["cidade"],
    select: { cidade: true },
  });
  return Array.from(new Set([...official, ...rows.map((r) => r.cidade!)])).sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );
}

/** Todos os leads do filtro (sem paginação) para exportação. */
export async function exportLeads(
  filters: LeadFilters,
  sort: LeadSort = "recentes"
): Promise<{ rows: LeadRow[]; truncated: boolean; total: number }> {
  const where = buildWhere(filters);
  const total = await prisma.lead.count({ where });
  const rows = await prisma.lead.findMany({ where, orderBy: orderBy(sort), take: EXPORT_LIMIT });
  return { rows: rows.map(toRow), truncated: total > EXPORT_LIMIT, total };
}

function sanitizePatch(patch: LeadEditable): Prisma.LeadUpdateInput {
  const data: Prisma.LeadUpdateInput = {};
  const textFields = [
    "telefone", "email", "nicho", "subnicho", "cidade", "bio", "perfilUrl",
    "site", "registro", "responsavel", "observacoes",
  ] as const;
  for (const k of textFields) {
    if (k in patch) data[k] = clean(patch[k] as string | null);
  }
  if ("origemPerfil" in patch) data.origemPerfil = normalizeInstagram(patch.origemPerfil) ?? null;
  if ("nome" in patch) {
    const n = clean(patch.nome);
    if (!n) throw new Error("O nome não pode ficar vazio.");
    data.nome = n;
  }
  if ("instagram" in patch) data.instagram = normalizeInstagram(patch.instagram);
  if ("whatsapp" in patch) data.whatsapp = normalizePhone(patch.whatsapp);
  if ("uf" in patch) data.uf = clean(patch.uf)?.toUpperCase().slice(0, 2) ?? null;
  if ("seguidores" in patch) {
    const n = patch.seguidores;
    data.seguidores = n === null || n === undefined || Number.isNaN(Number(n)) ? null : Math.max(0, Math.round(Number(n)));
  }
  if ("tags" in patch) {
    data.tags = Array.from(new Set((patch.tags ?? []).map((t) => t.trim()).filter(Boolean)));
  }
  if ("status" in patch) {
    if (!LEAD_STATUSES.some((s) => s.value === patch.status)) throw new Error("Status inválido.");
    data.status = patch.status;
  }
  if ("origem" in patch && patch.origem) data.origem = patch.origem;
  if ("genero" in patch && patch.genero) {
    const g = patch.genero.toLowerCase();
    if (!LEAD_GENDERS.some((x) => x.value === g)) throw new Error("Gênero inválido.");
    data.genero = g;
  }
  if ("tipoEntidade" in patch && patch.tipoEntidade) {
    const t = patch.tipoEntidade.toLowerCase();
    if (!LEAD_ENTITY_TYPES.some((x) => x.value === t)) throw new Error("Tipo de entidade inválido.");
    data.tipoEntidade = t;
  }
  return data;
}

export async function updateLead(
  id: string,
  patch: LeadEditable
): Promise<{ success: true; lead: LeadRow } | { success: false; message: string }> {
  try {
    const lead = await dualWrite((db) => db.lead.update({ where: { id }, data: sanitizePatch(patch) }));
    return { success: true, lead: toRow(lead) };
  } catch (e) {
    return { success: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function bulkUpdateLeads(
  ids: string[],
  action:
    | { type: "status"; status: string }
    | { type: "responsavel"; responsavel: string | null }
    | { type: "addTag"; tag: string }
    | { type: "removeTag"; tag: string }
): Promise<{ success: boolean; count: number; message?: string }> {
  try {
    if (!ids.length) return { success: true, count: 0 };
    if (action.type === "status") {
      const r = await dualWrite((db) => db.lead.updateMany({ where: { id: { in: ids } }, data: sanitizePatch({ status: action.status }) as Prisma.LeadUpdateManyMutationInput }));
      return { success: true, count: r.count };
    }
    if (action.type === "responsavel") {
      const r = await dualWrite((db) => db.lead.updateMany({ where: { id: { in: ids } }, data: { responsavel: clean(action.responsavel) } }));
      return { success: true, count: r.count };
    }
    const tag = action.tag.trim();
    if (!tag) return { success: false, count: 0, message: "Tag vazia." };
    if (action.type === "addTag") {
      const n = await dualWrite((db) => db.$executeRaw`
        UPDATE "Lead" SET "tags" = array_append("tags", ${tag}), "updatedAt" = now()
        WHERE "id" = ANY(${ids}::text[]) AND NOT (${tag} = ANY("tags"))`);
      return { success: true, count: n };
    }
    const n = await dualWrite((db) => db.$executeRaw`
      UPDATE "Lead" SET "tags" = array_remove("tags", ${tag}), "updatedAt" = now()
      WHERE "id" = ANY(${ids}::text[])`);
    return { success: true, count: n };
  } catch (e) {
    return { success: false, count: 0, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function deleteLeads(ids: string[]): Promise<{ success: boolean; count: number; message?: string }> {
  try {
    const r = await dualWrite((db) => db.lead.deleteMany({ where: { id: { in: ids } } }));
    return { success: true, count: r.count };
  } catch (e) {
    return { success: false, count: 0, message: e instanceof Error ? e.message : String(e) };
  }
}

export interface LeadInput extends LeadEditable {
  nome: string;
}

function inputToCreate(input: LeadInput, defaultOrigin: string): Prisma.LeadCreateManyInput | null {
  const nome = clean(input.nome);
  const instagram = normalizeInstagram(input.instagram);
  if (!nome && !instagram) return null;
  const data = sanitizePatch({ ...input, nome: nome || `@${instagram}` }) as Prisma.LeadCreateManyInput;
  data.nome = (nome || `@${instagram}`)!;
  data.id = randomUUID();
  data.origem = clean(input.origem) || defaultOrigin;
  if (!data.status) data.status = "novo";
  if (instagram) {
    data.externalId = `instagram:${instagram}`;
    if (!data.perfilUrl) data.perfilUrl = `https://www.instagram.com/${instagram}/`;
  }
  return data;
}

export async function createLead(
  input: LeadInput
): Promise<{ success: true; lead: LeadRow } | { success: false; message: string }> {
  try {
    const data = inputToCreate(input, "manual");
    if (!data) return { success: false, message: "Informe pelo menos o nome ou o @instagram." };
    const externalId = data.externalId;
    if (externalId) {
      const dup = await readDb((db) => db.lead.findUnique({ where: { externalId } }));
      if (dup) return { success: false, message: `Já existe um lead com o Instagram @${data.instagram}.` };
    }
    const lead = await dualWrite((db) => db.lead.create({ data }));
    return { success: true, lead: toRow(lead) };
  } catch (e) {
    return { success: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/** Importa um lote de leads (a página envia em lotes de até 500). Duplicados por @instagram são ignorados. */
/** Confere no servidor o cabeçalho do arquivo (mesma regra mostrada na tela). */
export async function checkImportHeaders(headers: string[], ignoreUnknown: boolean = false): Promise<ImportHeaderValidation> {
  const v = validateImportHeaders(headers);
  return { ...v, ok: isImportAllowed(v, ignoreUnknown) };
}

/**
 * Importa um lote de leads (a página envia em lotes). O cabeçalho do arquivo é
 * validado de novo aqui: se houver coluna desconhecida e `ignoreUnknown` for falso, nada é gravado. Só os
 * campos de IMPORT_ALLOWED_FIELDS são aproveitados; qualquer outro é descartado.
 * Duplicados por @username são ignorados.
 */
export async function importLeads(
  inputs: LeadInput[],
  origem: string = "instagram",
  headers: string[] = [],
  ignoreUnknown: boolean = false
): Promise<{
  success: boolean;
  created: number;
  skipped: number;
  message?: string;
  invalid?: number;
  invalidRows?: { line: number; message: string }[];
}> {
  try {
    if (inputs.length > IMPORT_MAX_ROWS) {
      return { success: false, created: 0, skipped: 0, message: `Lote com mais de ${IMPORT_MAX_ROWS} linhas.` };
    }
    if (!isImportOrigem(origem)) {
      return { success: false, created: 0, skipped: 0, message: "Origem inválida." };
    }
    const check = validateImportHeaders(headers);
    if (!isImportAllowed(check, ignoreUnknown)) {
      const parts: string[] = [];
      if (check.unknown.length) parts.push(`colunas não reconhecidas: ${check.unknown.join(", ")}`);
      if (check.duplicated.length) parts.push(`colunas repetidas: ${check.duplicated.join(", ")}`);
      if (check.missingRequired.length) parts.push(`colunas obrigatórias ausentes: ${check.missingRequired.join(", ")}`);
      return { success: false, created: 0, skipped: 0, message: `Arquivo recusado — ${parts.join("; ")}.` };
    }
    // Valida cada linha no servidor: linhas inválidas são rejeitadas e listadas, sem travar o lote.
    const validRows: LeadInput[] = [];
    const invalidRows: { line: number; message: string }[] = [];
    inputs.forEach((raw, idx) => {
      const v = validateImportRow(raw);
      if (v.ok) validRows.push(v.data as LeadInput);
      else invalidRows.push({ line: idx + 1, message: v.message });
    });
    const allowed = new Set<string>(IMPORT_ALLOWED_FIELDS);
    const data = validRows
      .map((raw) => {
        const i = Object.fromEntries(Object.entries(raw).filter(([k]) => allowed.has(k))) as LeadInput;
        i.nome = i.nome ?? "";
        if (!normalizeInstagram(i.instagram)) return null; // username é obrigatório em cada linha
        try {
          return inputToCreate(i, origem);
        } catch {
          return null;
        }
      })
      .filter((x): x is Prisma.LeadCreateManyInput => !!x);
    const r = await dualWrite((db) => db.lead.createMany({ data, skipDuplicates: true }));
    return {
      success: true,
      created: r.count,
      skipped: inputs.length - r.count - invalidRows.length,
      invalid: invalidRows.length,
      invalidRows: invalidRows.slice(0, 5),
    };
  } catch (e) {
    return { success: false, created: 0, skipped: 0, message: e instanceof Error ? e.message : String(e) };
  }
}
