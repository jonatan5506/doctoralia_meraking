"use server";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { SPECIALTIES_ENUM } from "@/lib/specialties";
import municipiosData from "@/lib/municipios_brasil.json";
import type { ScrapeProgress } from "@/scraper/doctoralia_scraper";

// Haversine formula to calculate distance in km between two coordinates
function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return parseFloat((R * c).toFixed(1)); // Return rounded to 1 decimal place
}

export interface SearchFilters {
  specialty?: string;
  city?: string;
  name?: string;
  insurance?: string;
  userLat?: number;
  userLng?: number;
  radius?: number; // In km (5, 10, 25)
  limit?: number;
  page?: number;
}

export interface DoctorResult {
  id: string;
  nome: string;
  slugFoto: string;
  numeroDoConselho: string;
  especialidade: string;
  convenios: string[]; // parsed
  whatsapp: string;
  logradouro: string;
  municipio: string;
  uf: string;
  latitude: number;
  longitude: number;
  distanceKm?: number; // relative distance
  contratoAceito?: boolean;
}

export async function searchDoctors(filters: SearchFilters): Promise<{ results: DoctorResult[]; totalCount: number }> {
  try {
    // 1. Fetch doctors matching base text filters
    const where: Prisma.DoctorWhereInput = {
      contratoAceito: true
    };

    // Count total matching records in DB
    const totalCount = await prisma.doctor.count({ where });

    if (filters.specialty) {
      where.especialidade = {
        contains: filters.specialty
      };
    }

    if (filters.name) {
      where.nome = {
        contains: filters.name
      };
    }

    if (filters.city) {
      // Expect format "City, UF" or just "City"
      const parts = filters.city.split(",").map((p) => p.trim());
      if (parts.length > 1) {
        where.municipio = { contains: parts[0] };
        where.uf = { contains: parts[1] };
      } else {
        where.OR = [
          { municipio: { contains: filters.city } },
          { uf: { contains: filters.city } }
        ];
      }
    }

    const doctors = await prisma.doctor.findMany({
      where,
      take: (filters.userLat === undefined) ? filters.limit : undefined,
      skip: (filters.userLat === undefined && filters.page && filters.limit)
        ? (filters.page - 1) * filters.limit
        : undefined,
    });

    // 2. Map and parse JSON fields (convenios)
    let results: DoctorResult[] = doctors.map((doc) => {
      let parsedConvenios: string[] = [];
      try {
        parsedConvenios = JSON.parse(doc.convenios);
      } catch (e) {
        parsedConvenios = [doc.convenios];
      }

      return {
        id: doc.id,
        nome: doc.nome,
        slugFoto: doc.slugFoto,
        numeroDoConselho: doc.numeroDoConselho,
        especialidade: doc.especialidade,
        convenios: parsedConvenios,
        whatsapp: doc.whatsapp,
        logradouro: doc.logradouro,
        municipio: doc.municipio,
        uf: doc.uf,
        latitude: doc.latitude,
        longitude: doc.longitude
      };
    });

    // 3. Filter by insurance if specified
    if (filters.insurance) {
      results = results.filter((doc) =>
        doc.convenios.some((c) => c.toLowerCase().includes(filters.insurance!.toLowerCase()))
      );
    }

    // 4. Calculate distances and filter by proximity radius if user location is provided
    if (filters.userLat !== undefined && filters.userLng !== undefined) {
      results = results.map((doc) => {
        if (doc.latitude && doc.longitude) {
          const dist = calculateHaversineDistance(
            filters.userLat!,
            filters.userLng!,
            doc.latitude,
            doc.longitude
          );
          return { ...doc, distanceKm: dist };
        }
        return doc;
      });

      // Filter by radius if selected
      if (filters.radius) {
        results = results.filter(
          (doc) => doc.distanceKm !== undefined && doc.distanceKm <= filters.radius!
        );
      }

      // Sort by distance (closest first)
      results.sort((a, b) => (a.distanceKm || 9999) - (b.distanceKm || 9999));
    }

    const totalCountAfterGps = results.length;

    // 5. Paginate in JS if we couldn't paginate in DB (because of GPS distance sorting)
    if (filters.userLat !== undefined && filters.page && filters.limit) {
      const start = (filters.page - 1) * filters.limit;
      results = results.slice(start, start + filters.limit);
    }

    return {
      results,
      totalCount: (filters.userLat !== undefined) ? totalCountAfterGps : totalCount
    };
  } catch (error) {
    console.error("Error searching doctors:", error);
    return { results: [], totalCount: 0 };
  }
}

export interface FilterOptions {
  specialties: string[];
  cities: string[];
  insurances: string[];
}

