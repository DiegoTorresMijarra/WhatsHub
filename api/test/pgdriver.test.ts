import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pgDb, splitSql } from '../_lib/db';

// El driver de producción (node-postgres) contra un servidor con protocolo Postgres real.
let server: PGLiteSocketServer;
let db: ReturnType<typeof pgDb>;

beforeAll(async () => {
  const pglite = new PGlite();
  server = new PGLiteSocketServer({ db: pglite, port: 54329, host: '127.0.0.1' });
  await server.start();
  db = pgDb('postgres://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable', { max: 1 });
  for (const s of splitSql(readFileSync('db/schema.sql', 'utf8'))) await db.query(s);
});
afterAll(async () => { await db.end(); await server.stop(); });

describe('pgDb (node-postgres)', () => {
  it('splitSql separa las 15 sentencias del esquema', () => {
    expect(splitSql(readFileSync('db/schema.sql', 'utf8'))).toHaveLength(15);
  });
  it('query con parámetros', async () => {
    const r = await db.query('SELECT $1::int + 1 AS n', [41]);
    expect(r[0].n).toBe(42);
  });
  it('batch confirma todo si va bien', async () => {
    await db.batch([
      { text: "INSERT INTO parties(id, short_name, name) VALUES ($1,'A','A')", params: ['a'] },
      { text: "INSERT INTO parties(id, short_name, name) VALUES ($1,'B','B')", params: ['b'] },
    ]);
    expect((await db.query('SELECT count(*)::int n FROM parties'))[0].n).toBe(2);
  });
  it('batch hace rollback completo si una sentencia falla', async () => {
    await expect(db.batch([
      { text: "INSERT INTO parties(id, short_name, name) VALUES ($1,'C','C')", params: ['c'] },
      { text: "INSERT INTO parties(id, short_name, name) VALUES ($1,'A','A')", params: ['a'] }, // PK duplicada
    ])).rejects.toThrow();
    expect((await db.query("SELECT count(*)::int n FROM parties WHERE id='c'"))[0].n).toBe(0);
    // la conexión sigue sana tras el rollback
    expect((await db.query('SELECT 1 AS ok'))[0].ok).toBe(1);
  });
});
