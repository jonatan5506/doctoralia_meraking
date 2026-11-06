// Copia os médicos da tabela Doctor (scraper) para a tabela Lead.
// Seguro para rodar várias vezes: leads já existentes não são duplicados
// nem têm status/tags/observações alterados.
//
// Uso:  npx tsx scripts/sync_doctors_to_leads.ts
import { prisma, prismaLocal } from "../src/lib/prisma";
import { doctorToLeadData } from "../src/lib/leads";
import { dualWrite } from "../src/lib/dualWrite";
import { randomUUID } from "crypto";

async function main() {
  const BATCH = 1000;
  let cursor: string | undefined;
  let total = 0;
  let created = 0;
  for (;;) {
    const doctors = await prisma.doctor.findMany({
      take: BATCH,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: "asc" },
    });
    if (doctors.length === 0) break;
    const rows = doctors.map((d) => ({ id: randomUUID(), ...doctorToLeadData(d), createdAt: d.createdAt }));
    const res = await dualWrite((db) => db.lead.createMany({ data: rows, skipDuplicates: true }));
    total += doctors.length;
    created += res.count;
    cursor = doctors[doctors.length - 1].id;
    console.log(`Processados ${total} médicos (${created} leads novos)`);
  }
  console.log(`Concluído: ${created} leads criados a partir de ${total} médicos.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => Promise.all([prisma.$disconnect(), prismaLocal?.$disconnect()]));
