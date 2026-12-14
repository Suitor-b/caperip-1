import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

type Db = ReturnType<typeof drizzle<typeof schema>>;

let binding: D1Database | null = null;
let _db: Db | null = null;

// Called from hooks.server.ts on every request with the platform D1 binding.
// Drizzle's D1 adapter is cheap, but we still memoize per isolate.
export function bindDb(database: D1Database): void {
  if (binding === database && _db) return;
  binding = database;
  _db = null;
}

export function getDb(): Db {
  if (!binding) throw new Error("D1 binding is not initialized");
  _db ??= drizzle(binding, { schema });
  return _db;
}

// lazy so importing this doesn't need a binding at build time
export const db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = getDb();
    const value = real[prop as keyof Db];
    return typeof value === "function" ? value.bind(real) : value;
  },
});
