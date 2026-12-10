// Tipos, constantes e utilitários de registros (médicos do Doctoralia)
// compartilhados entre servidor (server actions, scraper) e cliente (página /medicos e /).

export const LEAD_STATUSES = [
  { value: "novo", label: "Novo" },
  { value: "contatado", label: "Contatado" },
  { value: "negociando", label: "Negociando" },
  { value: "convertido", label: "Convertido" },
  { value: "perdido", label: "Perdido" },
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number]["value"];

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

/** Registro de médico exibido na tela (campos vindos do scraper e da edição manual). */
export interface LeadRow {
  id: string;
  nome: string;
  whatsapp: string | null;
  telefone: string | null;
  email: string | null;
  nicho: string | null;
  subnicho: string | null;
  cidade: string | null;
  uf: string | null;
  tags: string[];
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
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export type LeadSort = "recentes" | "antigos" | "nome";

/** Tamanhos de página que o usuário pode escolher na lista. */
export const LEAD_PAGE_SIZES = [50, 100, 300, 500, 1000] as const;
export const DEFAULT_LEAD_PAGE_SIZE = 50;
export function isLeadPageSize(n: unknown): n is (typeof LEAD_PAGE_SIZES)[number] {
  return typeof n === "number" && (LEAD_PAGE_SIZES as readonly number[]).includes(n);
}

export interface LeadFilters {
  q?: string;
  especialidades?: string[]; // valores de subnicho (especialidade do médico)
  uf?: string;
  cidade?: string;
  temWhatsapp?: boolean;
  criadoDe?: string; // yyyy-mm-dd
  criadoAte?: string; // yyyy-mm-dd
  ids?: string[]; // restringe a registros específicos (ex.: exportar selecionados)
}

/** Campos que a equipe pode editar pela página. */
export type LeadEditable = Partial<
  Pick<
    LeadRow,
    | "nome" | "whatsapp" | "telefone" | "email" | "nicho" | "subnicho"
    | "cidade" | "uf" | "tags" | "perfilUrl" | "site" | "registro"
    | "status" | "responsavel" | "observacoes" | "genero" | "tipoEntidade"
  >
>;

/** Colunas usadas na exportação (ordem = ordem no arquivo). */
export const EXPORT_COLUMNS: { key: keyof LeadRow; label: string; pdf?: boolean }[] = [
  { key: "nome", label: "Nome", pdf: true },
  { key: "registro", label: "Registro (CRM)", pdf: true },
  { key: "whatsapp", label: "WhatsApp", pdf: true },
  { key: "telefone", label: "Telefone" },
  { key: "nicho", label: "Nicho", pdf: true },
  { key: "subnicho", label: "Especialidade", pdf: true },
  { key: "genero", label: "Gênero" },
  { key: "tipoEntidade", label: "Tipo de entidade" },
  { key: "cidade", label: "Cidade", pdf: true },
  { key: "uf", label: "UF", pdf: true },
  { key: "tags", label: "Tags" },
  { key: "status", label: "Status", pdf: true },
  { key: "responsavel", label: "Responsável", pdf: true },
  { key: "perfilUrl", label: "Perfil" },
  { key: "observacoes", label: "Observações" },
  { key: "createdAt", label: "Criado em" },
];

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

/** Converte um registro da tabela Doctor (scraper) em dados de Lead (espelho da tela). */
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
