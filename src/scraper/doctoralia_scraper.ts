import { chromium, Page } from "playwright";
import { prisma } from "../lib/prisma";
import { randomUUID } from "crypto";
import * as fs from "fs";
import * as path from "path";
import { promisify } from "util";
import { SPECIALTIES_ENUM, matchSpecialty } from "../lib/specialties";
import { doctorToLeadData } from "../lib/leads";
const sleep = promisify(setTimeout);

const OUTPUT_IMAGE_DIR = path.join(process.cwd(), "public", "doctors");
if (!fs.existsSync(OUTPUT_IMAGE_DIR)) {
  fs.mkdirSync(OUTPUT_IMAGE_DIR, { recursive: true });
}

// Configurable fallback cities if none specified
const DEFAULT_CITIES = ["Curitiba, PR", "São Paulo, SP"];
const DEFAULT_SPECIALTIES = SPECIALTIES_ENUM;

const statusPath = path.join(process.cwd(), "prisma", "scraper_status.json");

function updateStatus(running: boolean, paused: boolean | null, doctorsFound: number, totalPages: number, currentPage: number) {
  try {
    // paused === null => preserva o valor atual do arquivo (definido pela UI),
    // evitando que uma pausa solicitada durante a coleta seja sobrescrita.
    const effectivePaused = paused === null ? checkPausedState() : paused;
    const data = { running, paused: effectivePaused, doctorsFound, totalPages, currentPage };
    fs.writeFileSync(statusPath, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error("[SCRAPER] Failed to write status file:", e);
  }
}

function checkPausedState(): boolean {
  try {
    if (fs.existsSync(statusPath)) {
      const content = fs.readFileSync(statusPath, "utf-8");
      const data = JSON.parse(content);
      return !!data.paused;
    }
  } catch (e) {
    // ignore
  }
  return false;
}

async function waitIfPaused() {
  let isPaused = checkPausedState();
  if (isPaused) {
    console.log("[SCRAPER] Coleta PAUSADA. Aguardando comando para retomar...");
  }
  while (isPaused) {
    await sleep(2000);
    isPaused = checkPausedState();
  }
}

function sanitizeFilename(name: string): string {
  return name
    .normalize("NFD") // Split characters into base and accent
    .replace(/[\u0300-\u036f]/g, "") // Remove accents
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "_") // Replace non-alphanumeric with underscores
    .replace(/_+/g, "_") // Remove consecutive underscores
    .replace(/^_+|_+$/g, "") + ".jpg"; // Trim and append
}

function resolveCityAndState(input: string): { municipio: string; uf: string } {
  const normalize = (str: string) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

  // Split by "/", ",", or "-"
  let searchMun = input;
  let searchUF = "";

  const parts = input.split(/[\/,-]/);
  if (parts.length > 1) {
    searchMun = parts[0].trim();
    searchUF = parts[1].trim();
  }

  const normalizedMun = normalize(searchMun);
  const normalizedUF = normalize(searchUF);

  try {
    const listPath = path.join(process.cwd(), "src", "lib", "municipios_brasil.json");
    if (fs.existsSync(listPath)) {
      const data = JSON.parse(fs.readFileSync(listPath, "utf-8")) as { municipio: string; estado: string }[];
      
      if (normalizedUF) {
        const exactMatch = data.find(
          item => normalize(item.municipio) === normalizedMun && normalize(item.estado) === normalizedUF
        );
        if (exactMatch) {
          return { municipio: exactMatch.municipio, uf: exactMatch.estado };
        }
      }

      const nameMatch = data.find(item => normalize(item.municipio) === normalizedMun);
      if (nameMatch) {
        return { municipio: nameMatch.municipio, uf: nameMatch.estado };
      }
    }
  } catch (e) {
    console.error("[SCRAPER] Failed to read or parse municipios_brasil.json:", e);
  }

  return { municipio: searchMun, uf: searchUF.toUpperCase() || "UF" };
}

interface NominatimResult {
  lat: string;
  lon: string;
}

