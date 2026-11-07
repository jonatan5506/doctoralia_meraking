// Envia para a Neon os leads e médicos do banco local que ainda não existem lá,
// e atualiza os que foram alterados localmente. NÃO apaga nada na Neon.
//
// Uso:
//   npx tsx scripts/sync_local_to_neon.ts          -> só mostra o que seria feito
//   npx tsx scripts/sync_local_to_neon.ts --apply  -> grava na Neon
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const APPLY = process.argv.includes("--apply");
const BATCH = 500;

function make(url: string) {
  return new PrismaClient({ adapter: new PrismaPg(new Pool({ connectionString: url })) });
}

async function main() {
  const neonUrl = process.env.DATABASE_URL;
  const localUrl = process.env.LOCAL_DATABASE_URL;
  if (!neonUrl || !localUrl) throw new Error("Defina DATABASE_URL e LOCAL_DATABASE_URL no .env");

  const neon = make(neonUrl);
  const local = make(localUrl);
  console.log(APPLY ? "MODO: gravando na Neon" : "MODO: simulação (use --apply para gravar)");

  try {
    // ---------- LEADS ----------
    const localLeads = await local.lead.findMany();
    const neonLeads = await neon.lead.findMany();
    const neonById = new Map(neonLeads.map((l) => [l.id, l]));
    const neonByExt = new Map(neonLeads.filter((l) => l.externalId).map((l) => [l.externalId!, l]));

    const toInsert: typeof localLeads = [];
    const toUpdate: typeof localLeads = [];
    let conflicts = 0;

    for (const l of localLeads) {
      const sameId = neonById.get(l.id);
      if (sameId) {
        if (l.updatedAt > sameId.updatedAt) toUpdate.push(l);
        continue;
      }
      // Mesmo externalId com outro id na Neon: não insere para não quebrar a chave única.
      if (l.externalId && neonByExt.has(l.externalId)) {
        conflicts++;
        continue;
      }
      toInsert.push(l);
    }

    console.log(`Leads: local=${localLeads.length} neon=${neonLeads.length} -> inserir=${toInsert.length} atualizar=${toUpdate.length} conflitos=${conflicts}`);

    if (APPLY) {
      for (let i = 0; i < toInsert.length; i += BATCH) {
        await neon.lead.createMany({ data: toInsert.slice(i, i + BATCH), skipDuplicates: true });
      }
      for (const l of toUpdate) {
        const { id, createdAt: _c, ...data } = l;
        await neon.lead.update({ where: { id }, data });
      }
    }

    // ---------- MÉDICOS ----------
    const localDocs = await local.doctor.findMany();
    const neonDocs = await neon.doctor.findMany();
    const docById = new Map(neonDocs.map((d) => [d.id, d]));
    const docByUrl = new Map(neonDocs.filter((d) => d.profileUrl).map((d) => [d.profileUrl!, d]));

    const docInsert: typeof localDocs = [];
    const docUpdate: typeof localDocs = [];
    let docConflicts = 0;

    for (const d of localDocs) {
      const sameId = docById.get(d.id);
      if (sameId) {
        // Médicos não têm updatedAt: atualiza só se algum campo for diferente.
        if (JSON.stringify({ ...d, createdAt: null }) !== JSON.stringify({ ...sameId, createdAt: null })) docUpdate.push(d);
        continue;
      }
      if (d.profileUrl && docByUrl.has(d.profileUrl)) {
        docConflicts++;
        continue;
      }
      docInsert.push(d);
    }

    console.log(`Médicos: local=${localDocs.length} neon=${neonDocs.length} -> inserir=${docInsert.length} atualizar=${docUpdate.length} conflitos=${docConflicts}`);

    if (APPLY) {
      for (let i = 0; i < docInsert.length; i += BATCH) {
        await neon.doctor.createMany({ data: docInsert.slice(i, i + BATCH), skipDuplicates: true });
      }
      for (const d of docUpdate) {
        const { id, createdAt: _c, ...data } = d;
        await neon.doctor.update({ where: { id }, data });
      }
    }

    console.log(APPLY ? "Concluído." : "Nada foi gravado. Rode com --apply para gravar.");
  } finally {
    await Promise.all([neon.$disconnect(), local.$disconnect()]);
  }
}

main().catch((e) => {
  console.error("Falhou:", e instanceof Error ? e.message : e);
  process.exit(1);
});
