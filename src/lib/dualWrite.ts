import type { PrismaClient } from "@prisma/client";
import { prisma, prismaLocal } from "./prisma";

/**
 * Executa a mesma gravação na Neon (principal) e no banco local (espelho).
 *
 * - Neon ok: grava também no local; falha no local só gera aviso no log.
 * - Neon falhou: grava só no local. Se o local também falhar, lança o erro da Neon.
 * - Sem LOCAL_DATABASE_URL: comporta-se como antes, só com a Neon.
 *
 * A operação precisa ser repetível com os mesmos dados: gere os ids antes
 * (crypto.randomUUID) para que os dois bancos recebam o mesmo registro.
 */
export async function dualWrite<T>(op: (db: PrismaClient) => Promise<T>): Promise<T> {
  let neonFailed = false;
  let neonError: unknown = null;
  let neonResult: T | undefined;

  try {
    neonResult = await op(prisma);
  } catch (e) {
    neonFailed = true;
    neonError = e;
  }

  if (!prismaLocal) {
    if (neonFailed) throw neonError;
    return neonResult as T;
  }

  if (!neonFailed) {
    try {
      await op(prismaLocal);
    } catch (localErr) {
      console.error("[dualWrite] Gravado na Neon, mas falhou no banco local:", localErr);
    }
    return neonResult as T;
  }

  console.warn("[dualWrite] Neon indisponível; gravando só no banco local:", neonError);
  try {
    return await op(prismaLocal);
  } catch (localErr) {
    console.error("[dualWrite] Falhou nos dois bancos:", localErr);
    throw neonError;
  }
}

/** Leitura usada dentro de fluxos de escrita: tenta a Neon e, se estiver fora, o banco local. */
export async function readDb<T>(op: (db: PrismaClient) => Promise<T>): Promise<T> {
  try {
    return await op(prisma);
  } catch (e) {
    if (!prismaLocal) throw e;
    console.warn("[readDb] Neon indisponível; lendo do banco local:", e);
    return op(prismaLocal);
  }
}
