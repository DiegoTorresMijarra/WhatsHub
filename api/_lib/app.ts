import { randomInt } from 'node:crypto';
import { rank, scorePrediction } from '../../shared/scoring';
import { validatePlan, validatePrediction, validateSeats } from '../../shared/validation';
import type { Plan, SeatMap } from '../../shared/types';
import { newCode, newToken, requireAdmin, requireUser, createSession, sessionCookie, sha256, TOKEN_TTL_MS, getUser } from './auth';
import { verifyCaptcha } from './captcha';
import { parseCsv } from './csv';
import { magicLinkEmail } from './emails';
import { fallbackPage, injectMeta } from './og';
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

// ───────── Versión ─────────
/** Versión del despliegue. La app la compara con la suya para saber si debe recargar. */
route('GET', '/version', async (_r, _m, d) => {
  const v = d.version ?? { commit: 'dev' };
  return json({
    commit: v.commit, short: v.commit === 'dev' ? 'dev' : v.commit.slice(0, 7),
    deploymentId: v.deploymentId ?? null, env: v.env ?? null,
  });
});

// ───────── Config / sesión ─────────
route('GET', '/config', async (_r, _m, d) => {
  const closesAt = await getClosesAt(d.db);
  return json({
    closesAt: closesAt.toISOString(), closed: d.now() >= closesAt, now: d.now().toISOString(),
    // Solo si el captcha está activo de verdad (hay clave secreta en el servidor).
    captchaSiteKey: d.captcha?.secret && d.captcha.siteKey ? d.captcha.siteKey : null,
    contactEmail: d.contactEmail || null,
  });
});

/** Campo trampa del formulario de acceso: invisible para personas; si llega relleno, es un bot. */
export const HONEYPOT_FIELD = 'website';

route('POST', '/auth/request', async (req, _m, d) => {
  const body = (await readJson(req)) ?? {};
  // Honeypot: respondemos como si todo fuera bien (el bot no aprende nada) pero no se envía nada.
  if (typeof body[HONEYPOT_FIELD] === 'string' && body[HONEYPOT_FIELD].trim()) return json({ ok: true });
  const email = str(body.email, 'email', 3, 200).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'email inválido');
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || null;
  const captcha = await verifyCaptcha(d.captcha, body.captchaToken, 'login', ip);
  if (captcha === 'failed') throw new HttpError(400, 'No hemos podido verificar que no eres un robot. Recarga la página e inténtalo de nuevo.');
  if (captcha === 'unavailable') throw new HttpError(503, 'La verificación anti-bots no responde. Inténtalo en un momento.');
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
  const known = await d.db.query('SELECT display_name FROM users WHERE email = $1 AND name_confirmed', [email]);
  const mail = magicLinkEmail({ link, code, name: known[0]?.display_name, ttlMin: TOKEN_TTL_MS / 60_000, appUrl: d.appUrl, contactEmail: d.contactEmail });
  await d.mailer(email, mail.subject, mail.text, mail.html);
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
  const body = await readJson(req);
  const next = { ...u };
  if ('displayName' in body) {
    next.displayName = str(body.displayName, 'nombre', 2, 40).replace(/\s+/g, ' ');
    next.nameConfirmed = true;
  }
  if ('votedPartyId' in body) {
    // null = no mostrar partido. «Otros» no es un partido concreto.
    if (body.votedPartyId === null) next.votedPartyId = null;
    else {
      const p = (await getParties(d.db)).find((x) => x.id === body.votedPartyId);
      if (!p || p.isOther) throw new HttpError(400, 'Partido no válido');
      next.votedPartyId = p.id;
    }
  }
  if (!('displayName' in body) && !('votedPartyId' in body)) throw new HttpError(400, 'Nada que actualizar');
  await d.db.query('UPDATE users SET display_name = $2, name_confirmed = $3, voted_party_id = $4 WHERE id = $1',
    [u.id, next.displayName, next.nameConfirmed, next.votedPartyId]);
  return json({ user: next });
});

// ───────── Porra ─────────
route('GET', '/parties', async (_r, _m, d) => json({ parties: await getParties(d.db) }));

