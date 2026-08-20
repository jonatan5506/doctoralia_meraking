export const SPECIALTIES_ENUM = [
  "Alergista",
  "Alergista pediátrico",
  "Anátomopatologista",
  "Anestesiologista",
  "Angiologista",
  "Cardiologista",
  "Cardiologista pediátrico",
  "Cirurgião bariátrico",
  "Cirurgião buco-maxilo-facial",
  "Cirurgião cardiovascular",
  "Cirurgião cranio-maxilo-facial",
  "Cirurgião da mão",
  "Cirurgião de cabeça e pescoço",
  "Cirurgião do aparelho digestivo",
  "Cirurgião geral",
  "Cirurgião oncológico",
  "Cirurgião pediátrico",
  "Cirurgião plástico",
  "Cirurgião torácico",
  "Cirurgião vascular",
  "Coloproctologista",
  "Dentista",
  "Dermatologista",
  "Educador físico",
  "Endocrinologista",
  "Endocrinologista pediátrico",
  "Endoscopista",
  "Enfermeiro",
  "Especialista em Administração em Saúde",
  "Especialista em Biomedicina",
  "Especialista em Clínica Médica",
  "Especialista em Diagnóstico por imagem",
  "Especialista em Dor",
  "Especialista em Harmonização orofacial",
  "Especialista em Medicina do adolescente",
  "Especialista em Medicina Estética",
  "Especialista em Medicina Física e Reabilitação",
  "Especialista em Medicina Nuclear",
  "Especialista em Medicina Preventiva",
  "Especialista em Reprodução Humana",
  "Especialista em Ultrassonografia",
  "Fisioterapeuta",
  "Fonoaudiólogo",
  "Gastroenterologista",
  "Gastroenterologista pediátrico",
  "Generalista",
  "Geneticista",
  "Geriatra",
  "Ginecologista",
  "Hematologista",
  "Hematologista pediátrico",
  "Hepatologista",
  "Homeopata",
  "Infectologista",
  "Infectologista pediátrico",
  "Intensivista",
  "Internista",
  "Mastologista",
  "Médico Acupunturista",
  "Médico clínico geral",
  "Médico de família",
  "Médico de tráfego",
  "Médico do esporte",
  "Médico do Sono",
  "Médico do trabalho",
  "Médico hiperbarista",
  "Médico perito",
  "Nefrologista",
  "Nefrologista pediátrico",
  "Neurocirurgião",
  "Neurofisiologista",
  "Neurologista",
  "Neurologista pediátrico",
  "Nutricionista",
  "Nutrólogo",
  "Odontopediatra",
  "Oftalmologista",
  "Oncologista",
  "Ortodontista",
  "Ortopedista - Traumatologista",
  "Osteopata",
  "Otorrino",
  "Patologista clínico",
  "Pediatra",
  "Pneumologista",
  "Pneumologista pediátrico",
  "Podologista",
  "Psicanalista",
  "Psicólogo",
  "Psicopedagogo",
  "Psiquiatra",
  "Quiropraxista",
  "Radiologista",
  "Radioterapeuta",
  "Reumatologista",
  "Reumatologista pediátrico",
  "Sexólogo",
  "Terapeuta complementar",
  "Terapeuta ocupacional",
  "Urologista"
];

