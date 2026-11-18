import { describe, expect, it } from 'vitest';
import { CLOSES, goodPrediction, setup } from './helpers';

describe('enrutado en Vercel (rewrite → /api/handler?__p=ruta)', () => {
  it('resuelve rutas profundas a partir de __p', async () => {
    const { call } = await setup();
    expect((await call('GET', '/handler?__p=config')).status).toBe(200);
    const r = await call('POST', '/handler?__p=auth/logout');
    expect(r.status).toBe(200);
    expect((await call('GET', '/handler?__p=leagues/no-existe')).status).toBe(401);
  });
});

describe('auth', () => {
  it('enlace mágico crea sesión; el token es de un solo uso', async () => {
    const { call, mails } = await setup();
    await call('POST', '/auth/request', { body: { email: 'A@x.es' } });
    const token = mails[0].text.match(/token=([\w-]+)/)![1];
    const ok = await call('POST', '/auth/verify', { body: { token } });
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe('a@x.es');
    expect(ok.headers.get('set-cookie')).toMatch(/HttpOnly/);
    expect((await call('POST', '/auth/verify', { body: { token } })).status).toBe(401);
  });
  it('código de 6 dígitos y bloqueo tras 5 fallos', async () => {
    const { call, mails } = await setup();
    await call('POST', '/auth/request', { body: { email: 'a@x.es' } });
    const code = mails[0].text.match(/código: (\d{6})/)![1];
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await call('POST', '/auth/verify', { body: { email: 'a@x.es', code: wrong } })).status).toBe(401);
    expect((await call('POST', '/auth/verify', { body: { email: 'a@x.es', code } })).status).toBe(401);
  });
  it('el correo saluda por el nombre solo si ya lo eligió', async () => {
    const { call, login, mails } = await setup();
    const c = await login('a@x.es');
    expect(mails.at(-1)!.text).toMatch(/^Hola:/);
    await call('PATCH', '/me', { cookie: c, body: { displayName: 'Ana' } });
    await call('POST', '/auth/request', { body: { email: 'a@x.es' } });
    expect(mails.at(-1)!.text).toMatch(/^Hola, Ana:/);
  });
  it('token caducado', async () => {
    const { call, mails, state } = await setup();
    await call('POST', '/auth/request', { body: { email: 'a@x.es' } });
    state.now = new Date(state.now.getTime() + 16 * 60_000);
    const token = mails[0].text.match(/token=([\w-]+)/)![1];
    expect((await call('POST', '/auth/verify', { body: { token } })).status).toBe(401);
  });
  it('rate limit: 5 solicitudes por hora', async () => {
    const { call } = await setup();
    for (let i = 0; i < 5; i++) expect((await call('POST', '/auth/request', { body: { email: 'a@x.es' } })).status).toBe(200);
    expect((await call('POST', '/auth/request', { body: { email: 'a@x.es' } })).status).toBe(429);
  });
  it('rutas protegidas sin sesión → 401 y logout invalida', async () => {
    const { call, login } = await setup();
    expect((await call('GET', '/me')).status).toBe(401);
    const c = await login('a@x.es');
    expect((await call('GET', '/me', { cookie: c })).status).toBe(200);
    await call('POST', '/auth/logout', { cookie: c });
    expect((await call('GET', '/me', { cookie: c })).status).toBe(401);
  });
});

