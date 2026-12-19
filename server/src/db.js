// The database is ONE JSON FILE: server/data/database.json (override the path with DB_PATH).
// Every table is stored in it as a list of rows, and it is the only thing kept on disk.
// To keep the existing queries, constraints and triggers working, an in-memory SQL engine is filled from the file at start
// and the file is rewritten (atomically, with a .bak of the previous version) shortly after every change.
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const dbPath = process.env.DB_PATH || join(root, "server", "data", "database.json");
export const dataDir = dirname(dbPath);          // uploaded photos live next to the database file
mkdirSync(dataDir, { recursive: true });

const sql = new DatabaseSync(":memory:");
sql.exec("PRAGMA foreign_keys = ON;");

// ---- schema (built fresh in memory every start) ----
const migDir = join(root, "server", "migrations");
for (const f of readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort()) {
  sql.exec("BEGIN");
  try { sql.exec(readFileSync(join(migDir, f), "utf8")); sql.exec("COMMIT"); }
  catch (e) { sql.exec("ROLLBACK"); throw e; }
}

// ---- load the JSON file into the engine ----
const SKIP = new Set(["schema_migrations"]);
const tableNames = () => sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name).filter((n) => !SKIP.has(n));
function readFileDb() {
  let broken = null;
  for (const f of [dbPath, dbPath + ".bak"]) {
    if (!existsSync(f)) continue;
    try {
      const j = JSON.parse(readFileSync(f, "utf8"));
      if (j && typeof j.tables === "object" && j.tables) { if (f !== dbPath) console.error(`WARNING: ${dbPath} was unreadable, restored from ${f}`); return j; }
      broken = `${f} has no "tables"`;
    } catch (e) { broken = `${f}: ${e.message}`; }
  }
  if (broken) throw new Error(`The database file can't be read (${broken}). Fix or remove it; the server will not overwrite it.`);
  return null;     // no file yet: a brand-new, empty database
}
let loading = true;
{
  const j = readFileDb();
  if (j) {
    const have = new Set(tableNames());
    // categories and tasks first, users last: loading ratings fires a totals trigger, and loading users afterwards puts the saved totals back
    const order = ["categories", "tasks", ...[...have].filter((n) => !["categories", "tasks", "users"].includes(n)), "users"];
    sql.exec("PRAGMA foreign_keys = OFF;");
    sql.exec("BEGIN");
    try {
      for (const n of order) {
        const rows = j.tables[n]; if (!have.has(n) || !Array.isArray(rows)) continue;
        const cols = new Set(sql.prepare(`PRAGMA table_info("${n}")`).all().map((c) => c.name));
        sql.exec(`DELETE FROM "${n}"`);
        for (const row of rows) {
          const keys = Object.keys(row).filter((k) => cols.has(k));
          sql.prepare(`INSERT INTO "${n}"(${keys.map((k) => `"${k}"`).join(",")}) VALUES(${keys.map(() => "?").join(",")})`).run(...keys.map((k) => row[k]));
        }
      }
      sql.exec("COMMIT");
    } catch (e) { sql.exec("ROLLBACK"); throw e; }
    sql.exec("PRAGMA foreign_keys = ON;");
  }
}

// ---- save: every table -> the JSON file ----
let timer = null, last = null;
function save() {
  clearTimeout(timer); timer = null;
  const names = tableNames().sort((a, b) => (a === "users" ? -1 : b === "users" ? 1 : a.localeCompare(b)));   // users first: easiest to read
  const tables = {}; for (const n of names) tables[n] = sql.prepare(`SELECT * FROM "${n}"`).all();
  const body = JSON.stringify(tables);
  if (body === last) return;                    // nothing changed
  const text = JSON.stringify({ format: 1, savedAt: new Date().toISOString(), tables }, null, 1) + "\n";
  const tmp = dbPath + ".tmp";
  writeFileSync(tmp, text);                     // write the new copy beside it, keep the previous one as .bak, then swap
  if (existsSync(dbPath)) copyFileSync(dbPath, dbPath + ".bak");
  renameSync(tmp, dbPath);
  last = body;
}
const dirty = () => { if (!loading && !timer) timer = setTimeout(() => { try { save(); } catch (e) { console.error("database save failed:", e.message); } }, 100); };

// Same calls the rest of the server already uses: db.prepare(sql).run/get/all and db.exec(sql)
export const db = {
  prepare(q) {
    const st = sql.prepare(q);
    return { run: (...a) => { const r = st.run(...a); dirty(); return r; }, get: (...a) => st.get(...a), all: (...a) => st.all(...a) };
  },
  exec(q) { sql.exec(q); if (!/^\s*(BEGIN|SAVEPOINT)/i.test(q)) dirty(); },
};

loading = false;
save();                                          // a new database file is created at once; an existing one is brought up to date
// never lose the last changes when the server is stopped
const flush = () => { if (timer) { try { save(); } catch {} } };
process.on("exit", flush);
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => { flush(); process.exit(0); });
