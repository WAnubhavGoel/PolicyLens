import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma CLI migrations should use Neon's direct URL when available.
// Falling back to DATABASE_URL keeps single-URL setups working.
const migrationUrl = process.env.DIRECT_URL || process.env.DATABASE_URL || "";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: migrationUrl,
  },
});
