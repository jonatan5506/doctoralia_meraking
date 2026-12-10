// Coleta do Doctoralia para todos os municípios de um estado, em uma ou mais especialidades.
//
// Uso:
//   npx tsx src/scraper/coleta_estado.ts [UF] ["Especialidade 1;Especialidade 2"]
//   npx tsx src/scraper/coleta_estado.ts RJ "Cirurgião geral;Cirurgião plástico;Cirurgião vascular"
//
// Acompanhe em outro terminal: npm run coleta:acompanhar

import * as fs from "fs";
import * as path from "path";
import { runScraper } from "./doctoralia_scraper";
import { SPECIALTIES_ENUM } from "../lib/specialties";

const DEFAULT_SPECIALTIES = "Cirurgião geral;Cirurgião plástico;Cirurgião vascular";

const [ufArg = "RJ", specialtiesArg = DEFAULT_SPECIALTIES] = process.argv.slice(2);
const uf = ufArg.trim().toUpperCase();

const specialties = specialtiesArg.split(";").map((s) => s.trim()).filter(Boolean);
const invalid = specialties.filter((s) => !SPECIALTIES_ENUM.includes(s));
if (invalid.length) {
  console.error(`Especialidade(s) fora da lista oficial: ${invalid.join(", ")}`);
  process.exit(1);
}

const municipios = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "src", "lib", "municipios_brasil.json"), "utf-8")
) as { municipio: string; estado: string }[];

const cities = municipios
  .filter((m) => m.estado === uf)
  .map((m) => m.municipio)
  .sort((a, b) => a.localeCompare(b, "pt-BR"))
  .map((m) => `${m}, ${uf}`);

if (!cities.length) {
  console.error(`Nenhum município encontrado para a UF "${uf}".`);
  process.exit(1);
}

console.log(`UF ${uf}: ${cities.length} municípios × ${specialties.length} especialidade(s) = ${cities.length * specialties.length} tarefas`);

runScraper(cities, specialties)
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