describe('porra', () => {
  it('guarda, relee y edita (reemplaza)', async () => {
    const { call, login } = await setup();
    const c = await login('a@x.es');
    expect((await call('GET', '/prediction', { cookie: c })).body.prediction).toBeNull();
    expect((await call('PUT', '/prediction', { cookie: c, body: goodPrediction })).status).toBe(200);
    const edited = { ...goodPrediction, seats: { psoe: 130, pp: 120, vox: 60, otros: 40 }, planB: { kind: 'government', candidate: 'pp', supporters: ['vox'] } };
    const r = await call('PUT', '/prediction', { cookie: c, body: edited });
    expect(r.body.prediction.seats.pp).toBe(120);
    expect(r.body.prediction.planA.supporters.sort()).toEqual(['psoe', 'vox']);
    expect(r.body.prediction.planB).toEqual({ kind: 'government', candidate: 'pp', supporters: expect.arrayContaining(['pp', 'vox']) });
  });
  it('rechaza suma != 350 y planes idénticos', async () => {
    const { call, login } = await setup();
    const c = await login('a@x.es');
    const bad = await call('PUT', '/prediction', { cookie: c, body: { ...goodPrediction, seats: { psoe: 1, pp: 1, vox: 1, otros: 1 } } });
    expect(bad.status).toBe(422);
    const same = await call('PUT', '/prediction', { cookie: c, body: { ...goodPrediction, planB: goodPrediction.planA } });
    expect(same.body.errors[0]).toMatch(/idénticos/);
  });
  it('rechaza planes compatibles (un bloque contiene al otro)', async () => {
    const { call, login } = await setup();
    const c = await login('a@x.es');
    const r = await call('PUT', '/prediction', { cookie: c, body: { ...goodPrediction, planB: { kind: 'government', candidate: 'psoe', supporters: ['vox', 'pp'] } } });
    expect(r.status).toBe(422);
    expect(r.body.errors[0]).toMatch(/compatibles/);
  });
  it('403 tras el cierre', async () => {
    const { call, login, state } = await setup();
    const c = await login('a@x.es');
    state.now = CLOSES;
    expect((await call('PUT', '/prediction', { cookie: c, body: goodPrediction })).status).toBe(403);
  });
});

describe('nombre visible', () => {
  it('al entrar no está confirmado; PATCH /me lo confirma', async () => {
    const { call, login } = await setup();
    const c = await login('a@x.es');
    const me = (await call('GET', '/me', { cookie: c })).body.user;
    expect(me.nameConfirmed).toBe(false);
    expect((await call('PATCH', '/me', { cookie: c, body: { displayName: ' ' } })).status).toBe(400);
    const r = await call('PATCH', '/me', { cookie: c, body: { displayName: '  Diego   T. ' } });
    expect(r.body.user).toMatchObject({ displayName: 'Diego T.', nameConfirmed: true });
    expect((await call('GET', '/me', { cookie: c })).body.user.nameConfirmed).toBe(true);
  });
});

describe('votante orgulloso', () => {
  it('elegir, ver en la liga y quitar el partido; valida', async () => {
    const { call, login } = await setup();
    const a = await login('a@x.es');
    const b = await login('b@x.es');
    expect((await call('GET', '/me', { cookie: a })).body.user.votedPartyId).toBeNull();
    expect((await call('PATCH', '/me', { cookie: a, body: { votedPartyId: 'nope' } })).status).toBe(400);
    expect((await call('PATCH', '/me', { cookie: a, body: { votedPartyId: 'otros' } })).status).toBe(400);
    expect((await call('PATCH', '/me', { cookie: a, body: {} })).status).toBe(400);
    const r = await call('PATCH', '/me', { cookie: a, body: { votedPartyId: 'psoe' } });
    expect(r.body.user).toMatchObject({ votedPartyId: 'psoe', nameConfirmed: false });
    const { id, inviteCode } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Liga' } })).body.league;
    await call('POST', '/leagues/join', { cookie: b, body: { code: inviteCode } });
    const m = (await call('GET', `/leagues/${id}`, { cookie: b })).body.members;
    expect(m.find((x: any) => x.displayName === 'a').votedPartyId).toBe('psoe');
    expect(m.find((x: any) => x.displayName === 'b').votedPartyId).toBeNull();
    // cambiar el nombre no borra el partido; null lo quita
    expect((await call('PATCH', '/me', { cookie: a, body: { displayName: 'Ana' } })).body.user.votedPartyId).toBe('psoe');
    expect((await call('PATCH', '/me', { cookie: a, body: { votedPartyId: null } })).body.user.votedPartyId).toBeNull();
  });
});