// Fallback Geocoder using OpenStreetMap Nominatim
async function geocodeAddress(address: string): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`;
    // console.log(`[GEOCODING] Fetching coordinates for: ${address}`);
    
    // Nominatim requires a user-agent and rate limiting (1 req/sec)
    await sleep(1000); 
    const response = await fetch(url, {
      headers: {
        "User-Agent": "DoctoraliaScraper/1.0 (contact@carteiradesaude.com)"
      }
    });
    
    if (!response.ok) {
      console.error(`[GEOCODING] Error fetching coordinates: ${response.statusText}`);
      return null;
    }
    
    const data = await response.json() as NominatimResult[];
    if (data && data.length > 0) {
      const lat = parseFloat(parseFloat(data[0].lat).toFixed(5));
      const lon = parseFloat(parseFloat(data[0].lon).toFixed(5));
      // console.log(`[GEOCODING] Success: ${lat}, ${lon}`);
      return { latitude: lat, longitude: lon };
    }
  } catch (error) {
    console.error(`[GEOCODING] Exception during geocoding:`, error);
  }
  return null;
}

// Helper to download image
async function downloadImage(url: string, filename: string): Promise<string> {
  if (url.startsWith("//")) {
    url = "https:" + url;
  }
  const filePath = path.join(OUTPUT_IMAGE_DIR, filename);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(filePath, buffer);
    // console.log(`[IMAGE] Downloaded: ${filename}`);
    return `/doctors/${filename}`;
  } catch (error) {
    console.error(`[IMAGE] Failed to download from ${url}:`, error);
    return "";
  }
}

async function getSpecialtiesFromDropdown(page: Page): Promise<string[]> {
  try {
    console.log("[SCRAPER] Navigating to homepage to extract specialties...");
    await page.goto("https://www.doctoralia.com.br/", { waitUntil: "domcontentloaded", timeout: 45000 });
    
    // Click on search query input to open listbox
    const inputSelector = '[data-test-id="search-query-input"]';
    if (await page.locator(inputSelector).isVisible()) {
      await page.click(inputSelector);
      await sleep(1500); // wait for dropdown animation
      
      const optionSelector = 'ul[role="listbox"] li[role="option"] [data-test-id="name"]';
      const specialtyElements = page.locator(optionSelector);
      const count = await specialtyElements.count();
      
      if (count > 0) {
        const specialties: string[] = [];
        for (let i = 0; i < count; i++) {
          const text = await specialtyElements.nth(i).textContent();
          if (text) specialties.push(text.trim());
        }
        console.log(`[SCRAPER] Extracted ${specialties.length} specialties from landing page dropdown.`);
        return specialties;
      }
    }
  } catch (err) {
    console.error("[SCRAPER] Could not extract specialties from dropdown. Using fallbacks.", err);
  }
  return DEFAULT_SPECIALTIES;
}

function getDefaultDDD(uf: string): string {
  const normalized = (uf || "").toUpperCase().trim();
  if (normalized === "SP") return "11";
  if (normalized === "RJ") return "21";
  if (normalized === "PR") return "41";
  if (normalized === "MG") return "31";
  if (normalized === "RS") return "51";
  if (normalized === "SC") return "48";
  if (normalized === "BA") return "71";
  if (normalized === "PE") return "81";
  if (normalized === "CE") return "85";
  if (normalized === "DF") return "61";
  if (normalized === "GO") return "62";
  return "41"; // default fallback
}

function parseBrazilianMobile(rawNumber: string, defaultDDD: string = "41"): string | null {
  const cleaned = rawNumber.replace(/\D/g, "");

  if (cleaned.startsWith("55")) {
    const withoutCountry = cleaned.substring(2);
    if (withoutCountry.length === 11 && withoutCountry.charAt(2) === '9') {
      return cleaned;
    }
    if (withoutCountry.length === 9 && withoutCountry.startsWith("9")) {
      return "55" + defaultDDD + withoutCountry;
    }
    return null;
  }

  if (cleaned.length === 11 && cleaned.charAt(2) === '9') {
    return "55" + cleaned;
  }

  if (cleaned.length === 9 && cleaned.startsWith("9")) {
    return "55" + defaultDDD + cleaned;
  }

  if (cleaned.length === 12 && cleaned.startsWith("0")) {
    const withoutZero = cleaned.substring(1);
    if (withoutZero.charAt(2) === '9') {
      return "55" + withoutZero;
    }
  }

  return null;
}

// Fecha/remove o banner de cookies (OneTrust), que aparece por cima da página
// e intercepta os cliques (causava "locator.click: Timeout 30000ms exceeded").
async function dismissCookieBanner(page: Page) {
  try {
    const acceptBtn = page.locator("#onetrust-accept-btn-handler");
    if (await acceptBtn.isVisible({ timeout: 500 }).catch(() => false)) {
      await acceptBtn.click({ timeout: 2000 }).catch(() => {});
    }
  } catch {}
  // Garantia: remove do DOM qualquer resto do banner/overlay
  await page
    .evaluate(() => {
      document.getElementById("onetrust-consent-sdk")?.remove();
      document.querySelectorAll(".onetrust-pc-dark-filter").forEach((el) => el.remove());
    })
    .catch(() => {});
}

function isValidAddress(text: string): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  
  const invalidKeywords = [
    "endereço não disponível",
    "sobre mim",
    "telefone",
    "número",
    "teleconsulta",
    "online",
    "on-line",
    "vídeo",
    "video",
    "experiência",
    "opiniões",
    "marque",
    "agende",
    "economize tempo",
    "detalhes",
    "ver mapa",
    "como chegar",
    "mostrar no mapa",
    "serviço",
    "calendário",
    "disponibilidade",
    "agenda",
    "dúvida",
    "duvida",
    "pergunta"
  ];
  
  for (const keyword of invalidKeywords) {
    if (lower.includes(keyword)) {
      return false;
    }
  }
  
  return true;
}

async function scrapeProfile(page: Page, profileUrl: string, searchCity?: string): Promise<boolean> {
  // console.log(`\n[SCRAPER] Scraping profile: ${profileUrl}`);
  try {
    await page.goto(profileUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
    await dismissCookieBanner(page);
    
    // Check if redirect or error
    if (page.url().includes("/pesquisa")) {
      // console.log("[SCRAPER] Redirected to search page, skipping...");
      return false;
    }

    // Slug único do perfil, ex.: https://www.doctoralia.com.br/noe-alvarenga-3/nutrologo/rio-de-janeiro -> "noe-alvarenga-3"
    // Formatos aceitos: /<slug>/... (antigo) e /perfil/<slug> (atual). Sem tratar "perfil",
    // todos os médicos recebiam o mesmo nome de arquivo e a mesma foto.
    let profileSlug = "";
    try {
      const segments = new URL(profileUrl).pathname.split("/").filter(Boolean);
      profileSlug = (segments[0] === "perfil" ? segments[1] : segments[0]) || "";
    } catch {}
    const canonicalProfileUrl = profileUrl.split("?")[0].split("#")[0];

    // Wait for header to load
    await page.locator('[data-test-id="doctor-header-fullname"], h1').first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});

    // 1. Name
    let nome = "";
    const nameEl = page.locator('[data-test-id="doctor-header-fullname"], h1');
    if (await nameEl.first().isVisible()) {
      nome = (await nameEl.first().textContent() || "").trim();
      nome = nome.replace(/\s+/g, " ").trim();
    }
    
    if (!nome) {
      // console.log("[SCRAPER] Name not found, skipping...");
      return false;
    }

    // 2. Specialty
    let especialidade = "";
    const specEl = page.locator('[data-test-id="doctor-specialization"], h2 a, [data-test-id="doctor-specializations"]');
    if (await specEl.first().isVisible()) {
      especialidade = (await specEl.first().textContent() || "").trim();
      especialidade = especialidade.replace(/\s+/g, " ").trim();
    }

    // 3. Council Registration Number (numeroDoConselho)
    let numeroDoConselho = "S/N";
    let matched = false;

    const regRegex = /(?:N[úu]mero\s+de\s+registro|Nº\s+de\s+registro)\s*:\s*([^\n\r<]+)/i;

    // Lê o texto da página UMA vez (antes eram milhares de chamadas ao navegador,
    // uma por elemento p/span/div). innerText preserva quebras de linha, o que
    // limita a captura do regex à linha do registro.
    const bodyInnerText = await page.evaluate(() => document.body?.innerText || "").catch(() => "");

    // A. "Número de registro: ..." no texto visível
    {
      const match = bodyInnerText.match(regRegex);
      if (match) {
        let val = match[1].trim();
        if (val.length > 50) {
          val = val.substring(0, 50);
        }
        numeroDoConselho = val;
        matched = true;
      }
    }

    // B. Fallback: textContent completo (inclui texto oculto)
    if (!matched) {
      const bodyText = await page.locator("body").textContent() || "";
      const match = bodyText.match(regRegex);
      if (match) {
        let val = match[1].trim();
        if (val.length > 50) {
          val = val.substring(0, 50);
        }
        numeroDoConselho = val;
        matched = true;
      }
    }

    // C. Second Fallback: Backwards-compatible CRM regex match if no "Número de registro:" exists
    if (!matched) {
      const bodyText = await page.locator("body").textContent() || "";
      const crmMatch = bodyText.match(/CRM\s*[:\-]?\s*([0-9.]+)\s*([A-Z]{2})?/i) || 
                       bodyText.match(/CRM\s+(\d+)\s+([A-Z]{2})/i);
      if (crmMatch) {
        const num = crmMatch[1].replace(/\./g, "").trim();
        const uf = crmMatch[2] ? crmMatch[2].trim() : "";
        numeroDoConselho = uf ? `CRM ${uf} ${num}` : `CRM ${num}`;
        matched = true;
      }
    }

    // 4. Address and Coordinates
    let logradouro = "Endereço não disponível";
    let latitude = 0.0;
    let longitude = 0.0;
    let geoFound = false;

    const addressSections = page.locator('[data-id="doctor-address-item"], .profile-address-card');
    const addressCount = await addressSections.count();
    const addressesList: { text: string; lat: number; lng: number; isTelehealth: boolean }[] = [];

    for (let i = 0; i < addressCount; i++) {
      const section = addressSections.nth(i);
      
      // Get clinic/address name
      const nameEl = section.locator('[data-test-id="address-info-name"], .profile-address-card__name');
      let nameText = "";
      if (await nameEl.count() > 0) {
        nameText = (await nameEl.first().textContent() || "").trim();
      }
      const isTelehealth = nameText.toLowerCase().includes("teleconsulta") || 
                           nameText.toLowerCase().includes("online") || 
                           nameText.toLowerCase().includes("on-line") || 
                           nameText.toLowerCase().includes("vídeo");

      // Get address location text
      const locEl = section.locator('.profile-address-card__location, .profile-address-card h4, [data-test-id="address-info-street"]');
      let locText = "";
      if (await locEl.count() > 0) {
        locText = (await locEl.first().textContent() || "").trim();
        locText = locText.replace(/\s+/g, " ").trim();
      }
      
      // Get latitude & longitude from Google Maps link inside this specific section
      let lat = 0.0;
      let lng = 0.0;
      
      const mapLink = section.locator('a[href*="google.com/maps"], a[href*="maps.google"]');
      if (await mapLink.count() > 0) {
        const href = await mapLink.first().getAttribute("href") || "";
        const coordMatch = href.match(/query=([\-\d.]+),([\-\d.]+)/) || 
                           href.match(/ll=([\-\d.]+),([\-\d.]+)/) || 
                           href.match(/@([\-\d.]+),([\-\d.]+)/);
        if (coordMatch) {
          lat = parseFloat(parseFloat(coordMatch[1]).toFixed(5));
          lng = parseFloat(parseFloat(coordMatch[2]).toFixed(5));
        }
      }
      
      if (isValidAddress(locText)) {
        addressesList.push({
          text: locText,
          lat,
          lng,
          isTelehealth
        });
      }
    }

    // Fallback: if no address elements matched, try generic selectors
    if (addressesList.length === 0) {
      const fallbackLocEl = page.locator('.profile-address-card h4, .profile-address-card__location, [data-id="doctor-address-item"] h4, [data-test-id="address-info-street"]');
      const fallbackCount = await fallbackLocEl.count();
      for (let i = 0; i < fallbackCount; i++) {
        const txt = (await fallbackLocEl.nth(i).textContent() || "").trim().replace(/\s+/g, " ");
        if (isValidAddress(txt)) {
          addressesList.push({
            text: txt,
            lat: 0.0,
            lng: 0.0,
            isTelehealth: txt.toLowerCase().includes("teleconsulta")
          });
        }
      }
    }

    // Select the best address: first physical one, otherwise first telehealth/any
    let chosenAddress = null;
    for (const addr of addressesList) {
      if (!addr.isTelehealth) {
        chosenAddress = addr;
        break;
      }
    }
    if (!chosenAddress && addressesList.length > 0) {
      chosenAddress = addressesList[0];
    }

    if (chosenAddress) {
      logradouro = chosenAddress.text;
      latitude = chosenAddress.lat;
      longitude = chosenAddress.lng;
      if (latitude !== 0.0 && longitude !== 0.0) {
        geoFound = true;
      }
    }

    // Attempt to extract city and state from logradouro, then resolve/standardize
    let municipio = "Não especificado";
    let uf = "UF";
    
    // e.g., "Rua XV de Novembro, 1000 - Centro, Curitiba - PR, 80000-000"
    const geoMatch = logradouro.match(/,\s*([^,\-]+)\s*-\s*([A-Z]{2})/);
    if (geoMatch) {
      const rawMun = geoMatch[1].trim();
      const rawUf = geoMatch[2].trim();
      const resolved = resolveCityAndState(`${rawMun} / ${rawUf}`);
      municipio = resolved.municipio;
      uf = resolved.uf;
    }

    // Fallback to searchCity parameter resolved via municipios_brasil.json
    if ((municipio === "Não especificado" || !municipio || uf === "UF") && searchCity) {
      const resolved = resolveCityAndState(searchCity);
      municipio = resolved.municipio;
      uf = resolved.uf;
    }

    // 5. Convênios (Insurances)
    const convenios: string[] = [];
    const conveniosListEl = page.locator('#insurances-info li, [data-test-id="insurances-list"] li');
    const conveniosCount = await conveniosListEl.count();
    for (let i = 0; i < conveniosCount; i++) {
      const txt = await conveniosListEl.nth(i).textContent();
      if (txt) convenios.push(txt.trim());
    }
    if (convenios.length === 0) {
      convenios.push("Particular"); // Fallback
    }

    // 6. Contact/WhatsApp
    let whatsapp = "S/N";

    try {
      // First check if tel links are already present in the DOM
      let telLinks = page.locator('a[href^="tel:"]');
      let telCount = await telLinks.count();

      // If no tel links, try to open the modal (just in case they are dynamically loaded)
      if (telCount === 0) {
        // Ignora o botão "pedir contato" de perfis sem telefone (data-id="ask-for-contact-modal-trigger"):
        // ele abre um formulário, não mostra número.
        const phoneBtn = page.locator(
          'button:has-text("Mostrar número"):not([data-id="ask-for-contact-modal-trigger"]), ' +
          'a:has-text("Mostrar número"):not([data-id="ask-for-contact-modal-trigger"]), ' +
          '[data-test-id="address-phone-button"], [data-id="show-phone-number-modal"]'
        );
        if (await phoneBtn.first().isVisible()) {
          await dismissCookieBanner(page);
          // Timeout curto: se não der para clicar, segue sem telefone em vez de travar 30 s
          await phoneBtn.first().click({ timeout: 5000 });
          await sleep(1500); // Wait for modal/content to show
          telLinks = page.locator('a[href^="tel:"]');
          telCount = await telLinks.count();
        }
      }

      // Extract and parse all tel links
      const phoneNumbers: string[] = [];
      for (let i = 0; i < telCount; i++) {
        const href = await telLinks.nth(i).getAttribute("href") || "";
        const text = await telLinks.nth(i).textContent() || "";
        phoneNumbers.push(href.replace("tel:", "") || text);
      }

      // Determine default DDD based on state (uf)
      const defaultDDD = getDefaultDDD(uf);

      // Find first valid mobile/WhatsApp number
      for (const num of phoneNumbers) {
        const parsed = parseBrazilianMobile(num, defaultDDD);
        if (parsed) {
          whatsapp = parsed;
          break; // Use the first valid mobile/WhatsApp number
        }
      }
    } catch (err) {
      console.error("[SCRAPER] Error extracting phone/WhatsApp:", err);
    }

    // 7. Profile Photo
    let slugFoto = "default.jpg";
    const imgEl = page.locator('[data-test-id="doctor-avatar"] img, .avatar img, img.media-object');
    if (await imgEl.first().isVisible()) {
      const src = await imgEl.first().getAttribute("src");
      if (src && !src.includes("avatar-doctor") && !src.includes("avatar-placeholder")) {
        // Usa o slug da URL do perfil (único no Doctoralia, ex.: "noe-alvarenga-3")
        // para que médicos homônimos não sobrescrevam a foto um do outro.
        const customFilename = sanitizeFilename(profileSlug || nome);
        const imgUrl = src.startsWith("//") ? `https:${src}` : src;
        const downloaded = await downloadImage(imgUrl, customFilename);
        if (downloaded) {
          slugFoto = customFilename;
        }
      }
    }

    // 8. Geolocation Fallback: Geocode with Nominatim API (only if it's a physical address)
    const isPhysicalAddress = logradouro && 
                             logradouro !== "Endereço não disponível" && 
                             !logradouro.toLowerCase().includes("teleconsulta") && 
                             !logradouro.toLowerCase().includes("online");

    if (!geoFound && isPhysicalAddress) {
      const coords = await geocodeAddress(`${logradouro}, ${municipio}, ${uf}`);
      if (coords) {
        latitude = coords.latitude;
        longitude = coords.longitude;
        geoFound = true;
      }
    }

    // Upsert into SQLite database
    const doctorData = {
      nome,
      slugFoto,
      numeroDoConselho,
      especialidade: matchSpecialty(especialidade || "Médico"),
      convenios: JSON.stringify(convenios),
      whatsapp, // will be either 55XXXXXXXXXXX or 'S/N'
      logradouro,
      municipio,
      uf,
      latitude,
      longitude,
      profileUrl: canonicalProfileUrl
    };

    const isNoCrm = numeroDoConselho === "S/N" || !numeroDoConselho;

    // Deduplicação: 1) pela URL do perfil (única); 2) pelo CRM; 3) registros
    // antigos sem URL salva, pelo nome — só os que ainda não têm profileUrl,
    // para não fundir homônimos sem CRM daqui em diante.
    let existing = await prisma.doctor.findUnique({
      where: { profileUrl: canonicalProfileUrl }
    });
    if (!existing) {
      existing = await prisma.doctor.findFirst({
        where: isNoCrm
          ? { nome, numeroDoConselho: "S/N", profileUrl: null }
          : { numeroDoConselho, OR: [{ profileUrl: null }, { profileUrl: canonicalProfileUrl }] }
      });
    }

    let savedDoctor;
    if (existing) {
      const existingId = existing.id;
      savedDoctor = await prisma.doctor.update({
        where: { id: existingId },
        data: doctorData
      });
      // console.log(`[DB] Updated doctor: ${nome} (Conselho: ${numeroDoConselho})`);
    } else {
      const newDoctorId = randomUUID();
      savedDoctor = await prisma.doctor.create({
        data: { id: newDoctorId, ...doctorData }
      });
      // console.log(`[DB] Created doctor: ${nome} (Conselho: ${numeroDoConselho})`);
    }

    // Espelha o médico na tabela de leads (página "/"). No update só os dados
    // vindos do Doctoralia mudam — status, tags, responsável e observações
    // editados pela equipe de marketing são preservados.
    try {
      const leadData = doctorToLeadData(savedDoctor);
      const { externalId, origem, ...scrapedFields } = leadData;
      const newLeadId = randomUUID();
      await prisma.lead.upsert({
        where: { externalId },
        create: { id: newLeadId, ...leadData },
        update: { ...scrapedFields, origem },
      });
    } catch (leadErr) {
      console.error("[SCRAPER] Falha ao sincronizar lead:", leadErr);
    }

    return true;
  } catch (err) {
    console.error(`[SCRAPER] Failed scraping profile ${profileUrl}:`, err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Progresso da coleta: arquivo lido pelo acompanhamento no terminal
// (npm run coleta:acompanhar).
// ---------------------------------------------------------------------------
export interface ScrapeProgress {
  state: "running" | "done" | "error";
  startedAt: string;
  updatedAt: string;
  jobsTotal: number; // pares (especialidade, cidade) a coletar
  jobsDone: number;
  specialty: string;
  city: string;
  page: number;
  totalPages: number;
  doctorsSaved: number;
  lastError?: string;
}

const progressPath = path.join(process.cwd(), "prisma", "scraper_progress.json");

function writeProgress(p: ScrapeProgress) {
  try {
    p.updatedAt = new Date().toISOString();
    fs.writeFileSync(progressPath, JSON.stringify(p, null, 2));
  } catch (e) {
    console.error("[SCRAPER] Failed to write progress file:", e);
  }
}

/** Busca no Doctoralia por especialidade e cidade. Especialidade vazia = busca geral (comportamento anterior). */
function searchUrl(specialty: string, city: string, page: number): string {
  const q = specialty ? encodeURIComponent(specialty) : "";
  return `https://www.doctoralia.com.br/pesquisa?q=${q}&loc=${encodeURIComponent(city)}&page=${page}`;
}

