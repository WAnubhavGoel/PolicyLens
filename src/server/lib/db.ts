import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getDatabaseUrl } from "./config";

const globalForPrisma = globalThis as {
  policylensPrisma?: PrismaClient;
};

function createPrismaClient(connectionString: string): PrismaClient {
  // Keep the pool small so serverless instances do not exhaust Neon connections.
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export function getPrisma(): PrismaClient {
  if (globalForPrisma.policylensPrisma) {
    return globalForPrisma.policylensPrisma;
  }

  const connectionString = getDatabaseUrl();

  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const prisma = createPrismaClient(connectionString);
  globalForPrisma.policylensPrisma = prisma;
  return prisma;
}