describe('ligas y visibilidad', () => {
  it('crear, unirse por código, y no ver porras ajenas antes del cierre', async () => {
    const { call, login } = await setup();
    const a = await login('a@x.es');
    const b = await login('b@x.es');
    const created = await call('POST', '/leagues', { cookie: a, body: { name: 'Amigos' } });
    const { id, inviteCode } = created.body.league;
    await call('PUT', '/prediction', { cookie: a, body: goodPrediction });
    expect((await call('POST', '/leagues/join', { cookie: b, body: { code: inviteCode.toLowerCase() } })).status).toBe(200);
    const view = await call('GET', `/leagues/${id}`, { cookie: b });
    expect(view.body.closed).toBe(false);
    expect(view.body.members.find((m: any) => m.displayName === 'a').hasPrediction).toBe(true);
    expect(JSON.stringify(view.body)).not.toMatch(/seats|total|planA/);
    const uid = view.body.members[0].userId;
    expect((await call('GET', `/leagues/${id}/predictions/${uid}`, { cookie: b })).status).toBe(403);
  });
  it('liga pública: se ven las porras antes del cierre (sin puntos); privada no', async () => {
    const { call, login } = await setup();
    const a = await login('a@x.es');
    const b = await login('b@x.es');
    const pub = (await call('POST', '/leagues', { cookie: a, body: { name: 'Pública', publicPredictions: true } })).body.league;
    const priv = (await call('POST', '/leagues', { cookie: a, body: { name: 'Privada' } })).body.league;
    expect(pub.publicPredictions).toBe(true);
    expect(priv.publicPredictions).toBe(false);
    for (const l of [pub, priv]) await call('POST', '/leagues/join', { cookie: b, body: { code: l.inviteCode } });
    await call('PUT', '/prediction', { cookie: a, body: goodPrediction });
    const aId = (await call('GET', '/me', { cookie: a })).body.user.id;
    const view = (await call('GET', `/leagues/${pub.id}`, { cookie: b })).body;
    expect(view.league.publicPredictions).toBe(true);
    expect(JSON.stringify(view)).not.toMatch(/"total"|"seats"/);
    const pr = await call('GET', `/leagues/${pub.id}/predictions/${aId}`, { cookie: b });
    expect(pr.status).toBe(200);
    expect(pr.body.prediction.seats.psoe).toBe(140);
    expect(pr.body.score).toBeNull();
    expect((await call('GET', `/leagues/${priv.id}/predictions/${aId}`, { cookie: b })).status).toBe(403);
    const ls = (await call('GET', '/leagues', { cookie: b })).body.leagues;
    expect(ls.find((l: any) => l.id === pub.id).publicPredictions).toBe(true);
  });
  it('el creador puede hacer pública (o privada) una liga existente; los demás no', async () => {
    const { call, login } = await setup();
    const a = await login('a@x.es');
    const b = await login('b@x.es');
    const { id, inviteCode } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Vieja' } })).body.league;
    await call('POST', '/leagues/join', { cookie: b, body: { code: inviteCode } });
    await call('PUT', '/prediction', { cookie: a, body: goodPrediction });
    const aId = (await call('GET', '/me', { cookie: a })).body.user.id;
    expect((await call('GET', `/leagues/${id}`, { cookie: a })).body.league.isOwner).toBe(true);
    expect((await call('GET', `/leagues/${id}`, { cookie: b })).body.league.isOwner).toBe(false);
    expect((await call('PATCH', `/leagues/${id}`, { cookie: b, body: { publicPredictions: true } })).status).toBe(403);
    expect((await call('PATCH', `/leagues/${id}`, { cookie: a, body: { publicPredictions: 'si' } })).status).toBe(400);
    expect((await call('GET', `/leagues/${id}/predictions/${aId}`, { cookie: b })).status).toBe(403);
    expect((await call('PATCH', `/leagues/${id}`, { cookie: a, body: { publicPredictions: true } })).status).toBe(200);
    expect((await call('GET', `/leagues/${id}/predictions/${aId}`, { cookie: b })).status).toBe(200);
    await call('PATCH', `/leagues/${id}`, { cookie: a, body: { publicPredictions: false } });
    expect((await call('GET', `/leagues/${id}/predictions/${aId}`, { cookie: b })).status).toBe(403);
  });
  it('vista previa de invitación: sin sesión, sin emails; con sesión indica si ya es miembro', async () => {
    const { call, login } = await setup();
    const a = await login('a@x.es');
    const b = await login('b@x.es');
    await call('PATCH', '/me', { cookie: a, body: { displayName: 'Ana' } });
    const { id, inviteCode } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Amigos', publicPredictions: true } })).body.league;
    const anon = await call('GET', `/leagues/preview/${inviteCode.toLowerCase()}`);
    expect(anon.status).toBe(200);
    expect(anon.body).toMatchObject({ loggedIn: false, isMember: false, league: { name: 'Amigos', ownerName: 'Ana', memberCount: 1, publicPredictions: true } });
    expect(JSON.stringify(anon.body)).not.toMatch(/@|leagueId/);
    expect((await call('GET', `/leagues/preview/${inviteCode}`, { cookie: b })).body).toMatchObject({ loggedIn: true, isMember: false });
    expect((await call('GET', `/leagues/preview/${inviteCode}`, { cookie: a })).body).toMatchObject({ isMember: true, leagueId: id });
    expect((await call('GET', '/leagues/preview/NOEXISTE')).status).toBe(404);
    expect((await call('GET', '/leagues/preview/x%3Cy')).status).toBe(404);
  });
  it('no miembros no ven la liga', async () => {
    const { call, login } = await setup();
    const a = await login('a@x.es');
    const c = await login('c@x.es');
    const { id } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Privada' } })).body.league;
    expect((await call('GET', `/leagues/${id}`, { cookie: c })).status).toBe(404);
  });
  it('misma porra puntúa en todas las ligas', async () => {
    const { call, login, state } = await setup({ admins: ['admin@x.es'] });
    const a = await login('a@x.es');
    const adm = await login('admin@x.es');
    const l1 = (await call('POST', '/leagues', { cookie: a, body: { name: 'L1' } })).body.league;
    const l2 = (await call('POST', '/leagues', { cookie: a, body: { name: 'L2' } })).body.league;
    await call('PUT', '/prediction', { cookie: a, body: goodPrediction });
    await call('PUT', '/admin/results/seats', { cookie: adm, raw: 'party,seats\npsoe,140\npp,110\nvox,60\notros,40\n' });
    state.now = CLOSES;
    const s1 = (await call('GET', `/leagues/${l1.id}`, { cookie: a })).body.members[0];
    const s2 = (await call('GET', `/leagues/${l2.id}`, { cookie: a })).body.members[0];
    expect(s1.seats).toBe(1000 + 4 * 50);
    expect(s2.total).toBe(s1.total);
  });
  it('tras el cierre: ranking y porras visibles solo entre miembros de liga', async () => {
    const { call, login, state } = await setup();
    const a = await login('a@x.es');
    const b = await login('b@x.es');
    const out = await login('out@x.es');
    const { id, inviteCode } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Liga' } })).body.league;
    await call('POST', '/leagues/join', { cookie: b, body: { code: inviteCode } });
    await call('PUT', '/prediction', { cookie: a, body: goodPrediction });
    await call('PUT', '/prediction', { cookie: out, body: goodPrediction });
    state.now = CLOSES;
    const view = (await call('GET', `/leagues/${id}`, { cookie: b })).body;
    expect(view.members[0].displayName).toBe('a');
    expect(view.members[1].hasPrediction).toBe(false);
    const aId = view.members[0].userId;
    const pr = await call('GET', `/leagues/${id}/predictions/${aId}`, { cookie: b });
    expect(pr.status).toBe(200);
    expect(pr.body.prediction.seats.psoe).toBe(140);
    const outId = (await call('GET', '/me', { cookie: out })).body.user.id;
    expect((await call('GET', `/leagues/${id}/predictions/${outId}`, { cookie: b })).status).toBe(404);
  });
  it('salir de la última plaza borra la liga', async () => {
    const { call, login, db } = await setup();
    const a = await login('a@x.es');
    const { id } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Liga' } })).body.league;
    await call('DELETE', `/leagues/${id}/members/me`, { cookie: a });
    expect((await db.query('SELECT 1 FROM leagues'))).toHaveLength(0);
  });
});

