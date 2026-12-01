import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` needs no database; migrate fails clearly if DATABASE_URL is unset.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
