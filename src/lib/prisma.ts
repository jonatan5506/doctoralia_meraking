import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient;
  prismaLocal: PrismaClient | null | undefined;
};

function createPrismaClient(connectionString: string) {
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not defined in environment variables`);
  return value;
}

// Banco principal (Neon): leituras e gravações.
export const prisma: PrismaClient =
  globalForPrisma.prisma || createPrismaClient(requireEnv("DATABASE_URL"));

// Banco local (opcional): recebe as mesmas gravações. Sem LOCAL_DATABASE_URL, fica null.
export const prismaLocal: PrismaClient | null = process.env.LOCAL_DATABASE_URL
  ? globalForPrisma.prismaLocal || createPrismaClient(process.env.LOCAL_DATABASE_URL)
  : null;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaLocal = prismaLocal;
}
