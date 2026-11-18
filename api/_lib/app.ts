import { randomInt } from 'node:crypto';
import { rank, scorePrediction } from '../../shared/scoring';
import { validatePlan, validatePrediction, validateSeats } from '../../shared/validation';
import type { Plan, SeatMap } from '../../shared/types';
import { newCode, newToken, requireAdmin, requireUser, createSession, sessionCookie, sha256, TOKEN_TTL_MS, getUser } from './auth';
import { parseCsv } from './csv';
import type { Deps } from './deps';
import { HttpError, json, readJson, str } from './http';
import { parsePrediction } from './parse';
import { getClosesAt, getParties, loadPredictions, loadResults, savePredictionQueries } from './repo';

type Handler = (req: Request, m: string[], deps: Deps) => Promise<Response>;
const routes: { method: string; re: RegExp; h: Handler }[] = [];
const route = (method: string, path: string, h: Handler) =>
  routes.push({ method, re: new RegExp(`^${path.replace(/:\w+/g, '([^/]+)')}$`), h });

const UUID = /^[0-9a-f-]{36}$/i;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newInvite = () => Array.from({ length: 8 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join('');
const isClosed = async (d: Deps) => d.now() >= (await getClosesAt(d.db));

// ───────── Config / sesión ─────────
route('GET', '/config', async (_r, _m, d) => {
  const closesAt = await getClosesAt(d.db);
  return json({ closesAt: closesAt.toISOString(), closed: d.now() >= closesAt, now: d.now().toISOString() });
});

route('POST', '/auth/request', async (req, _m, d) => {
  const email = str((await readJson(req)).email, 'email', 3, 200).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'email inválido');
  const recent = await d.db.query(
    'SELECT count(*)::int AS n FROM login_tokens WHERE email = $1 AND created_at > $2',
    [email, new Date(d.now().getTime() - 3600_000).toISOString()],
  );
  if (recent[0].n >= 5) throw new HttpError(429, 'Demasiados intentos, prueba más tarde');
  const token = newToken();
  const code = newCode();
  await d.db.query(
    'INSERT INTO login_tokens(token_hash, code_hash, email, created_at, expires_at) VALUES ($1,$2,$3,$4,$5)',
    [sha256(token), sha256(`${email}:${code}`), email, d.now().toISOString(), new Date(d.now().getTime() + TOKEN_TTL_MS).toISOString()],
  );
  const link = `${d.appUrl}/auth/verify?token=${token}`;
  await d.mailer(email, 'Tu acceso a WhatsHub', `Entra con este enlace (caduca en 15 min):\n${link}\n\nO introduce este código: ${code}`);
  return json({ ok: true });
});

route('POST', '/auth/verify', async (req, _m, d) => {
  const body = await readJson(req);
  const nowIso = d.now().toISOString();
  let email: string;
  if (typeof body.token === 'string') {
    const r = await d.db.query(
      `UPDATE login_tokens SET used_at = $2 WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2 RETURNING email`,
      [sha256(body.token), nowIso],
    );
    if (!r[0]) throw new HttpError(401, 'Enlace inválido o caducado');
    email = r[0].email;
  } else {
    email = str(body.email, 'email', 3, 200).toLowerCase();
    const code = str(body.code, 'code', 6, 6);
    const rows = await d.db.query(
      `SELECT token_hash, code_hash, attempts FROM login_tokens
       WHERE email = $1 AND used_at IS NULL AND expires_at > $2 ORDER BY created_at DESC LIMIT 1`,
      [email, nowIso],
    );
    const t = rows[0];
    if (!t || t.attempts >= 5) throw new HttpError(401, 'Código inválido o caducado');
    if (t.code_hash !== sha256(`${email}:${code}`)) {
      await d.db.query('UPDATE login_tokens SET attempts = attempts + 1 WHERE token_hash = $1', [t.token_hash]);
      throw new HttpError(401, 'Código inválido o caducado');
    }
    const used = await d.db.query(
      'UPDATE login_tokens SET used_at = $2 WHERE token_hash = $1 AND used_at IS NULL RETURNING 1 AS ok', [t.token_hash, nowIso]);
    if (!used[0]) throw new HttpError(401, 'Código inválido o caducado');
  }
  const u = await d.db.query(
    `INSERT INTO users(email, display_name) VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    [email, email.split('@')[0]],
  );
  const raw = await createSession(d, u[0].id);
  const user = await getUser(d, new Request('http://x', { headers: { cookie: `wh_session=${raw}` } }));
  return json({ user }, 200, { 'set-cookie': sessionCookie(d, raw) });
});

route('POST', '/auth/logout', async (req, _m, d) => {
  const m = (req.headers.get('cookie') ?? '').match(/wh_session=([^;]+)/);
  if (m) await d.db.query('DELETE FROM sessions WHERE id_hash = $1', [sha256(m[1])]);
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(d, null) });
});

route('GET', '/me', async (req, _m, d) => json({ user: await requireUser(d, req) }));

route('PATCH', '/me', async (req, _m, d) => {
  const u = await requireUser(d, req);
  const name = str((await readJson(req)).displayName, 'displayName', 1, 40);
  await d.db.query('UPDATE users SET display_name = $2 WHERE id = $1', [u.id, name]);
  return json({ user: { ...u, displayName: name } });
});

// ───────── Porra ─────────
route('GET', '/parties', async (_r, _m, d) => json({ parties: await getParties(d.db) }));

route('GET', '/prediction', async (req, _m, d) => {
  const u = await requireUser(d, req);
  return json({ prediction: (await loadPredictions(d.db, [u.id])).get(u.id) ?? null });
});

route('PUT', '/prediction', async (req, _m, d) => {
  const u = await requireUser(d, req);
  if (await isClosed(d)) throw new HttpError(403, 'La porra está cerrada');
  const pred = parsePrediction(await readJson(req));
  const errors = validatePrediction(pred, await getParties(d.db));
  if (errors.length) throw new HttpError(422, 'Porra inválida', { errors });
  await d.db.batch(savePredictionQueries(u.id, pred, d.now()));
  return json({ prediction: (await loadPredictions(d.db, [u.id])).get(u.id) });
});

// ───────── Ligas ─────────
route('POST', '/leagues', async (req, _m, d) => {
  const u = await requireUser(d, req);
  const name = str((await readJson(req)).name, 'name', 2, 60);
  for (let i = 0; i < 5; i++) {
    const code = newInvite();
    const r = await d.db.query(
      'INSERT INTO leagues(name, invite_code, owner_id) VALUES ($1,$2,$3) ON CONFLICT (invite_code) DO NOTHING RETURNING id, name, invite_code',
      [name, code, u.id],
    );
    if (r[0]) {
      await d.db.query('INSERT INTO league_members(league_id, user_id) VALUES ($1,$2)', [r[0].id, u.id]);
      return json({ league: { id: r[0].id, name: r[0].name, inviteCode: r[0].invite_code } }, 201);
    }
  }
  throw new HttpError(500, 'No se pudo generar el código');
});

route('POST', '/leagues/join', async (req, _m, d) => {
  const u = await requireUser(d, req);
  const code = str((await readJson(req)).code, 'code', 4, 20).toUpperCase();
  const r = await d.db.query('SELECT id, name, invite_code FROM leagues WHERE invite_code = $1', [code]);
  if (!r[0]) throw new HttpError(404, 'Código de liga no válido');
  await d.db.query('INSERT INTO league_members(league_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [r[0].id, u.id]);
  return json({ league: { id: r[0].id, name: r[0].name, inviteCode: r[0].invite_code } });
});

route('GET', '/leagues', async (req, _m, d) => {
  const u = await requireUser(d, req);
  const rows = await d.db.query(
    `SELECT l.id, l.name, l.invite_code, l.owner_id,
            (SELECT count(*)::int FROM league_members x WHERE x.league_id = l.id) AS member_count
     FROM leagues l JOIN league_members m ON m.league_id = l.id WHERE m.user_id = $1 ORDER BY l.created_at`,
    [u.id],
  );
  return json({ leagues: rows.map((r) => ({ id: r.id, name: r.name, inviteCode: r.invite_code, memberCount: r.member_count, isOwner: r.owner_id === u.id })) });
});

async function memberLeague(d: Deps, userId: string, leagueId: string) {
  if (!UUID.test(leagueId)) throw new HttpError(404, 'Liga no encontrada');
  const r = await d.db.query(
    `SELECT l.id, l.name, l.invite_code FROM leagues l JOIN league_members m ON m.league_id = l.id
     WHERE l.id = $1 AND m.user_id = $2`, [leagueId, userId]);
  if (!r[0]) throw new HttpError(404, 'Liga no encontrada');
  return r[0];
}

route('GET', '/leagues/:id', async (req, [id], d) => {
  const u = await requireUser(d, req);
  const league = await memberLeague(d, u.id, id);
  const [closesAt, members] = await Promise.all([
    getClosesAt(d.db),
    d.db.query(
      `SELECT u.id, u.display_name, u.email FROM league_members m JOIN users u ON u.id = m.user_id
       WHERE m.league_id = $1`, [id]),
  ]);
  const closed = d.now() >= closesAt;
  const preds = await loadPredictions(d.db, members.map((m) => m.id));
  const base = members.map((m) => ({
    userId: m.id, displayName: m.display_name ?? m.email.split('@')[0], hasPrediction: preds.has(m.id),
  }));
  const head = { id: league.id, name: league.name, inviteCode: league.invite_code };
  if (!closed) {
    // Antes del cierre no se revela nada de las porras: solo quién ha rellenado la suya.
    base.sort((a, b) => a.displayName.localeCompare(b.displayName));
    return json({ league: head, closed, closesAt: closesAt.toISOString(), members: base });
  }
  const results = await loadResults(d.db);
  const scored = base.filter((m) => m.hasPrediction).map((m) => ({ ...m, ...scorePrediction(preds.get(m.userId)!, results) }));
  const ranked = rank(scored);
  const rest = base.filter((m) => !m.hasPrediction).sort((a, b) => a.displayName.localeCompare(b.displayName));
  return json({
    league: head, closed, closesAt: closesAt.toISOString(),
    resultsLoaded: { seats: !!results.seats, pact: !!results.pact },
    members: [...ranked, ...rest],
  });
});

route('GET', '/leagues/:id/predictions/:userId', async (req, [id, userId], d) => {
  const u = await requireUser(d, req);
  await memberLeague(d, u.id, id);
  if (!(await isClosed(d))) throw new HttpError(403, 'Las porras se verán tras el cierre');
  if (!UUID.test(userId)) throw new HttpError(404, 'Participante no encontrado');
  const target = await d.db.query(
    `SELECT u.display_name, u.email FROM league_members m JOIN users u ON u.id = m.user_id
     WHERE m.league_id = $1 AND m.user_id = $2`, [id, userId]);
  if (!target[0]) throw new HttpError(404, 'Participante no encontrado');
  const pred = (await loadPredictions(d.db, [userId])).get(userId);
  if (!pred) throw new HttpError(404, 'Este participante no ha hecho porra');
  return json({
    user: { id: userId, displayName: target[0].display_name ?? target[0].email.split('@')[0] },
    prediction: pred, score: scorePrediction(pred, await loadResults(d.db)),
  });
});

route('DELETE', '/leagues/:id/members/me', async (req, [id], d) => {
  const u = await requireUser(d, req);
  await memberLeague(d, u.id, id);
  await d.db.batch([
    { text: 'DELETE FROM league_members WHERE league_id = $1 AND user_id = $2', params: [id, u.id] },
    { text: 'DELETE FROM leagues WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM league_members WHERE league_id = $1)', params: [id] },
  ]);
  return json({ ok: true });
});

// ───────── Admin (resultados vía CSV) ─────────
function resolveParty(parties: { id: string; shortName: string }[], key: string): string | null {
  const k = key.trim().toLowerCase();
  return parties.find((p) => p.id.toLowerCase() === k || p.shortName.toLowerCase() === k)?.id ?? null;
}

route('GET', '/admin/results', async (req, _m, d) => {
  await requireAdmin(d, req);
  return json({ results: await loadResults(d.db) });
});

route('PUT', '/admin/results/seats', async (req, _m, d) => {
  await requireAdmin(d, req);
  const dryRun = new URL(req.url).searchParams.get('dryRun') === '1';
  const parties = await getParties(d.db);
  const errors: string[] = [];
  const seats: SeatMap = Object.fromEntries(parties.map((p) => [p.id, 0]));
  const seen = new Set<string>();
  for (const [i, row] of parseCsv(await req.text()).entries()) {
    const id = resolveParty(parties, row.party ?? '');
    if (!id) { errors.push(`Fila ${i + 2}: partido desconocido "${row.party}" (los no listados van en Otros)`); continue; }
    if (seen.has(id)) { errors.push(`Fila ${i + 2}: partido repetido "${row.party}"`); continue; }
    seen.add(id);
    const n = Number(row.seats);
    if (!Number.isInteger(n)) { errors.push(`Fila ${i + 2}: escaños inválidos`); continue; }
    seats[id] = n;
  }
  if (errors.length === 0) errors.push(...validateSeats(seats, parties));
  if (errors.length) throw new HttpError(422, 'CSV inválido', { errors });
  if (!dryRun) {
    await d.db.batch([
      { text: 'DELETE FROM results_seats' },
      ...Object.entries(seats).map(([p, s]) => ({ text: 'INSERT INTO results_seats(party_id, seats) VALUES ($1,$2)', params: [p, s] })),
    ]);
  }
  return json({ ok: true, dryRun, seats });
});

route('PUT', '/admin/results/pact', async (req, _m, d) => {
  await requireAdmin(d, req);
  const dryRun = new URL(req.url).searchParams.get('dryRun') === '1';
  const parties = await getParties(d.db);
  const rows = parseCsv(await req.text());
  if (rows.length !== 1) throw new HttpError(422, 'CSV inválido', { errors: ['Debe haber exactamente una fila de datos'] });
  const row = rows[0];
  const errors: string[] = [];
  let plan: Plan = { kind: 'repeat' };
  if (row.kind === 'government') {
    const candidate = resolveParty(parties, row.candidate ?? '');
    if (!candidate) errors.push(`Candidato desconocido "${row.candidate}"`);
    const supporters: string[] = [];
    for (const s of (row.supporters ?? '').split('|').filter((x) => x.trim())) {
      const id = resolveParty(parties, s);
      if (!id) errors.push(`Apoyo desconocido "${s}"`); else supporters.push(id);
    }
    if (!errors.length) {
      plan = { kind: 'government', candidate: candidate!, supporters: [...new Set([candidate!, ...supporters])] };
      errors.push(...validatePlan(plan, parties, 'Pacto'));
    }
  } else if (row.kind !== 'repeat') errors.push('kind debe ser "government" o "repeat"');
  if (errors.length) throw new HttpError(422, 'CSV inválido', { errors });
  if (!dryRun) {
    await d.db.query(
      `INSERT INTO results_pact(id, kind, candidate_party_id, supporters) VALUES (1,$1,$2,$3)
       ON CONFLICT (id) DO UPDATE SET kind = EXCLUDED.kind, candidate_party_id = EXCLUDED.candidate_party_id, supporters = EXCLUDED.supporters`,
      [plan.kind, plan.kind === 'government' ? plan.candidate : null, plan.kind === 'government' ? plan.supporters : []],
    );
  }
  return json({ ok: true, dryRun, pact: plan });
});

// ───────── Entrada ─────────
export function createApp(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    try {
      const url = new URL(req.url);
      // En Vercel, un rewrite manda todo /api/* a la función y pasa la ruta original en `__p`.
      const forwarded = url.searchParams.get('__p');
      const path = (forwarded !== null ? `/${forwarded}` : url.pathname.replace(/^\/api/, '')).replace(/\/+$/, '') || '/';
      if (req.method !== 'GET') {
        // Defensa CSRF adicional a SameSite=Lax: el Origin, si viene, debe ser el de la app.
        const origin = req.headers.get('origin');
        if (origin && origin !== new URL(deps.appUrl).origin) throw new HttpError(403, 'Origen no permitido');
      }
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = path.match(r.re);
        if (m) return await r.h(req, m.slice(1).map(decodeURIComponent), deps);
      }
      throw new HttpError(404, 'No encontrado');
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
      console.error(e);
      return json({ error: 'Error interno' }, 500);
    }
  };
}
