// Envia as fotos de public/doctors para o Vercel Blob (acesso público).
//
// Uso (precisa de BLOB_READ_WRITE_TOKEN no .env.local ou no ambiente):
//   npx tsx scripts/upload_doctor_photos.ts
//
// Ao final, mostra a URL base do Blob. Defina-a como
// NEXT_PUBLIC_DOCTOR_PHOTOS_BASE_URL (ex.: no .env e no painel da Vercel).

import * as fs from "fs";
import * as path from "path";
import { put } from "@vercel/blob";

const SOURCE_DIR = path.join(process.cwd(), "public", "doctors");
const BLOB_PREFIX = "doctors";
const CONCURRENCY = 6;

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

async function main() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    console.error("BLOB_READ_WRITE_TOKEN não definido. Rode `vercel env pull .env.local` primeiro.");
    process.exit(1);
  }

  const files = fs
    .readdirSync(SOURCE_DIR)
    .filter((f) => CONTENT_TYPES[path.extname(f).toLowerCase()]);
  console.log(`Enviando ${files.length} arquivos de ${SOURCE_DIR}...`);

  let baseUrl = "";
  let ok = 0;
  let failed: string[] = [];

  for (let i = 0; i < files.length; i += CONCURRENCY) {
    const batch = files.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (file) => {
        try {
          const body = fs.readFileSync(path.join(SOURCE_DIR, file));
          const blob = await put(`${BLOB_PREFIX}/${file}`, body, {
            access: "public",
            addRandomSuffix: false,
            allowOverwrite: true,
            contentType: CONTENT_TYPES[path.extname(file).toLowerCase()],
          });
          if (!baseUrl) baseUrl = blob.url.slice(0, blob.url.lastIndexOf("/"));
          ok++;
        } catch (err) {
          failed.push(file);
          console.error(`Falha em ${file}:`, err instanceof Error ? err.message : err);
        }
      })
    );
    console.log(`  ${Math.min(i + CONCURRENCY, files.length)}/${files.length}`);
  }

  console.log(`\nEnviados: ${ok}/${files.length}`);
  if (failed.length) console.log(`Falharam: ${failed.join(", ")}`);
  if (baseUrl) console.log(`\nURL base: ${baseUrl}\nDefina NEXT_PUBLIC_DOCTOR_PHOTOS_BASE_URL=${baseUrl}`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
