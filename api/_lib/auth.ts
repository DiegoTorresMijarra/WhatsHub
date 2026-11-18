import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { Deps } from './deps';
import { HttpError } from './http';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

const COOKIE = 'wh_session';
const SESSION_MS = 30 * 24 * 3600 * 1000;
export const TOKEN_TTL_MS = 15 * 60 * 1000;

export interface User {
  id: string; email: string; displayName: string; nameConfirmed: boolean; votedPartyId: string | null; isAdmin: boolean;
}

export function sessionCookie(deps: Deps, raw: string | null): string {
  const base = `${COOKIE}=${raw ?? ''}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${raw ? SESSION_MS / 1000 : 0}`;
  return deps.secureCookie ? `${base}; Secure` : base;
}

export async function createSession(deps: Deps, userId: string): Promise<string> {
  const raw = newToken();
  await deps.db.query('INSERT INTO sessions(id_hash, user_id, expires_at) VALUES ($1,$2,$3)', [
    sha256(raw), userId, new Date(deps.now().getTime() + SESSION_MS).toISOString(),
  ]);
  return raw;
}

function readCookie(req: Request): string | null {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

export async function getUser(deps: Deps, req: Request): Promise<User | null> {
  const raw = readCookie(req);
  if (!raw) return null;
  const rows = await deps.db.query(
    `SELECT u.id, u.email, u.display_name, u.name_confirmed, u.voted_party_id FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id_hash = $1 AND s.expires_at > $2`,
    [sha256(raw), deps.now().toISOString()],
  );
  if (!rows[0]) return null;
  const { id, email, display_name, name_confirmed, voted_party_id } = rows[0];
  return {
    id, email, displayName: display_name ?? email.split('@')[0], nameConfirmed: !!name_confirmed,
    votedPartyId: voted_party_id ?? null,
    isAdmin: deps.adminEmails.includes(email),
  };
}

export async function requireUser(deps: Deps, req: Request): Promise<User> {
  const u = await getUser(deps, req);
  if (!u) throw new HttpError(401, 'No autenticado');
  return u;
}

export async function requireAdmin(deps: Deps, req: Request): Promise<User> {
  const u = await requireUser(deps, req);
  if (!u.isAdmin) throw new HttpError(403, 'Solo administradores');
  return u;
}
