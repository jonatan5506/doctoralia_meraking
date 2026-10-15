// Migração da tabela Lead (rode ANTES do "npx prisma db push"):
//  1. renomeia a coluna "instagram" -> "username_instagram" (sem perder dados)
//  2. cria as colunas "genero" e "tipo_de_entidade"
//  3. preenche gênero/tipo dos leads do Doctoralia pelo nome ("Dra." -> feminino,
//     "Dr." -> masculino; clínica/hospital/... -> empresarial)
// Pode ser rodado mais de uma vez sem problema.
//
// Uso:  npx tsx scripts/migrate_leads_v2.ts
import { prisma } from "../src/lib/prisma";

async function columnExists(name: string) {
  const r = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'Lead' AND column_name = ${name}`;
  return r[0].n > 0;
}

async function main() {
  const t = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_name = 'Lead'`;
  if (t[0].n === 0) {
    console.log('Tabela "Lead" ainda não existe — rode só "npx prisma db push".');
    return;
  }

  if ((await columnExists("instagram")) && !(await columnExists("username_instagram"))) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "Lead" RENAME COLUMN "instagram" TO "username_instagram"`);
    console.log('Coluna "instagram" renomeada para "username_instagram".');
  }
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "genero" TEXT NOT NULL DEFAULT 'desconhecido'`
  );
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "tipo_de_entidade" TEXT NOT NULL DEFAULT 'pessoal'`
  );
  console.log('Colunas "genero" e "tipo_de_entidade" ok.');

  const fem = await prisma.$executeRawUnsafe(
    `UPDATE "Lead" SET "genero" = 'feminino' WHERE "origem" = 'doctoralia' AND "genero" = 'desconhecido' AND "nome" ~* '^\\s*dra\\M'`
  );
  const mas = await prisma.$executeRawUnsafe(
    `UPDATE "Lead" SET "genero" = 'masculino' WHERE "origem" = 'doctoralia' AND "genero" = 'desconhecido' AND "nome" ~* '^\\s*dr\\M'`
  );
  const emp = await prisma.$executeRawUnsafe(
    `UPDATE "Lead" SET "tipo_de_entidade" = 'empresarial'
     WHERE "origem" = 'doctoralia' AND "tipo_de_entidade" = 'pessoal'
       AND "nome" !~* '^\\s*dra?\\M'
       AND "nome" ~* '\\m(cl[ií]nica|hospital|policl[ií]nica|consult[oó]rio|centro|instituto|laborat[oó]rio|ltda|eireli|associa[cç][aã]o|grupo|espa[cç]o|studio|est[uú]dio)\\M'`
  );
  console.log(`Leads do Doctoralia: ${fem} feminino, ${mas} masculino, ${emp} empresarial.`);
  console.log('Pronto. Agora rode: npx prisma db push && npx prisma generate');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
