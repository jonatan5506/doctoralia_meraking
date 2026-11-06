import { z } from "zod";
import { LEAD_ORIGINS, normalizeInstagram } from "./leads";

/** Limites da importação. */
export const IMPORT_MAX_TOTAL_ROWS = 50_000; // total de linhas por arquivo
export const IMPORT_MAX_ROWS = 2000; // máximo por chamada ao servidor (o diálogo envia em lotes menores)
export const IMPORT_MAX_FILE_BYTES = 50 * 1024 * 1024;

export function isImportOrigem(value: string): boolean {
  return LEAD_ORIGINS.some((o) => o.value === value);
}

/**
 * Aceita só http/https. Sem protocolo, assume https (ex.: "drmarcioleal.com.br").
 * Bloqueia javascript:, data: e similares, porque o valor vira um link na tela.
 */
export function toHttpUrl(raw: string): string | null {
  const v = raw.trim();
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

const handleSchema = z
  .string()
  .trim()
  .max(200)
  .refine((v) => /^[A-Za-z0-9._]{1,30}$/.test(normalizeInstagram(v) ?? ""), "usuário do Instagram inválido");

const phoneSchema = z.string().trim().regex(/^\d{8,15}$/, "telefone inválido (somente dígitos, 8 a 15)");

const urlSchema = z
  .string()
  .trim()
  .max(500)
  .transform((v, ctx) => {
    const url = toHttpUrl(v);
    if (!url) {
      ctx.addIssue({ code: "custom", message: "site inválido (use http:// ou https://)" });
      return z.NEVER;
    }
    return url;
  });

/** Uma linha da planilha, já convertida para os campos do banco. Campos extras são descartados. */
export const importRowSchema = z.object({
  nome: z.string().trim().max(200).optional(),
  instagram: handleSchema.optional(),
  email: z.email("e-mail inválido").max(254).optional(),
  bio: z.string().trim().max(1000).optional(),
  site: urlSchema.optional(),
  telefone: phoneSchema.optional(),
  whatsapp: phoneSchema.optional(),
  seguidores: z.number().int().min(0).max(1_000_000_000).nullish(),
  genero: z.enum(["feminino", "masculino", "desconhecido"]).optional(),
  tipoEntidade: z.enum(["pessoal", "empresarial"]).optional(),
  nicho: z.string().trim().max(100).optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  origemPerfil: handleSchema.optional(),
});

export type ImportRow = z.infer<typeof importRowSchema>;

export function validateImportRow(input: unknown): { ok: true; data: ImportRow } | { ok: false; message: string } {
  const r = importRowSchema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const message = r.error.issues.map((i) => `${i.path.join(".") || "linha"}: ${i.message}`).join("; ");
  return { ok: false, message };
}