export async function getFilterOptions(): Promise<FilterOptions> {
  try {
    const doctors = await prisma.doctor.findMany({
      where: {
        contratoAceito: true
      },
      select: {
        especialidade: true,
        municipio: true,
        uf: true,
        convenios: true
      }
    });

    const specialtiesSet = new Set<string>();
    const citiesSet = new Set<string>();
    const insurancesSet = new Set<string>();

    doctors.forEach((doc) => {
      if (doc.especialidade) specialtiesSet.add(doc.especialidade);
      if (doc.municipio && doc.uf) {
        citiesSet.add(`${doc.municipio}, ${doc.uf}`);
      }
      
      try {
        const parsed = JSON.parse(doc.convenios) as string[];
        parsed.forEach((c) => insurancesSet.add(c));
      } catch (e) {
        if (doc.convenios) insurancesSet.add(doc.convenios);
      }
    });

    const cities = (municipiosData as { municipio: string; estado: string }[]).map(
      (c) => `${c.municipio}, ${c.estado}`
    );

    return {
      specialties: SPECIALTIES_ENUM,
      cities,
      insurances: Array.from(insurancesSet).sort()
    };
  } catch (error) {
    console.error("Error getting filter options:", error);
    return {
      specialties: [],
      cities: [],
      insurances: []
    };
  }
}

export async function startScrapeSession(city: string, startPage?: number, startItemIndex?: number) {
  // Check if already running by checking the pid
  const pidPath = path.join(process.cwd(), "prisma", "scraper_pid.txt");
  const logPath = path.join(process.cwd(), "prisma", "scraper_logs.txt");

  if (fs.existsSync(pidPath)) {
    const pidStr = fs.readFileSync(pidPath, "utf-8").trim();
    if (pidStr) {
      const pid = parseInt(pidStr, 10);
      try {
        process.kill(pid, 0); // Check if process is alive
        return { success: false, message: "Já existe uma coleta em andamento!" };
      } catch (e) {
        // Not running
      }
    }
  }

  // Clear or initialize logs
  fs.writeFileSync(logPath, `[SISTEMA] Iniciando nova coleta para "${city}" para todas as especialidades...\n`);

  try {
    const args = ["tsx", "src/scraper/doctoralia_scraper.ts", city, ""];
    if (startPage !== undefined) {
      args.push(startPage.toString());
      if (startItemIndex !== undefined) {
        args.push(startItemIndex.toString());
      }
    }

    const proc = spawn("npx", args);

    proc.stdout.on("data", (data) => {
      fs.appendFileSync(logPath, data.toString());
    });

    proc.stderr.on("data", (data) => {
      fs.appendFileSync(logPath, `\n[ERRO] ${data.toString()}`);
    });

    proc.on("close", (code) => {
      fs.appendFileSync(logPath, `\n[SISTEMA] Coleta finalizada com código de saída: ${code}\n`);
    });

    // Save process ID
    fs.writeFileSync(pidPath, proc.pid?.toString() || "");

    return { success: true, message: "Coleta iniciada com sucesso!" };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    return { success: false, message: "Erro ao iniciar processo: " + errorMessage };
  }
}

export async function getScrapeStatus() {
  const pidPath = path.join(process.cwd(), "prisma", "scraper_pid.txt");
  const logPath = path.join(process.cwd(), "prisma", "scraper_logs.txt");
  const statusPath = path.join(process.cwd(), "prisma", "scraper_status.json");

  let isRunning = false;
  if (fs.existsSync(pidPath)) {
    const pidStr = fs.readFileSync(pidPath, "utf-8").trim();
    if (pidStr) {
      const pid = parseInt(pidStr, 10);
      try {
        process.kill(pid, 0);
        isRunning = true;
      } catch (e) {
        // Not running
      }
    }
  }

  let logs = "";
  if (fs.existsSync(logPath)) {
    logs = fs.readFileSync(logPath, "utf-8");
  }

  let doctorsFound = 0;
  let totalPages = 0;
  let currentPage = 0;
  let paused = false;

  if (fs.existsSync(statusPath)) {
    try {
      const content = fs.readFileSync(statusPath, "utf-8");
      const data = JSON.parse(content);
      doctorsFound = isRunning ? (data.doctorsFound || 0) : 0;
      totalPages = isRunning ? (data.totalPages || 0) : 0;
      currentPage = isRunning ? (data.currentPage || 0) : 0;
      paused = isRunning ? !!data.paused : false;
    } catch (e) {
      // ignore
    }
  }

  return { isRunning, logs, doctorsFound, totalPages, currentPage, paused };
}

export async function getCollectionProgress(): Promise<ScrapeProgress | null> {
  const progressPath = path.join(process.cwd(), "prisma", "scraper_progress.json");
  try {
    if (!fs.existsSync(progressPath)) return null;
    return JSON.parse(fs.readFileSync(progressPath, "utf-8")) as ScrapeProgress;
  } catch {
    return null;
  }
}

