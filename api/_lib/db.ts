import { neon } from '@neondatabase/serverless';
import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';

export interface Q { text: string; params?: unknown[] }

/** Abstracción mínima de acceso a datos (Neon pg / Neon HTTP / PGlite en tests). */
export interface Db {
  query<T = any>(text: string, params?: unknown[]): Promise<T[]>;
  /** Ejecuta varias sentencias de forma atómica. */
  batch(queries: Q[]): Promise<void>;
}

/**
 * Producción en Vercel (recomendado por Neon): node-postgres + Fluid compute.
 * Usar la URL *pooled* (DATABASE_URL). El pool se reutiliza entre invocaciones.
 */
export function pgDb(url: string, opts: { max?: number; vercel?: boolean } = {}): Db & { end(): Promise<void> } {
  const pool = new pg.Pool({ connectionString: url, max: opts.max ?? 10 });
  if (opts.vercel) attachDatabasePool(pool);
  return {
    async query(text, params = []) {
      return (await pool.query(text, params)).rows;
    },
    async batch(queries) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const q of queries) await client.query(q.text, q.params ?? []);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    end: () => pool.end(),
  };
}

/** SQL sobre HTTPS (sin conexiones TCP). Útil donde solo hay salida 443 o runtimes edge. */
export function neonHttpDb(url: string): Db {
  const sql = neon(url);
  return {
    async query(text, params = []) {
      return (await sql.query(text, params)) as any[];
    },
    async batch(queries) {
      await sql.transaction((txn) => queries.map((q) => txn.query(q.text, q.params ?? [])));
    },
  };
}

/**
 * Elige driver: `DB_DRIVER=pg|http`. Por defecto `pg` en Vercel (VERCEL=1) y `http` fuera,
 * porque fuera de Vercel no siempre se puede abrir TCP hacia Postgres.
 */
export function createDb(url: string, env: Record<string, string | undefined> = process.env): Db {
  const driver = env.DB_DRIVER ?? (env.VERCEL ? 'pg' : 'http');
  return driver === 'pg' ? pgDb(url, { vercel: !!env.VERCEL }) : neonHttpDb(url);
}

/** Divide un .sql en sentencias (el esquema no usa funciones ni $$). */
export function splitSql(sql: string): string[] {
  return sql
    .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
    .split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
}
