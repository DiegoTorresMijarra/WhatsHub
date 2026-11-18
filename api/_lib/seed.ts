import { parseCsv } from './csv';
import type { Db } from './db';

/** Carga/actualiza la lista congelada de partidos. Se rechaza si ya hay porras. */
export async function seedParties(db: Db, csv: string): Promise<number> {
  const existing = await db.query('SELECT count(*)::int AS n FROM predictions');
  if (existing[0].n > 0) throw new Error('Ya hay porras guardadas: la lista de partidos está congelada');
  const rows = parseCsv(csv);
  await db.batch(rows.map((r) => ({
    text: `INSERT INTO parties(id, short_name, name, candidate, cis_pct, sort, is_other)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO UPDATE SET short_name=EXCLUDED.short_name, name=EXCLUDED.name,
             candidate=EXCLUDED.candidate, cis_pct=EXCLUDED.cis_pct, sort=EXCLUDED.sort, is_other=EXCLUDED.is_other`,
    params: [r.id, r.short_name, r.name, r.candidate || null, Number(r.cis_pct || 0), Number(r.sort || 0), r.is_other === 'true'],
  })));
  return rows.length;
}
