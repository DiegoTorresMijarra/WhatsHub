import { neon } from '@neondatabase/serverless';

export interface Q { text: string; params?: unknown[] }

/** Abstracción mínima: Neon en producción, PGlite en tests. */
export interface Db {
  query<T = any>(text: string, params?: unknown[]): Promise<T[]>;
  /** Ejecuta varias sentencias de forma atómica. */
  batch(queries: Q[]): Promise<void>;
}

export function neonDb(url: string): Db {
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