describe('versión desplegada', () => {
  it('/version y cabecera x-app-version en todas las respuestas (también errores)', async () => {
    const { db } = await setup();
    const { createApp } = await import('../_lib/app');
    const app = createApp({ db, now: () => new Date(), mailer: async () => {}, adminEmails: [], appUrl: 'https://w.es', secureCookie: true,
      version: { commit: 'abcdef1234567890', deploymentId: 'dpl_x', env: 'production' } });
    const v = await app(new Request('https://w.es/api/version'));
    expect(await v.json()).toEqual({ commit: 'abcdef1234567890', short: 'abcdef1', deploymentId: 'dpl_x', env: 'production' });
    expect(v.headers.get('x-app-version')).toBe('abcdef1234567890');
    for (const p of ['/api/config', '/api/me', '/api/no-existe']) {
      expect((await app(new Request('https://w.es' + p))).headers.get('x-app-version')).toBe('abcdef1234567890');
    }
    const { call } = await setup();
    expect((await call('GET', '/version')).body.commit).toBe('dev');
  });
});

describe('metadatos para compartir (Open Graph)', () => {
  it('/og/join/:código inyecta título de la liga (escapado) en el index.html', async () => {
    const { call, login, db } = await setup();
    const a = await login('a@x.es');
    const { inviteCode } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Los <b>"cracks"</b>' } })).body.league;
    const { createApp } = await import('../_lib/app');
    const index = '<!doctype html><html><head><title>X</title><meta name="description" content="old" /><meta property="og:title" content="old" /></head><body><app-root></app-root></body></html>';
    const app = createApp({ db, now: () => new Date('2026-11-20T10:00:00Z'), mailer: async () => {}, adminEmails: [], appUrl: 'https://w.es', secureCookie: true, indexHtml: async () => index });
    const res = await app(new Request(`https://w.es/api/og/join/${inviteCode}`));
    const html = await res.text();
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    expect(html).toContain('<meta property="og:title" content="Únete a «Los &lt;b&gt;&quot;cracks&quot;&lt;/b&gt;» · WhatsHub" />');
    expect(html).toContain(`<meta property="og:url" content="https://w.es/join/${inviteCode}" />`);
    expect(html).toContain('<meta property="og:image" content="https://w.es/og.png" />');
    expect(html).not.toContain('content="old"');
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<app-root></app-root>');
    // sin index.html disponible → página mínima que salta a la SPA
    const bare = createApp({ db, now: () => new Date(), mailer: async () => {}, adminEmails: [], appUrl: 'https://w.es', secureCookie: true });
    const fb = await (await bare(new Request(`https://w.es/api/og/join/${inviteCode}`))).text();
    expect(fb).toContain(`url=/unirse/${inviteCode}`);
    expect(fb).toContain('og:title');
  });
});

