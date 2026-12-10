"use server";

import { prisma } from "@/lib/prisma";
import { DEFAULT_LEAD_PAGE_SIZE, isLeadPageSize } from "@/lib/leads";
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
  normalizePhone,
} from "@/lib/leads";

const EXPORT_LIMIT = 50000;

/** Esta tela mostra apenas os médicos coletados do Doctoralia. */
const ORIGEM_MEDICOS = "doctoralia" as const;
const SOMENTE_MEDICOS = { origem: ORIGEM_MEDICOS } as const;

function clean(v: string | null | undefined): string | null {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t ? t : null;
}

function buildWhere(f: LeadFilters): Prisma.LeadWhereInput {
  const AND: Prisma.LeadWhereInput[] = [SOMENTE_MEDICOS];
  const ci = Prisma.QueryMode.insensitive;

  if (f.ids && f.ids.length) AND.push({ id: { in: f.ids } });

  const q = f.q?.trim();
  if (q) {
    const digits = q.replace(/\D/g, "");
    const OR: Prisma.LeadWhereInput[] = [
      { nome: { contains: q, mode: ci } },
      { registro: { contains: q, mode: ci } },
    ];
    if (digits.length >= 4) {
      OR.push({ whatsapp: { contains: digits } }, { telefone: { contains: digits } });
    }
    AND.push({ OR });
  }

  if (f.especialidades?.length) AND.push({ subnicho: { in: f.especialidades } });
  if (f.uf) AND.push({ uf: f.uf });
  if (f.cidade?.trim()) AND.push({ cidade: { contains: f.cidade.trim(), mode: ci } });
  if (f.temWhatsapp) AND.push({ whatsapp: { not: null } }, { NOT: { whatsapp: "" } });
  if (f.criadoDe) AND.push({ createdAt: { gte: new Date(`${f.criadoDe}T00:00:00-03:00`) } });
  if (f.criadoAte) AND.push({ createdAt: { lte: new Date(`${f.criadoAte}T23:59:59.999-03:00`) } });

  return { AND };
}

function orderBy(sort: LeadSort | undefined): Prisma.LeadOrderByWithRelationInput[] {
  switch (sort) {
    case "antigos":
      return [{ createdAt: "asc" }, { id: "asc" }];
    case "nome":
      return [{ nome: "asc" }, { id: "asc" }];
    default:
      return [{ createdAt: "desc" }, { id: "asc" }];
  }
}

type LeadModel = Prisma.LeadGetPayload<object>;

// Colunas usadas na tabela. Campos longos (bio, observações etc.) só vêm ao abrir o registro.
const LIST_SELECT = {
  id: true, nome: true, whatsapp: true, telefone: true, email: true,
  nicho: true, subnicho: true, cidade: true, uf: true, tags: true,
  fotoUrl: true, registro: true, genero: true, tipoEntidade: true,
  status: true, responsavel: true, origem: true, createdAt: true, updatedAt: true,
} as const;
type ListLead = Prisma.LeadGetPayload<{ select: typeof LIST_SELECT }>;

function toListRow(l: ListLead): LeadRow {
  return {
    ...l,
    perfilUrl: null,
    site: null,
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
  const [rows, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      select: LIST_SELECT,
      orderBy: orderBy(sort),
      skip: (Math.max(page, 1) - 1) * size,
      take: size,
    }),
    prisma.lead.count({ where }),
  ]);
  return { rows: rows.map(toListRow), total };
}

/** Registro completo, para o painel de edição. */
export async function getLeadFull(id: string): Promise<LeadRow | null> {
  const l = await prisma.lead.findFirst({ where: { id, ...SOMENTE_MEDICOS } });
  return l ? toRow(l) : null;
}

export interface LeadFilterOptions {
  nichos: string[];
  especialidades: string[];
  ufs: string[];
  tags: string[];
  responsaveis: string[];
  total: number;
}

