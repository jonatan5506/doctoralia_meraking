// Tipos, constantes e utilitários de leads compartilhados entre
// servidor (server actions, scraper, scripts) e cliente (página "/").

export const LEAD_STATUSES = [
  { value: "novo", label: "Novo" },
  { value: "contatado", label: "Contatado" },
  { value: "negociando", label: "Negociando" },
  { value: "convertido", label: "Convertido" },
  { value: "perdido", label: "Perdido" },
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number]["value"];

export const LEAD_ORIGINS = [
  { value: "instagram", label: "Instagram" },
  { value: "doctoralia", label: "Doctoralia" },
  // { value: "importacao", label: "Importação" }, // removido temporariamente
  { value: "manual", label: "Manual" },
] as const;

export const LEAD_GENDERS = [
  { value: "feminino", label: "Feminino" },
  { value: "masculino", label: "Masculino" },
  { value: "desconhecido", label: "Desconhecido" },
] as const;

export const LEAD_ENTITY_TYPES = [
  { value: "pessoal", label: "Pessoal" },
  { value: "empresarial", label: "Empresarial" },
] as const;

export const BR_STATES = [
  { uf: "AC", nome: "Acre" }, { uf: "AL", nome: "Alagoas" }, { uf: "AP", nome: "Amapá" },
  { uf: "AM", nome: "Amazonas" }, { uf: "BA", nome: "Bahia" }, { uf: "CE", nome: "Ceará" },
  { uf: "DF", nome: "Distrito Federal" }, { uf: "ES", nome: "Espírito Santo" }, { uf: "GO", nome: "Goiás" },
  { uf: "MA", nome: "Maranhão" }, { uf: "MT", nome: "Mato Grosso" }, { uf: "MS", nome: "Mato Grosso do Sul" },
  { uf: "MG", nome: "Minas Gerais" }, { uf: "PA", nome: "Pará" }, { uf: "PB", nome: "Paraíba" },
  { uf: "PR", nome: "Paraná" }, { uf: "PE", nome: "Pernambuco" }, { uf: "PI", nome: "Piauí" },
  { uf: "RJ", nome: "Rio de Janeiro" }, { uf: "RN", nome: "Rio Grande do Norte" }, { uf: "RS", nome: "Rio Grande do Sul" },
  { uf: "RO", nome: "Rondônia" }, { uf: "RR", nome: "Roraima" }, { uf: "SC", nome: "Santa Catarina" },
  { uf: "SP", nome: "São Paulo" }, { uf: "SE", nome: "Sergipe" }, { uf: "TO", nome: "Tocantins" },
] as const;

export function genderLabel(value: string): string {
  return LEAD_GENDERS.find((g) => g.value === value)?.label ?? value;
}

export function entityTypeLabel(value: string): string {
  return LEAD_ENTITY_TYPES.find((t) => t.value === value)?.label ?? value;
}

export function statusLabel(value: string): string {
  return LEAD_STATUSES.find((s) => s.value === value)?.label ?? value;
}

export function originLabel(value: string): string {
  if (value === "importacao") return "Importação";
  return LEAD_ORIGINS.find((o) => o.value === value)?.label ?? value;
}