export async function pauseScrapeSession(paused: boolean) {
  const statusPath = path.join(process.cwd(), "prisma", "scraper_status.json");
  const logPath = path.join(process.cwd(), "prisma", "scraper_logs.txt");
  try {
    let currentData = { running: true, paused: false, doctorsFound: 0, totalPages: 0, currentPage: 0 };
    if (fs.existsSync(statusPath)) {
      const content = fs.readFileSync(statusPath, "utf-8");
      currentData = JSON.parse(content);
    }
    currentData.paused = paused;
    fs.writeFileSync(statusPath, JSON.stringify(currentData, null, 2));

    const msg = paused ? "\n[SISTEMA] Coleta PAUSADA pelo usuário.\n" : "\n[SISTEMA] Coleta RETOMADA pelo usuário.\n";
    fs.appendFileSync(logPath, msg);

    return { success: true };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    return { success: false, message: errorMessage };
  }
}

export interface CapturedSummaryItem {
  municipio: string;
  uf: string;
  especialidade: string;
  count: number;
}

export async function getCapturedSummary(): Promise<CapturedSummaryItem[]> {
  try {
    const doctors = await prisma.doctor.findMany({
      select: {
        municipio: true,
        uf: true,
        especialidade: true
      }
    });

    const summaryMap = new Map<string, CapturedSummaryItem>();

    doctors.forEach((doc) => {
      const key = `${doc.municipio}|${doc.uf}|${doc.especialidade}`;
      const existing = summaryMap.get(key);
      if (existing) {
        existing.count++;
      } else {
        summaryMap.set(key, {
          municipio: doc.municipio || "Não especificado",
          uf: doc.uf || "UF",
          especialidade: doc.especialidade || "Não especificada",
          count: 1
        });
      }
    });

    return Array.from(summaryMap.values()).sort((a, b) => {
      if (a.municipio !== b.municipio) return a.municipio.localeCompare(b.municipio);
      return a.especialidade.localeCompare(b.especialidade);
    });
  } catch (error) {
    console.error("Error getting captured summary:", error);
    return [];
  }
}

export async function verifyTotalPages(city: string): Promise<{ success: boolean; totalPages: number; message: string }> {
  if (process.env.VERCEL) {
    return {
      success: false,
      totalPages: 0,
      message: "A verificação de páginas não é suportada no ambiente serverless da Vercel. Execute localmente para usar esta função."
    };
  }

  try {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      viewport: { width: 1280, height: 800 }
    });
    const page = await context.newPage();
    
    // Search Niterói / RJ or target city
    const searchUrl = `https://www.doctoralia.com.br/pesquisa?q=&loc=${encodeURIComponent(city)}`;
    
    console.log(`[ACTION] Verifying total pages at: ${searchUrl}`);
    await page.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
    
    // Dismiss cookies if needed
    try {
      const cookieBtn = page.locator('#onetrust-accept-btn-handler');
      if (await cookieBtn.isVisible()) {
        await cookieBtn.click();
        await new Promise((r) => setTimeout(r, 500));
      }
    } catch (e) {}

    let maxPage = 1;
    const paginationItems = page.locator('[data-test-id="listing-pagination"] .page-item a.page-link, .pagination .page-item a.page-link, .pagination a.page-link');
    const pCount = await paginationItems.count();
    
    for (let i = 0; i < pCount; i++) {
      const text = await paginationItems.nth(i).innerText();
      const num = parseInt(text.trim(), 10);
      if (!isNaN(num) && num > maxPage) {
        maxPage = num;
      }
    }
    
    await browser.close();
    console.log(`[ACTION] Verified total pages for ${city}: ${maxPage}`);
    return { success: true, totalPages: maxPage, message: "Páginas detectadas com sucesso." };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error verifying pages:", error);
    return { success: false, totalPages: 0, message: `Erro ao verificar páginas: ${errorMessage}` };
  }
}

export async function getAllDoctors(): Promise<DoctorResult[]> {
  try {
    const doctors = await prisma.doctor.findMany({
      orderBy: { nome: "asc" }
    });
    return doctors.map((doc) => {
      let parsedConvenios: string[] = [];
      try {
        parsedConvenios = JSON.parse(doc.convenios);
      } catch (e) {
        parsedConvenios = [doc.convenios];
      }
      return {
        id: doc.id,
        nome: doc.nome,
        slugFoto: doc.slugFoto,
        numeroDoConselho: doc.numeroDoConselho,
        especialidade: doc.especialidade,
        convenios: parsedConvenios,
        whatsapp: doc.whatsapp,
        logradouro: doc.logradouro,
        municipio: doc.municipio,
        uf: doc.uf,
        latitude: doc.latitude,
        longitude: doc.longitude,
        contratoAceito: doc.contratoAceito
      };
    });
  } catch (error) {
    console.error("Error in getAllDoctors:", error);
    return [];
  }
}

export async function toggleContractAcceptance(doctorId: string, accepted: boolean): Promise<{ success: boolean; message?: string }> {
  try {
    await prisma.doctor.update({
      where: { id: doctorId },
      data: { contratoAceito: accepted }
    });
    return { success: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error in toggleContractAcceptance:", error);
    return { success: false, message: errorMessage };
  }
}