describe('admin y resultados', () => {
  it('solo admin; dryRun no guarda; valida suma y partidos', async () => {
    const { call, login, db } = await setup();
    const u = await login('a@x.es');
    const adm = await login('admin@x.es');
    expect((await call('PUT', '/admin/results/seats', { cookie: u, raw: 'party,seats\npsoe,350' })).status).toBe(403);
    const dry = await call('PUT', '/admin/results/seats?dryRun=1', { cookie: adm, raw: 'party;seats\nPSOE;140\nPP;110\nVox;60\nOtros;40' });
    expect(dry.status).toBe(200);
    expect(await db.query('SELECT 1 FROM results_seats')).toHaveLength(0);
    const sum = await call('PUT', '/admin/results/seats', { cookie: adm, raw: 'party,seats\npsoe,100' });
    expect(sum.body.errors[0]).toMatch(/350/);
    const unk = await call('PUT', '/admin/results/seats', { cookie: adm, raw: 'party,seats\nfoo,350' });
    expect(unk.body.errors[0]).toMatch(/desconocido/);
  });
  it('pacto por CSV y puntuación A=100% / B=50%', async () => {
    const { call, login, state } = await setup();
    const a = await login('a@x.es');
    const b = await login('b@x.es');
    const adm = await login('admin@x.es');
    const { id, inviteCode } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Liga' } })).body.league;
    await call('POST', '/leagues/join', { cookie: b, body: { code: inviteCode } });
    await call('PUT', '/prediction', { cookie: a, body: goodPrediction }); // A: psoe+vox
    await call('PUT', '/prediction', { cookie: b, body: { ...goodPrediction, planA: { kind: 'repeat' }, planB: goodPrediction.planA } });
    const r = await call('PUT', '/admin/results/pact', { cookie: adm, raw: 'kind,candidate,supporters\ngovernment,PSOE,Vox' });
    expect(r.status).toBe(200);
    state.now = CLOSES;
    const m = (await call('GET', `/leagues/${id}`, { cookie: a })).body.members;
    const byName = Object.fromEntries(m.map((x: any) => [x.displayName, x]));
    expect(byName.a.pact).toBe(1000);
    expect(byName.b.pact).toBe(500);
    expect(m[0].displayName).toBe('a');
  });
  it('panel: resumen, ligas, detalle y usuarios (solo admin)', async () => {
    const { call, login } = await setup();
    const a = await login('a@x.es');
    const b = await login('b@x.es');
    const adm = await login('admin@x.es');
    for (const p of ['/admin/overview', '/admin/leagues', '/admin/users']) expect((await call('GET', p, { cookie: a })).status).toBe(403);
    const { id, inviteCode } = (await call('POST', '/leagues', { cookie: a, body: { name: 'Liga' } })).body.league;
    await call('POST', '/leagues/join', { cookie: b, body: { code: inviteCode } });
    await call('PUT', '/prediction', { cookie: a, body: goodPrediction });
    const ov = (await call('GET', '/admin/overview', { cookie: adm })).body;
    expect(ov.counts).toMatchObject({ users: 3, predictions: 1, leagues: 1, memberships: 2 });
    expect(ov.avgSeats.psoe.avg).toBe(140);
    expect(ov.topPlans.A[0].count).toBe(1);
    const ls = (await call('GET', '/admin/leagues', { cookie: adm })).body.leagues;
    expect(ls[0]).toMatchObject({ name: 'Liga', memberCount: 2, predictionCount: 1, owner: { email: 'a@x.es' } });
    const det = (await call('GET', `/admin/leagues/${id}`, { cookie: adm })).body;
    expect(det.members.map((m: any) => m.email)).toEqual(['a@x.es', 'b@x.es']);
    expect(det.members[0].isOwner).toBe(true);
    expect(JSON.stringify(det)).not.toMatch(/planA|"seats"/);
    const us = (await call('GET', '/admin/users', { cookie: adm })).body.users;
    expect(us.find((u: any) => u.email === 'a@x.es').leagues).toEqual(['Liga']);
    expect(us.find((u: any) => u.email === 'admin@x.es').isAdmin).toBe(true);
  });
  it('CSRF: Origin ajeno rechazado', async () => {
    const { call } = await setup();
    // el helper no manda Origin; probamos directamente
    const res = await (await import('../_lib/app')).createApp({
      db: (await setup()).db, now: () => new Date(), mailer: async () => {}, adminEmails: [], appUrl: 'http://localhost:4200', secureCookie: false,
    })(new Request('http://localhost/api/auth/logout', { method: 'POST', headers: { origin: 'https://evil.com' } }));
    expect(res.status).toBe(403);
    expect((await call('GET', '/config')).status).toBe(200);
  });
});