export interface LeadRow {
  id: string;
  nome: string;
  instagram: string | null;
  whatsapp: string | null;
  telefone: string | null;
  email: string | null;
  nicho: string | null;
  subnicho: string | null;
  cidade: string | null;
  uf: string | null;
  tags: string[];
  seguidores: number | null;
  bio: string | null;
  perfilUrl: string | null;
  site: string | null;
  fotoUrl: string | null;
  registro: string | null;
  genero: string;
  tipoEntidade: string;
  status: string;
  responsavel: string | null;
  observacoes: string | null;
  origem: string;
  origemPerfil: string | null;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export type LeadSort = "recentes" | "antigos" | "nome" | "seguidores";

/** Tamanhos de página que o usuário pode escolher na Central de Leads. */
export const LEAD_PAGE_SIZES = [50, 100, 300, 500, 1000] as const;
export const DEFAULT_LEAD_PAGE_SIZE = 50;
export function isLeadPageSize(n: unknown): n is (typeof LEAD_PAGE_SIZES)[number] {
  return typeof n === "number" && (LEAD_PAGE_SIZES as readonly number[]).includes(n);
}

export interface LeadFilters {
  q?: string;
  status?: string[];
  origem?: string[];
  origemPerfil?: string[]; // conta do Instagram de origem (sem "@")
  nicho?: string[];
  subnicho?: string;
  uf?: string;
  cidade?: string;
  tags?: string[];
  responsavel?: string; // "__none__" = sem responsável
  genero?: string[];
  tipoEntidade?: string[];
  temWhatsapp?: boolean;
  temEmail?: boolean;
  temInstagram?: boolean;
  seguidoresMin?: number;
  seguidoresMax?: number;
  criadoDe?: string; // yyyy-mm-dd
  criadoAte?: string; // yyyy-mm-dd
  ids?: string[]; // restringe a leads específicos (ex.: exportar selecionados)
}

/** Campos que a equipe pode editar pela página. */
export type LeadEditable = Partial<
  Pick<
    LeadRow,
    | "nome" | "instagram" | "whatsapp" | "telefone" | "email" | "nicho" | "subnicho"
    | "cidade" | "uf" | "tags" | "seguidores" | "bio" | "perfilUrl" | "site"
    | "registro" | "status" | "responsavel" | "observacoes" | "origem" | "genero" | "tipoEntidade"
    | "origemPerfil"
  >
>;

/** Colunas usadas na exportação (ordem = ordem no arquivo). */
export const EXPORT_COLUMNS: { key: keyof LeadRow; label: string; pdf?: boolean }[] = [
  { key: "nome", label: "Nome", pdf: true },
  { key: "instagram", label: "Username Instagram", pdf: true },
  { key: "whatsapp", label: "WhatsApp", pdf: true },
  { key: "telefone", label: "Telefone" },
  { key: "email", label: "E-mail", pdf: true },
  { key: "nicho", label: "Nicho", pdf: true },
  { key: "subnicho", label: "Subnicho" },
  { key: "genero", label: "Gênero" },
  { key: "tipoEntidade", label: "Tipo de entidade" },
  { key: "cidade", label: "Cidade", pdf: true },
  { key: "uf", label: "UF", pdf: true },
  { key: "tags", label: "Tags" },
  { key: "seguidores", label: "Seguidores" },
  { key: "status", label: "Status", pdf: true },
  { key: "responsavel", label: "Responsável", pdf: true },
  { key: "origem", label: "Origem" },
  { key: "registro", label: "Registro" },
  { key: "perfilUrl", label: "Perfil" },
  { key: "site", label: "Site" },
  { key: "bio", label: "Bio" },
  { key: "observacoes", label: "Observações" },
  { key: "createdAt", label: "Criado em" },
];

export function normalizeInstagram(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let v = raw.trim();
  const m = v.match(/instagram\.com\/([^/?#\s]+)/i);
  if (m) v = m[1];
  v = v.replace(/^@+/, "").trim().toLowerCase();
  return v || null;
}

/** Converte valores de gênero de planilhas (male/female/M/F/masculino…) para o padrão do banco. */
export function normalizeGender(raw: string | null | undefined): "masculino" | "feminino" | "desconhecido" {
  const g = (raw ?? "").trim().toLowerCase();
  if (!g) return "desconhecido";
  if (/^(f|female|woman|mulher|fem)/.test(g)) return "feminino";
  if (/^(m|male|man|homem|masc)/.test(g)) return "masculino";
  return "desconhecido";
}

/** entity_type → pessoal | empresarial (business/company/brand/empresa/pj → empresarial). */
export function normalizeEntityType(raw: string | null | undefined): "pessoal" | "empresarial" {
  const t = (raw ?? "").trim().toLowerCase();
  return /(business|company|brand|empres|comerc|corporat|organi|^pj$|creator_business)/.test(t) ? "empresarial" : "pessoal";
}

// ---------------------------------------------------------------------------
// Layout da planilha de importação (Instagram). As colunas do arquivo são
// conferidas ANTES de enviar: coluna fora desta lista bloqueia a importação.
// ---------------------------------------------------------------------------

/** Coluna do arquivo → campo do banco. */
export const IMPORT_COLUMNS = [
  { header: "username", field: "instagram", dbColumn: "username_instagram", required: true },
  { header: "first_name", field: "nome", dbColumn: "nome" },
  { header: "full_name", field: "nomeCompleto", dbColumn: "nome (se first_name estiver vazio)" },
  { header: "email", field: "email", dbColumn: "email" },
  { header: "biography", field: "bio", dbColumn: "bio" },
  { header: "website", field: "site", dbColumn: "site" },
  { header: "phone_number", field: "phone", dbColumn: "telefone / whatsapp" },
  { header: "phone_extension", field: "phoneExt", dbColumn: "telefone / whatsapp (DDI)" },
  { header: "followers", field: "seguidores", dbColumn: "seguidores" },
  { header: "gender", field: "genero", dbColumn: "genero" },
  { header: "entity_type", field: "tipoEntidade", dbColumn: "tipo_de_entidade" },
  { header: "niche", field: "nicho", dbColumn: "nicho" },
] as const;

/** Colunas aceitas no arquivo mas que NÃO vão para o banco. */
export const IMPORT_IGNORED_COLUMNS = ["b2b_b2c", "country", "language"] as const;

/** Campos que o servidor aceita receber numa importação (o resto é descartado). */
export const IMPORT_ALLOWED_FIELDS = [
  "nome", "instagram", "email", "bio", "site", "telefone", "whatsapp", "seguidores", "genero", "tipoEntidade", "nicho", "tags", "origemPerfil",
] as const;

export type ImportColumnCheck = {
  index: number;
  header: string;
  status: "mapeada" | "ignorada" | "desconhecida" | "duplicada";
  field?: string;
  dbColumn?: string;
};

export interface ImportHeaderValidation {
  ok: boolean;
  columns: ImportColumnCheck[];
  unknown: string[];
  duplicated: string[];
  missingRequired: string[];
  missingOptional: string[];
}

const normHeader = (h: string) => h.replace(/^\uFEFF/, "").trim().toLowerCase();

export function validateImportHeaders(headers: string[]): ImportHeaderValidation {
  const seen = new Set<string>();
  const columns: ImportColumnCheck[] = headers.map((raw, index) => {
    const h = normHeader(raw);
    if (seen.has(h)) return { index, header: raw, status: "duplicada" };
    seen.add(h);
    const known = IMPORT_COLUMNS.find((c) => c.header === h);
    if (known) return { index, header: raw, status: "mapeada", field: known.field, dbColumn: known.dbColumn };
    if ((IMPORT_IGNORED_COLUMNS as readonly string[]).includes(h)) return { index, header: raw, status: "ignorada" };
    return { index, header: raw || `(coluna ${index + 1} sem nome)`, status: "desconhecida" };
  });
  const unknown = columns.filter((c) => c.status === "desconhecida").map((c) => c.header);
  const duplicated = columns.filter((c) => c.status === "duplicada").map((c) => c.header);
  const present = new Set(columns.filter((c) => c.status === "mapeada").map((c) => normHeader(c.header)));
  const missingRequired = IMPORT_COLUMNS.filter((c) => "required" in c && c.required && !present.has(c.header)).map((c) => c.header);
  const missingOptional = IMPORT_COLUMNS.filter((c) => !("required" in c && c.required) && !present.has(c.header)).map((c) => c.header);
  return {
    ok: unknown.length === 0 && duplicated.length === 0 && missingRequired.length === 0,
    columns,
    unknown,
    duplicated,
    missingRequired,
    missingOptional,
  };
}

/** Pode importar? Coluna desconhecida só bloqueia se `ignoreUnknown` for falso. */
export function isImportAllowed(v: ImportHeaderValidation, ignoreUnknown: boolean): boolean {
  return v.duplicated.length === 0 && v.missingRequired.length === 0 && (ignoreUnknown || v.unknown.length === 0);
}

/** Junta phone_extension (DDI, ex.: 55) + phone_number. */
export function joinPhone(number: string | null | undefined, ext: string | null | undefined): string | null {
  const n = String(number ?? "").replace(/\D/g, "");
  if (!n) return null;
  const e = String(ext ?? "").replace(/\D/g, "");
  if (e && !n.startsWith(e)) return e + n;
  return n;
}

/** Celular brasileiro (55 + DDD + 9 dígitos começando com 9)? */
export function isBrazilianMobile(d: string): boolean {
  return /^55\d{2}9\d{8}$/.test(d);
}

/** Normaliza telefone/WhatsApp brasileiro para 55DDDNNNNNNNN (ou null). */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = String(raw).replace(/\D/g, "");
  if (!d || /^S\/?N$/i.test(String(raw).trim())) return null;
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) return d;
  if (d.length === 10 || d.length === 11) return "55" + d;
  return d.length >= 8 ? d : null;
}

const COMPANY_WORDS = /\b(cl[ií]nica|hospital|policl[ií]nica|consult[oó]rio|centro|instituto|laborat[oó]rio|ltda|s\/?a|me|eireli|associa[cç][aã]o|grupo|espa[cç]o|studio|est[uú]dio)\b/i;

/** Gênero pelo pronome de tratamento: "Dra." → feminino, "Dr." → masculino. */
export function inferGender(nome: string): "masculino" | "feminino" | "desconhecido" {
  const n = nome.trim();
  if (/^dra\b\.?/i.test(n)) return "feminino";
  if (/^dr\b\.?/i.test(n)) return "masculino";
  return "desconhecido";
}

/** Empresarial quando o nome parece de empresa (clínica, hospital, ltda…). */
export function inferEntityType(nome: string): "pessoal" | "empresarial" {
  return COMPANY_WORDS.test(nome) && !/^dra?\b/i.test(nome.trim()) ? "empresarial" : "pessoal";
}

/** Converte um registro da tabela Doctor (scraper) em dados de Lead. */
export function doctorToLeadData(doc: {
  id: string;
  nome: string;
  slugFoto: string;
  numeroDoConselho: string;
  especialidade: string;
  convenios: string;
  whatsapp: string;
  municipio: string;
  uf: string;
  profileUrl?: string | null;
}) {
  const wa = doc.whatsapp && doc.whatsapp !== "S/N" ? doc.whatsapp : null;
  return {
    externalId: `doctor:${doc.id}`,
    nome: doc.nome,
    whatsapp: wa,
    telefone: wa,
    nicho: "Saúde",
    subnicho: doc.especialidade || null,
    cidade: doc.municipio && doc.municipio !== "Não especificado" ? doc.municipio : null,
    uf: doc.uf && doc.uf !== "UF" ? doc.uf : null,
    fotoUrl: doc.slugFoto && doc.slugFoto !== "default.jpg" ? `/doctors/${doc.slugFoto}` : null,
    registro: doc.numeroDoConselho && doc.numeroDoConselho !== "S/N" ? doc.numeroDoConselho : null,
    perfilUrl: doc.profileUrl ?? null,
    origem: "doctoralia",
    genero: inferGender(doc.nome),
    tipoEntidade: inferEntityType(doc.nome),
  };
}
