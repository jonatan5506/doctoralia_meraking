import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient;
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

export const prisma: PrismaClient =
  globalForPrisma.prisma || createPrismaClient(requireEnv("DATABASE_URL"));

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