function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function matchSpecialty(scrapedSpec: string): string {
  const normScraped = normalizeText(scrapedSpec);
  if (!normScraped) return "Médico";

  // 1. Direct match (normalized)
  for (const spec of SPECIALTIES_ENUM) {
    if (normalizeText(spec) === normScraped) {
      return spec;
    }
  }

  // 2. Check dictionary mapping of typical search values / variations to our enum
  const commonMappings: { [key: string]: string } = {
    "cardiologia": "Cardiologista",
    "cardiologia pediatrica": "Cardiologista pediátrico",
    "pediatria": "Pediatra",
    "dermatologia": "Dermatologista",
    "ginecologia": "Ginecologista",
    "ginecologia e obstetricia": "Ginecologista",
    "ortopedia": "Ortopedista - Traumatologista",
    "traumatologia": "Ortopedista - Traumatologista",
    "ortopedia e traumatologia": "Ortopedista - Traumatologista",
    "urologia": "Urologista",
    "neurologia": "Neurologista",
    "neurocirurgia": "Neurocirurgião",
    "psiquiatria": "Psiquiatra",
    "psicologia": "Psicólogo",
    "nutricao": "Nutricionista",
    "endocrinologia": "Endocrinologista",
    "gastroenterologia": "Gastroenterologista",
    "otorrinolaringologia": "Otorrino",
    "oftalmologia": "Oftalmologista",
    "cirurgia geral": "Cirurgião geral",
    "cirurgia plastica": "Cirurgião plástico",
    "cirurgia vascular": "Cirurgião vascular",
    "cirurgia cardiovascular": "Cirurgião cardiovascular",
    "cirurgia pediatrica": "Cirurgião pediátrico",
    "cirurgia do aparelho digestivo": "Cirurgião do aparelho digestivo",
    "clinica medica": "Especialista em Clínica Médica",
    "geriatria": "Geriatra",
    "infectologia": "Infectologista",
    "pneumologia": "Pneumologista",
    "reumatologia": "Reumatologista",
    "nefrologia": "Nefrologista",
    "hematologia": "Hematologista",
    "mastologia": "Mastologista",
    "oncologia": "Oncologista",
    "oncologia clinica": "Oncologista",
    "alergia e imunologia": "Alergista",
    "alergologia": "Alergista",
    "anestesiologia": "Anestesiologista",
    "fisioterapia": "Fisioterapeuta",
    "fonoaudiologia": "Fonoaudiólogo",
    "acupuntura": "Médico Acupunturista",
    "medicina do trabalho": "Médico do trabalho",
    "medicina do esporte": "Médico do esporte",
    "radiologia": "Radiologista",
    "radiologia e diagnostico por imagem": "Radiologista",
    "ultrassonografia": "Especialista em Ultrassonografia",
    "coloproctologia": "Coloproctologista",
    "odontologia": "Dentista",
    "ortodontia": "Ortodontista",
    "odontopediatria": "Odontopediatra",
    "homeopatia": "Homeopata",
    "terapia ocupacional": "Terapeuta ocupacional",
    "alergista": "Alergista",
    "alergista pediatrico": "Alergista pediátrico",
    "anestesiologista": "Anestesiologista",
    "cardiologista": "Cardiologista",
    "cardiologista pediatrico": "Cardiologista pediátrico",
    "dentista": "Dentista",
    "dermatologista": "Dermatologista",
    "endocrinologista": "Endocrinologista",
    "fisioterapeuta": "Fisioterapeuta",
    "gastroenterologista": "Gastroenterologista",
    "geriatra": "Geriatra",
    "ginecologista": "Ginecologista",
    "infectologista": "Infectologista",
    "neurologista": "Neurologista",
    "nutricionista": "Nutricionista",
    "nutrologo": "Nutrólogo",
    "oftalmologista": "Oftalmologista",
    "oncologista": "Oncologista",
    "ortopedista": "Ortopedista - Traumatologista",
    "otorrino": "Otorrino",
    "pediatra": "Pediatra",
    "psicologo": "Psicólogo",
    "psiquiatra": "Psiquiatra",
    "reumatologista": "Reumatologista",
    "urologista": "Urologista"
  };

  const directMap = commonMappings[normScraped];
  if (directMap) return directMap;

  // 3. Substring match
  for (const spec of SPECIALTIES_ENUM) {
    const normSpec = normalizeText(spec);
    if (normSpec.includes(normScraped) || normScraped.includes(normSpec)) {
      return spec;
    }
  }

  // 4. Prefix match (first 6 characters)
  if (normScraped.length >= 6) {
    const prefix = normScraped.substring(0, 6);
    for (const spec of SPECIALTIES_ENUM) {
      if (normalizeText(spec).startsWith(prefix)) {
        return spec;
      }
    }
  }

  return "Médico"; 
}