route('GET', '/prediction', async (req, _m, d) => {
  const u = await requireUser(d, req);
  const [preds, meta] = await Promise.all([
    loadPredictions(d.db, [u.id]),
    d.db.query('SELECT updated_at FROM predictions WHERE user_id = $1', [u.id]),
  ]);
  return json({
    prediction: preds.get(u.id) ?? null,
    updatedAt: meta[0] ? new Date(meta[0].updated_at).toISOString() : null,
  });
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
  const body = await readJson(req);
  const name = str(body.name, 'name', 2, 60);
  const publicPredictions = body.publicPredictions === true;
  for (let i = 0; i < 5; i++) {
    const code = newInvite();
    const r = await d.db.query(
      `INSERT INTO leagues(name, invite_code, owner_id, public_predictions) VALUES ($1,$2,$3,$4)
       ON CONFLICT (invite_code) DO NOTHING RETURNING id, name, invite_code, public_predictions`,
      [name, code, u.id, publicPredictions],
    );
    if (r[0]) {
      await d.db.query('INSERT INTO league_members(league_id, user_id) VALUES ($1,$2)', [r[0].id, u.id]);
      return json({ league: { id: r[0].id, name: r[0].name, inviteCode: r[0].invite_code, publicPredictions: r[0].public_predictions } }, 201);
    }
  }
  throw new HttpError(500, 'No se pudo generar el código');
});

const INVITE_RE = /^[A-Z0-9]{4,20}$/;

async function leagueByCode(d: Deps, raw: string) {
  const code = raw.trim().toUpperCase();
  if (!INVITE_RE.test(code)) return null;
  const r = await d.db.query(
    `SELECT l.id, l.name, l.invite_code, l.public_predictions, o.display_name AS owner_name, o.email AS owner_email,
            (SELECT count(*)::int FROM league_members x WHERE x.league_id = l.id) AS member_count
     FROM leagues l JOIN users o ON o.id = l.owner_id WHERE l.invite_code = $1`, [code]);
  return r[0] ?? null;
}

/** Vista previa de una invitación (sin sesión: el código ya es el secreto). No revela emails ni el id. */
route('GET', '/leagues/preview/:code', async (req, [code], d) => {
  const l = await leagueByCode(d, code);
  if (!l) throw new HttpError(404, 'Código de liga no válido');
  const u = await getUser(d, req);
  const member = u
    ? !!(await d.db.query('SELECT 1 FROM league_members WHERE league_id = $1 AND user_id = $2', [l.id, u.id]))[0]
    : false;
  return json({
    league: {
      name: l.name, inviteCode: l.invite_code, memberCount: l.member_count, publicPredictions: l.public_predictions,
      ownerName: l.owner_name ?? l.owner_email.split('@')[0],
    },
    loggedIn: !!u, isMember: member, ...(member ? { leagueId: l.id } : {}),
  });
});

/** HTML de /join/:código con metadatos de la liga para la vista previa en WhatsApp/RRSS. */
route('GET', '/og/join/:code', async (_req, [code], d) => {
  const l = await leagueByCode(d, code);
  const base = d.appUrl.replace(/\/$/, '');
  const meta = l
    ? {
        title: `Únete a «${l.name}» · WhatsHub`,
        description: `${l.owner_name ?? 'Un amigo'} te invita a su liga de la porra del 29N. Reparte los 350 escaños, apuesta por el pacto y compite en la clasificación.`,
        url: `${base}/join/${l.invite_code}`, image: `${base}/og.png`,
      }
    : { title: 'WhatsHub · La porra del 29N', description: 'La porra de las elecciones generales del 29N con tus amigos.', url: base, image: `${base}/og.png` };
  const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=300' };
  try {
    if (!d.indexHtml) throw new Error('sin index');
    return new Response(injectMeta(await d.indexHtml(), meta), { headers });
  } catch {
    return new Response(fallbackPage(meta, `/unirse/${encodeURIComponent(code.toUpperCase())}`), { headers });
  }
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
    `SELECT l.id, l.name, l.invite_code, l.owner_id, l.public_predictions,
            (SELECT count(*)::int FROM league_members x WHERE x.league_id = l.id) AS member_count
     FROM leagues l JOIN league_members m ON m.league_id = l.id WHERE m.user_id = $1 ORDER BY l.created_at`,
    [u.id],
  );
  return json({ leagues: rows.map((r) => ({ id: r.id, name: r.name, inviteCode: r.invite_code, memberCount: r.member_count, isOwner: r.owner_id === u.id, publicPredictions: r.public_predictions })) });
});