async function runScraper(
  cities: string[] = DEFAULT_CITIES,
  specialties: string[] = [""],
  startPage?: number,
  startItemIndex?: number
) {
  // Uma tarefa por (cidade, especialidade). Cidade é o eixo externo: termina
  // todas as especialidades de uma cidade antes de passar para a próxima.
  const jobs = cities.flatMap((city) => specialties.map((specialty) => ({ city, specialty })));
  const progress: ScrapeProgress = {
    state: "running",
    startedAt: new Date().toISOString(),
    updatedAt: "",
    jobsTotal: jobs.length,
    jobsDone: 0,
    specialty: "",
    city: "",
    page: 0,
    totalPages: 0,
    doctorsSaved: 0,
  };
  writeProgress(progress);

  console.log("[SCRAPER] Iniciando navegador...");
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    viewport: { width: 1280, height: 800 }
  });
  const page = await context.newPage();

  let doctorsSavedCount = 0;

  try {
    updateStatus(true, false, 0, 0, 0);

    for (let jobIdx = 0; jobIdx < jobs.length; jobIdx++) {
      const { city, specialty } = jobs[jobIdx];
      // Página/item de retomada valem só para a PRIMEIRA tarefa da lista
      const resumePage = jobIdx === 0 ? startPage : undefined;
      const resumeItem = jobIdx === 0 ? startItemIndex : undefined;
      const label = specialty ? `${specialty} em ${city}` : city;
      console.log(`\n=== Coleta iniciada para ${label} (${jobIdx + 1}/${jobs.length}) ===`);
      Object.assign(progress, { specialty, city, page: 0, totalPages: 0 });
      writeProgress(progress);

      // Carregar a página 1 para detectar totalPages
      await page.goto(searchUrl(specialty, city, 1), { waitUntil: "domcontentloaded", timeout: 45000 });

      // Handle cookie banner if present
      await dismissCookieBanner(page);

      let totalPages = 1;
      try {
        const paginationItems = page.locator('[data-test-id="listing-pagination"] .page-item a.page-link, .pagination .page-item a.page-link, .pagination a.page-link');
        const pCount = await paginationItems.count();
        let maxPage = 1;
        for (let i = 0; i < pCount; i++) {
          const text = await paginationItems.nth(i).innerText();
          const num = parseInt(text.trim(), 10);
          if (!isNaN(num) && num > maxPage) {
            maxPage = num;
          }
        }
        totalPages = maxPage;
      } catch (e) {
        // ignore
      }
      console.log(`[SCRAPER] Total de páginas detectadas: ${totalPages}`);
      progress.totalPages = totalPages;
      writeProgress(progress);

      for (let currentPage = (resumePage || 1); currentPage <= totalPages; currentPage++) {
        await waitIfPaused();

        if (currentPage > 1) {
          await page.goto(searchUrl(specialty, city, currentPage), { waitUntil: "domcontentloaded", timeout: 45000 });
        }
        progress.page = currentPage;
        writeProgress(progress);

        // Collect profile links on this page
        const cardLinkSelector = '[data-test-id="result-item"] a.text-body, [data-id="result-item"] a.text-body, a.text-body[href*="/medico/"], a.text-body[href*="/clinica/"]';
        const links = page.locator(cardLinkSelector);
        const count = await links.count();

        const pageUrls: string[] = [];
        for (let i = 0; i < count; i++) {
          const href = await links.nth(i).getAttribute("href");
          if (href) {
            const fullUrl = href.startsWith("http") ? href : `https://www.doctoralia.com.br${href}`;
            if (!pageUrls.includes(fullUrl)) {
              pageUrls.push(fullUrl);
            }
          }
        }

        // Scrape each doctor on this page
        for (let i = 0; i < pageUrls.length; i++) {
          await waitIfPaused();
          const url = pageUrls[i];
          const itemIndex = i + 1;

          if (jobIdx === 0 && currentPage === resumePage && resumeItem && itemIndex < resumeItem) {
            console.log(`Página ${currentPage} - Item ${itemIndex} ignorado/pulado (resumo de coleta).`);
            continue;
          }

          const success = await scrapeProfile(page, url, city);
          if (success) {
            doctorsSavedCount++;
            console.log(`Página ${currentPage} - Item ${itemIndex} salvo: scrap dados/imagem ok e inserido no DB. Seguindo para o próximo...`);
          } else {
            console.log(`Página ${currentPage} - Item ${itemIndex} ignorado/falhou.`);
          }

          updateStatus(true, null, doctorsSavedCount, totalPages, currentPage);
          progress.doctorsSaved = doctorsSavedCount;
          writeProgress(progress);
          await sleep(1500); // Politeness delay
        }
      }

      progress.jobsDone = jobIdx + 1;
      writeProgress(progress);
    }
    progress.state = "done";
  } catch (error) {
    progress.state = "error";
    progress.lastError = error instanceof Error ? error.message : String(error);
    console.error("[SCRAPER] Fatal error during scraping session:", error);
  } finally {
    updateStatus(false, false, doctorsSavedCount, 0, 0);
    writeProgress(progress);
    await browser.close();
    await prisma.$disconnect();
    console.log(progress.state === "done" ? "[SCRAPER] Finished successfully!" : "[SCRAPER] Finished with error.");
  }
}

// Check if running directly via command line
if (require.main === module) {
  const args = process.argv.slice(2);
  // Várias cidades são separadas por ";" ou "|" — NÃO por vírgula, pois a vírgula
  // faz parte do formato "Cidade, UF" (antes "Angra dos Reis, RJ" virava duas
  // buscas: "Angra dos Reis" e "RJ", e a segunda varria o estado inteiro).
  const citiesArg = args[0] ? args[0].split(/[;|]/).map(c => c.trim()).filter(Boolean) : undefined;
  // Especialidades separadas por ";". Vazio = busca geral, sem filtro de especialidade.
  const specialtiesArg = args[1] ? args[1].split(";").map(c => c.trim()).filter(Boolean) : undefined;
  const startPageArg = args[2] ? parseInt(args[2], 10) : undefined;
  const startItemIndexArg = args[3] ? parseInt(args[3], 10) : undefined;

  runScraper(citiesArg, specialtiesArg, startPageArg, startItemIndexArg)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

export { runScraper };
