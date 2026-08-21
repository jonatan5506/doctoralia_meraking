import { prisma } from "../src/lib/prisma";
import * as fs from "fs";
import * as path from "path";

interface SQLiteDoctor {
  id: string;
  nome: string;
  slugFoto: string;
  numeroDoConselho: string;
  especialidade: string;
  convenios: string;
  whatsapp: string;
  logradouro: string;
  municipio: string;
  uf: string;
  latitude: number | string;
  longitude: number | string;
  contratoAceito: boolean | number | string;
  createdAt?: string;
}

async function main() {
  const jsonPath = path.join(process.cwd(), "scratch", "doctors_dump.json");
  if (!fs.existsSync(jsonPath)) {
    console.error("Dump file not found at:", jsonPath);
    return;
  }

  console.log("Reading data from dump file...");
  const rawData = fs.readFileSync(jsonPath, "utf-8");
  const doctors = JSON.parse(rawData);
  console.log(`Loaded ${doctors.length} records.`);

  // Transform database types if needed.
  // SQLite might store boolean as 0/1 or ISO datetime string.
  // Prisma will normalize them, but we should make sure we parse properly.
  const records = doctors.map((doc: SQLiteDoctor) => {
    return {
      id: doc.id,
      nome: doc.nome,
      slugFoto: doc.slugFoto,
      numeroDoConselho: doc.numeroDoConselho,
      especialidade: doc.especialidade,
      convenios: doc.convenios,
      whatsapp: doc.whatsapp,
      logradouro: doc.logradouro,
      municipio: doc.municipio,
      uf: doc.uf,
      latitude: typeof doc.latitude === "string" ? parseFloat(doc.latitude) : doc.latitude,
      longitude: typeof doc.longitude === "string" ? parseFloat(doc.longitude) : doc.longitude,
      contratoAceito: doc.contratoAceito === 1 || doc.contratoAceito === true || doc.contratoAceito === 'true',
      createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
    };
  });

  console.log("Inserting records into PostgreSQL (Neon)...");
  
  // We'll chunk the insertions to be safe with database limits (e.g. 500 at a time)
  const chunkSize = 500;
  let insertedCount = 0;

  for (let i = 0; i < records.length; i += chunkSize) {
    const chunk = records.slice(i, i + chunkSize);
    try {
      const result = await prisma.doctor.createMany({
        data: chunk,
        skipDuplicates: true, // skip if the ID already exists
      });
      insertedCount += result.count;
      console.log(`Inserted chunk ${i / chunkSize + 1}: ${result.count} records. Total inserted so far: ${insertedCount}`);
    } catch (error) {
      console.error(`Error inserting chunk starting at index ${i}:`, error);
    }
  }

  console.log(`Migration completed successfully! Total inserted/merged: ${insertedCount} / ${records.length}`);
}

main()
  .catch((e) => {
    console.error("Fatal error during import:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