export async function getLeadFilterOptions(): Promise<LeadFilterOptions> {
  const [nichos, especialidades, ufs, resp, tagRows, total] = await Promise.all([
    prisma.lead.findMany({ where: { ...SOMENTE_MEDICOS, nicho: { not: null } }, distinct: ["nicho"], select: { nicho: true } }),
    prisma.lead.findMany({ where: { ...SOMENTE_MEDICOS, subnicho: { not: null } }, distinct: ["subnicho"], select: { subnicho: true } }),
    prisma.lead.findMany({ where: { ...SOMENTE_MEDICOS, uf: { not: null } }, distinct: ["uf"], select: { uf: true } }),
    prisma.lead.findMany({ where: { ...SOMENTE_MEDICOS, responsavel: { not: null } }, distinct: ["responsavel"], select: { responsavel: true } }),
    prisma.$queryRaw<{ tag: string }[]>`SELECT DISTINCT unnest("tags") AS tag FROM "Lead" WHERE "origem" = ${ORIGEM_MEDICOS} ORDER BY 1 LIMIT 1000`,
    prisma.lead.count({ where: SOMENTE_MEDICOS }),
  ]);
  const sorted = (a: (string | null)[]) =>
    Array.from(new Set(a.filter((x): x is string => !!x))).sort((x, y) => x.localeCompare(y, "pt-BR"));
  return {
    nichos: sorted(nichos.map((n) => n.nicho)),
    especialidades: sorted(especialidades.map((e) => e.subnicho)),
    ufs: sorted(ufs.map((u) => u.uf)),
    responsaveis: sorted(resp.map((r) => r.responsavel)),
    tags: sorted(tagRows.map((t) => t.tag)),
    total,
  };
}

/** Municípios da UF (lista oficial) + cidades já cadastradas nos médicos. */
export async function getCitiesForUf(uf: string): Promise<string[]> {
  if (!uf) return [];
  const official = (municipiosData as { municipio: string; estado: string }[])
    .filter((m) => m.estado === uf)
    .map((m) => m.municipio);
  const rows = await prisma.lead.findMany({
    where: { ...SOMENTE_MEDICOS, uf, cidade: { not: null } },
    distinct: ["cidade"],
    select: { cidade: true },
  });
  return Array.from(new Set([...official, ...rows.map((r) => r.cidade!)])).sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );
}

/** Todos os registros do filtro (sem paginação) para exportação. */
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
    "telefone", "email", "nicho", "subnicho", "cidade", "perfilUrl",
    "site", "registro", "responsavel", "observacoes",
  ] as const;
  for (const k of textFields) {
    if (k in patch) data[k] = clean(patch[k] as string | null);
  }
  if ("nome" in patch) {
    const n = clean(patch.nome);
    if (!n) throw new Error("O nome não pode ficar vazio.");
    data.nome = n;
  }
  if ("whatsapp" in patch) data.whatsapp = normalizePhone(patch.whatsapp);
  if ("uf" in patch) data.uf = clean(patch.uf)?.toUpperCase().slice(0, 2) ?? null;
  if ("tags" in patch) {
    data.tags = Array.from(new Set((patch.tags ?? []).map((t) => t.trim()).filter(Boolean)));
  }
  if ("status" in patch) {
    if (!LEAD_STATUSES.some((s) => s.value === patch.status)) throw new Error("Status inválido.");
    data.status = patch.status;
  }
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
    const lead = await prisma.lead.update({
      where: { id, ...SOMENTE_MEDICOS },
      data: sanitizePatch(patch),
    });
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
    const where: Prisma.LeadWhereInput = { id: { in: ids }, ...SOMENTE_MEDICOS };
    if (action.type === "status") {
      const r = await prisma.lead.updateMany({
        where,
        data: sanitizePatch({ status: action.status }) as Prisma.LeadUpdateManyMutationInput,
      });
      return { success: true, count: r.count };
    }
    if (action.type === "responsavel") {
      const r = await prisma.lead.updateMany({ where, data: { responsavel: clean(action.responsavel) } });
      return { success: true, count: r.count };
    }
    const tag = action.tag.trim();
    if (!tag) return { success: false, count: 0, message: "Tag vazia." };
    if (action.type === "addTag") {
      const n = await prisma.$executeRaw`
        UPDATE "Lead" SET "tags" = array_append("tags", ${tag}), "updatedAt" = now()
        WHERE "id" = ANY(${ids}::text[]) AND "origem" = ${ORIGEM_MEDICOS} AND NOT (${tag} = ANY("tags"))`;
      return { success: true, count: n };
    }
    const n = await prisma.$executeRaw`
      UPDATE "Lead" SET "tags" = array_remove("tags", ${tag}), "updatedAt" = now()
      WHERE "id" = ANY(${ids}::text[]) AND "origem" = ${ORIGEM_MEDICOS}`;
    return { success: true, count: n };
  } catch (e) {
    return { success: false, count: 0, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function deleteLeads(ids: string[]): Promise<{ success: boolean; count: number; message?: string }> {
  try {
    const r = await prisma.lead.deleteMany({ where: { id: { in: ids }, ...SOMENTE_MEDICOS } });
    return { success: true, count: r.count };
  } catch (e) {
    return { success: false, count: 0, message: e instanceof Error ? e.message : String(e) };
  }
}