async function memberLeague(d: Deps, userId: string, leagueId: string) {
  if (!UUID.test(leagueId)) throw new HttpError(404, 'Liga no encontrada');
  const r = await d.db.query(
    `SELECT l.id, l.name, l.invite_code, l.public_predictions, l.owner_id FROM leagues l JOIN league_members m ON m.league_id = l.id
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
      `SELECT u.id, u.display_name, u.email, u.voted_party_id FROM league_members m JOIN users u ON u.id = m.user_id
       WHERE m.league_id = $1`, [id]),
  ]);
  const closed = d.now() >= closesAt;
  const preds = await loadPredictions(d.db, members.map((m) => m.id));
  const base = members.map((m) => ({
    userId: m.id, displayName: m.display_name ?? m.email.split('@')[0], hasPrediction: preds.has(m.id),
    votedPartyId: m.voted_party_id ?? null,
  }));
  const head = {
    id: league.id, name: league.name, inviteCode: league.invite_code, publicPredictions: league.public_predictions,
    isOwner: league.owner_id === u.id,
  };
  if (!closed) {
    // Antes del cierre no hay puntos. En ligas privadas tampoco se revela nada de las porras (solo quién la ha
    // rellenado); en las públicas, cada porra se consulta aparte en /predictions/:userId.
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
  const league = await memberLeague(d, u.id, id);
  const closed = await isClosed(d);
  if (!closed && !league.public_predictions) throw new HttpError(403, 'Las porras se verán tras el cierre');
  if (!UUID.test(userId)) throw new HttpError(404, 'Participante no encontrado');
  const target = await d.db.query(
    `SELECT u.display_name, u.email, u.voted_party_id FROM league_members m JOIN users u ON u.id = m.user_id
     WHERE m.league_id = $1 AND m.user_id = $2`, [id, userId]);
  if (!target[0]) throw new HttpError(404, 'Participante no encontrado');
  const pred = (await loadPredictions(d.db, [userId])).get(userId);
  if (!pred) throw new HttpError(404, 'Este participante no ha hecho porra');
  return json({
    user: {
      id: userId, displayName: target[0].display_name ?? target[0].email.split('@')[0],
      votedPartyId: target[0].voted_party_id ?? null,
    },
    // Antes del cierre (liga pública) se ve la porra, pero aún no hay puntuación.
    prediction: pred, score: closed ? scorePrediction(pred, await loadResults(d.db)) : null,
  });
});

/** Ajustes de la liga (solo su creador): por ahora, si las porras son públicas antes del cierre. */
route('PATCH', '/leagues/:id', async (req, [id], d) => {
  const u = await requireUser(d, req);
  const league = await memberLeague(d, u.id, id);
  if (league.owner_id !== u.id) throw new HttpError(403, 'Solo el creador de la liga puede cambiarlo');
  const body = await readJson(req);
  if (typeof body.publicPredictions !== 'boolean') throw new HttpError(400, 'publicPredictions inválido');
  await d.db.query('UPDATE leagues SET public_predictions = $2 WHERE id = $1', [id, body.publicPredictions]);
  return json({ league: { id, publicPredictions: body.publicPredictions } });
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

// ───────── Admin (panel de consulta) ─────────
route('GET', '/admin/overview', async (req, _m, d) => {
  await requireAdmin(d, req);
  const [closesAt, counts, avgSeats, predIds, results, recent] = await Promise.all([
    getClosesAt(d.db),
    d.db.query(`SELECT
        (SELECT count(*)::int FROM users) AS users,
        (SELECT count(*)::int FROM users WHERE name_confirmed) AS named,
        (SELECT count(*)::int FROM predictions) AS predictions,
        (SELECT count(*)::int FROM leagues) AS leagues,
        (SELECT count(*)::int FROM league_members) AS memberships`),
    d.db.query(`SELECT party_id, round(avg(seats), 1)::float AS avg, min(seats)::int AS min, max(seats)::int AS max
                FROM prediction_seats GROUP BY party_id`),
    d.db.query('SELECT user_id FROM predictions'),
    loadResults(d.db),
    d.db.query(`SELECT u.id, u.email, u.display_name, u.voted_party_id, u.created_at, (p.user_id IS NOT NULL) AS has_prediction
                FROM users u LEFT JOIN predictions p ON p.user_id = u.id ORDER BY u.created_at DESC LIMIT 6`),
  ]);
  // Planes más repetidos (agregado anónimo).
  const preds = await loadPredictions(d.db, predIds.map((r) => r.user_id));
  const tally = (slot: 'planA' | 'planB') => {
    const m = new Map<string, { plan: Plan; count: number }>();
    for (const p of preds.values()) {
      const plan = p[slot];
      const key = plan.kind === 'repeat' ? 'repeat' : `${plan.candidate}:${[...new Set([plan.candidate, ...plan.supporters])].sort().join(',')}`;
      const cur = m.get(key) ?? { plan, count: 0 };
      cur.count++;
      m.set(key, cur);
    }
    return [...m.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  };
  const c = counts[0];
  return json({
    closesAt: closesAt.toISOString(), closed: d.now() >= closesAt,
    counts: { users: c.users, named: c.named, predictions: c.predictions, leagues: c.leagues, memberships: c.memberships },
    results: { seats: !!results.seats, pact: !!results.pact },
    avgSeats: Object.fromEntries(avgSeats.map((r) => [r.party_id, { avg: r.avg, min: r.min, max: r.max }])),
    topPlans: { A: tally('planA'), B: tally('planB') },
    recentUsers: recent.map((r) => ({
      id: r.id, email: r.email, displayName: r.display_name ?? r.email.split('@')[0],
      createdAt: new Date(r.created_at).toISOString(), hasPrediction: r.has_prediction,
      votedPartyId: r.voted_party_id ?? null,
    })),
  });
});

route('GET', '/admin/leagues', async (req, _m, d) => {
  await requireAdmin(d, req);
  const rows = await d.db.query(
    `SELECT l.id, l.name, l.invite_code, l.created_at, l.public_predictions, o.email AS owner_email, o.display_name AS owner_name,
            count(m.user_id)::int AS member_count, count(p.user_id)::int AS prediction_count
     FROM leagues l JOIN users o ON o.id = l.owner_id
     LEFT JOIN league_members m ON m.league_id = l.id
     LEFT JOIN predictions p ON p.user_id = m.user_id
     GROUP BY l.id, o.email, o.display_name ORDER BY l.created_at DESC`);
  return json({
    leagues: rows.map((r) => ({
      id: r.id, name: r.name, inviteCode: r.invite_code, createdAt: new Date(r.created_at).toISOString(),
      publicPredictions: r.public_predictions, owner: { email: r.owner_email, displayName: r.owner_name ?? r.owner_email.split('@')[0] },
      memberCount: r.member_count, predictionCount: r.prediction_count,
    })),
  });
});

route('GET', '/admin/leagues/:id', async (req, [id], d) => {
  await requireAdmin(d, req);
  if (!UUID.test(id)) throw new HttpError(404, 'Liga no encontrada');
  const l = await d.db.query(
    `SELECT l.id, l.name, l.invite_code, l.created_at, l.owner_id, l.public_predictions FROM leagues l WHERE l.id = $1`, [id]);
  if (!l[0]) throw new HttpError(404, 'Liga no encontrada');
  const [closesAt, members] = await Promise.all([
    getClosesAt(d.db),
    d.db.query(
      `SELECT u.id, u.email, u.display_name, u.voted_party_id, m.joined_at, p.updated_at
       FROM league_members m JOIN users u ON u.id = m.user_id LEFT JOIN predictions p ON p.user_id = u.id
       WHERE m.league_id = $1 ORDER BY m.joined_at`, [id]),
  ]);
  const closed = d.now() >= closesAt;
  const preds = closed ? await loadPredictions(d.db, members.map((m) => m.id)) : new Map();
  const results = closed ? await loadResults(d.db) : null;
  return json({
    league: {
      id: l[0].id, name: l[0].name, inviteCode: l[0].invite_code, createdAt: new Date(l[0].created_at).toISOString(),
      publicPredictions: l[0].public_predictions,
    },
    closed,
    members: members.map((m) => ({
      userId: m.id, email: m.email, displayName: m.display_name ?? m.email.split('@')[0],
      votedPartyId: m.voted_party_id ?? null, isOwner: m.id === l[0].owner_id, joinedAt: new Date(m.joined_at).toISOString(),
      predictionUpdatedAt: m.updated_at ? new Date(m.updated_at).toISOString() : null,
      ...(results && preds.has(m.id) ? { score: scorePrediction(preds.get(m.id)!, results) } : {}),
    })),
  });
});

route('GET', '/admin/users', async (req, _m, d) => {
  await requireAdmin(d, req);
  const rows = await d.db.query(
    `SELECT u.id, u.email, u.display_name, u.name_confirmed, u.voted_party_id, u.created_at, p.updated_at,
            coalesce(array_agg(l.name ORDER BY l.name) FILTER (WHERE l.id IS NOT NULL), '{}') AS leagues
     FROM users u LEFT JOIN predictions p ON p.user_id = u.id
     LEFT JOIN league_members m ON m.user_id = u.id LEFT JOIN leagues l ON l.id = m.league_id
     GROUP BY u.id, p.updated_at ORDER BY u.created_at DESC`);
  return json({
    users: rows.map((r) => ({
      id: r.id, email: r.email, displayName: r.display_name ?? r.email.split('@')[0], nameConfirmed: r.name_confirmed,
      votedPartyId: r.voted_party_id ?? null, isAdmin: d.adminEmails.includes(r.email), createdAt: new Date(r.created_at).toISOString(),
      predictionUpdatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null, leagues: r.leagues,
    })),
  });
});

// ───────── Entrada ─────────
export function createApp(deps: Deps) {
  const commit = deps.version?.commit ?? 'dev';
  return async (req: Request): Promise<Response> => {
    const res = await dispatch(req);
    // Cada respuesta anuncia la versión desplegada: la app detecta así que hay una nueva sin sondear.
    res.headers.set('x-app-version', commit);
    return res;
  };

  async function dispatch(req: Request): Promise<Response> {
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
  }
}
