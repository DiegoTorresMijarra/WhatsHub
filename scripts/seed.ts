// Uso: DATABASE_URL=... npx tsx scripts/seed.ts [db/seed/parties.csv]
import { readFileSync } from 'node:fs';
import { neonDb } from '../api/_lib/db';
import { seedParties } from '../api/_lib/seed';

const n = await seedParties(neonDb(process.env.DATABASE_URL!), readFileSync(process.argv[2] ?? 'db/seed/parties.csv', 'utf8'));
console.log(`${n} partidos cargados`);
