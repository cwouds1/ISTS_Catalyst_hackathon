import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbPath = process.env.DB_PATH || join(root, "server", "data", "app.db");
mkdirSync(dirname(dbPath), { recursive: true });

export const dataDir = dirname(dbPath);           // uploads live next to the database that is in use
export const db = new DatabaseSync(dbPath);
db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");

// Apply numbered migrations once each.
const dir = join(root, "server", "migrations");
const applied = new Set();
try { for (const r of db.prepare("SELECT name FROM schema_migrations").all()) applied.add(r.name); } catch {}
for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  const name = f.replace(/\.sql$/, "");
  if (applied.has(name)) continue;
  db.exec("BEGIN");
  try { db.exec(readFileSync(join(dir, f), "utf8")); db.exec("COMMIT"); console.log("migrated", name); }
  catch (e) { db.exec("ROLLBACK"); throw e; }
}
