// Aplica db/schema.sql. Usa la conexión DIRECTA (sin pooler), como recomienda Neon para migraciones.
//   npx tsx scripts/migrate.mts            (lee DATABASE_URL_UNPOOLED, o DATABASE_URL)
import { readFileSync } from 'node:fs';
import { createDb, splitSql } from '../api/_lib/db';

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL_UNPOOLED / DATABASE_URL');
const db = createDb(url);
const stmts = splitSql(readFileSync('db/schema.sql', 'utf8'));
for (const s of stmts) await db.query(s);
console.log(`Esquema aplicado (${stmts.length} sentencias)`);
const t = await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1");
console.log('Tablas:', t.map((r) => r.table_name).join(', '));
process.exit(0);
