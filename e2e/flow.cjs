// E2E del flujo completo (2 usuarios + admin) contra scripts/dev-server.mts. Requiere playwright.
// Uso: npx tsx scripts/dev-server.mts  &&  node e2e/flow.cjs <carpeta-capturas>
const { chromium } = require('playwright');
const BASE = 'http://localhost:4300';
const out = process.argv[2] || '.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (m) => console.log('•', m);
const active = (page) => page.locator('.ion-page:not(.ion-page-hidden)').last();

async function newUser(b, name, viewport = { width: 390, height: 844 }) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|403|404|422/.test(m.text())) page.errs.push(m.text()); });
  page.who = name;
  return page;
}
async function login(page, email, name, path = '/') {
  await page.goto(BASE + path);
  if (path.startsWith('/join/')) {
    // Invitación sin sesión: se ve la liga y se pide entrar.
    await page.waitForSelector('[data-login]'); await sleep(400);
    await page.screenshot({ path: `${out}/e7a-invitacion-sin-sesion.png` });
    await page.click('[data-login]');
  }
  await page.waitForSelector('page-login');
  const hp = await page.locator('input[name=website]').boundingBox();
  if (hp && hp.x + hp.width > 0) throw new Error('El honeypot no debe verse');
  if (await page.locator('script[src*="recaptcha"]').count()) throw new Error('Sin clave no debe cargarse reCAPTCHA');
  await page.waitForSelector('page-login [data-contact]');
  await page.fill('input[name=email]', email); await sleep(200);
  await page.click('ion-button[type=submit]');
  await page.waitForSelector('input[name=code]');
  const mail = await (await fetch(`${BASE}/__dev/mail?to=${encodeURIComponent(email)}`)).text();
  const code = mail.match(/código: (\d{6})/)[1];
  await page.fill('input[name=code]', code); await sleep(200);
  await page.click('ion-button[type=submit]');
  // Primer acceso: obligatorio elegir nombre.
  await page.waitForSelector('page-welcome');
  if (out && page.who === 'diego') await page.screenshot({ path: `${out}/e0-bienvenida.png` });
  await page.fill('input[name=name]', name); await sleep(200);
  await page.click('page-welcome ion-button[type=submit]');
}
async function fillPorra(page, seats, cand, supporters, planB) {
  await page.click('ion-tab-button[tab=porra]');
  await page.waitForSelector('page-my-prediction button[data-step="1"]'); await sleep(300);
  const pg = page.locator('page-my-prediction');
  await pg.locator('button[data-step="1"]').click(); await sleep(300);
  const inputs = pg.locator('input[type=number]');
  if (await pg.locator('[data-template=clear]').count()) await pg.locator('[data-template=clear]').click();
  for (let i = 0; i < seats.length; i++) await inputs.nth(i).fill(String(seats[i]));
  await pg.locator('ion-button[data-next]').click(); await page.waitForSelector('text=Paso 2 de 2'); await sleep(300);
  const plans = page.locator('plan-editor');
  await plans.nth(0).locator('button[data-cand]', { hasText: cand }).click(); await sleep(200);
  for (const s of supporters) await plans.nth(0).locator('button[data-sup]', { hasText: s }).click();
  if (planB) {
    await plans.nth(1).locator('ion-segment-button[value=government]').click(); await sleep(300);
    await plans.nth(1).locator('button[data-cand]', { hasText: planB.cand }).click(); await sleep(200);
    for (const s of planB.sup) await plans.nth(1).locator('button[data-sup]', { hasText: s }).click();
  } else {
    await plans.nth(1).locator('ion-segment-button[value=repeat]').click();
  }
  await sleep(300);
}

(async () => {
  const b = await chromium.launch();
  const admin = await newUser(b, 'admin', { width: 1280, height: 900 });
  const A = await newUser(b, 'diego'), B = await newUser(b, 'marta');

  step('A: login + nombre obligatorio → inicio');
  await login(A, 'diego@x.es', 'Diego');
  await A.waitForSelector('page-home'); await A.waitForSelector('text=Hola, Diego'); await sleep(500);
  await A.screenshot({ path: `${out}/e1-inicio-vacio.png` });

  step('A: crear liga');
  await A.click('ion-tab-button[tab=ligas]'); await A.waitForSelector('text=Crear liga'); await sleep(400);
  await A.click('ion-button:has-text("Crear liga")'); await A.fill('input[name=leagueName]', 'Amigos del 29N'); await sleep(200);
  await A.screenshot({ path: `${out}/e2a-crear-liga.png` });
  await A.click('form ion-button[type=submit]');
  await A.waitForSelector('[data-invite]'); await sleep(500);
  const code = (await A.locator('[data-invite]').innerText()).trim();
  step('código de liga: ' + code);
  await A.screenshot({ path: `${out}/e2-liga.png` });

  step('A (creador): activa y desactiva «Porras públicas» desde la liga');
  await A.waitForSelector('[data-owner-public] ion-toggle');
  await A.click('[data-owner-public] ion-toggle'); await A.waitForSelector('ion-alert');
  await A.click('ion-alert button:has-text("Hacer públicas")');
  await A.waitForSelector('text=Liga con'); await sleep(500);
  await A.screenshot({ path: `${out}/e2b-liga-hecha-publica.png` });
  await A.click('[data-owner-public] ion-toggle'); await A.waitForSelector('ion-alert');
  await A.click('ion-alert button:has-text("Ocultar")');
  await A.waitForSelector('text=Las porras se revelan al cierre'); await sleep(300);

  step('A: aviso de porra pendiente en la pestaña');
  await A.waitForSelector('ion-tab-button[tab=porra] [data-porra-pending]');
  await A.screenshot({ path: `${out}/e2c-liga-con-tabbar.png` });

  step('A: plantilla CIS + arrastre en el hemiciclo');
  await A.click('ion-tab-button[tab=porra]'); await A.waitForSelector('[data-template=cis]'); await sleep(400);
  await A.screenshot({ path: `${out}/e3a-paso1-vacio.png` });
  step('A: desde vacío, + en PSOE y arrastrar su borde sobre los escaños grises');
  const psoeInput = A.locator('page-my-prediction input[aria-label="Escaños de PSOE"]');
  await A.click('page-my-prediction button[aria-label="Añadir escaño a PSOE"]'); await sleep(200);
  if ((await psoeInput.inputValue()) !== '1') throw new Error('El + debería dar 1 escaño a PSOE');
  if ((await A.locator('page-my-prediction wh-hemicycle circle').count()) !== 350) throw new Error('Deben verse los 350 escaños (los libres en gris)');
  const hb = await A.locator('page-my-prediction wh-hemicycle svg').boundingBox();
  await A.mouse.move(hb.x + hb.width * 0.08, hb.y + hb.height * 0.92); await A.mouse.down();
  await A.mouse.move(hb.x + hb.width * 0.5, hb.y + hb.height * 0.05, { steps: 10 }); await sleep(150);
  await A.screenshot({ path: `${out}/e3a2-arrastre-desde-vacio.png` });
  await A.mouse.up();
  const psoeN = +(await psoeInput.inputValue());
  if (psoeN < 100 || psoeN > 250) throw new Error('Arrastrar sobre los grises debería dar ~175 a PSOE, dio ' + psoeN);
  await A.screenshot({ path: `${out}/e3a3-tras-arrastre.png` });
  await A.click('[data-template=cis]'); await A.waitForSelector('ion-alert'); await sleep(300);
  await A.click('ion-alert button:has-text("Usar plantilla")');
  await A.waitForSelector('text=Reparto completo'); await sleep(300);
  const seatsOf = () => A.locator('page-my-prediction input[type=number]').evaluateAll((els) => els.map((e) => +e.value));
  const before = await seatsOf();
  const box = await A.locator('page-my-prediction wh-hemicycle svg').boundingBox();
  // Frontera izquierda→derecha: arrastra desde el centro-arriba hacia la derecha.
  await A.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.12); await A.mouse.down();
  await A.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.2, { steps: 8 }); await sleep(150);
  await A.screenshot({ path: `${out}/e3b-arrastre.png` });
  await A.mouse.up();
  const after = await seatsOf();
  if (JSON.stringify(before) === JSON.stringify(after)) throw new Error('El arrastre no cambió escaños');
  if (after.reduce((a, b) => a + b, 0) !== 350) throw new Error('El arrastre no conserva 350');
  await A.screenshot({ path: `${out}/e3c-paso1-plantilla.png` });

  step('A: plan B compatible con A → no deja guardar');
  await fillPorra(A, [140, 110, 60, 40], 'PSOE', ['Vox'], { cand: 'PSOE', sup: ['Vox', 'PP'] });
  await A.waitForSelector('text=no pueden ser compatibles');
  if (!(await A.locator('ion-footer ion-button:has-text("Guardar porra")').evaluate((e) => e.disabled))) throw new Error('Guardar debería estar deshabilitado');
  await A.screenshot({ path: `${out}/e3-compatibles.png` });

  step('A: plan B alternativo → guarda y vuelve al inicio');
  await fillPorra(A, [140, 110, 60, 40], 'PSOE', [], { cand: 'PP', sup: ['Vox'] });
  await A.screenshot({ path: `${out}/e4-porra.png`, fullPage: false });
  await A.click('ion-button:has-text("Guardar porra")');
  await A.waitForSelector('text=Así queda el Congreso'); await sleep(800);
  await A.screenshot({ path: `${out}/e5-inicio-resumen.png` });
  if (await A.locator('[data-porra-pending]').count()) throw new Error('El aviso de porra pendiente debería desaparecer');
  step('porra A guardada; inicio muestra el resumen');

  step('A: votante orgulloso (perfil)');
  await A.click('ion-tab-button[tab=ajustes]'); await A.waitForSelector('button[data-party=psoe]'); await sleep(300);
  await A.click('button[data-party=psoe]'); await A.waitForSelector('text=Vota PSOE'); await sleep(600);
  await A.waitForSelector('page-settings [data-contact]');
  await A.screenshot({ path: `${out}/e5b-perfil-votante.png` });
  await A.click('ion-tab-button[tab=inicio]'); await sleep(300);

  step('B: entra por enlace de invitación (login + nombre a mitad)');
  await login(B, 'marta@x.es', 'Marta', `/join/${code}`);
  await B.waitForSelector('text=Te estás uniendo a la liga', { timeout: 15000 }); await sleep(400);
  await B.screenshot({ path: `${out}/e7b-confirmar-union.png` });
  await B.click('[data-join]');
  await B.waitForSelector('[data-invite]', { timeout: 15000 });
  await B.goto(BASE + '/porra'); await B.waitForSelector('text=Reparto de escaños'); await sleep(500);
  await B.goto(BASE + '/ajustes'); await B.waitForSelector('button[data-party=pp]'); await sleep(300);
  await B.click('button[data-party=pp]'); await B.waitForSelector('text=Vota PP'); await sleep(300);
  await B.goto(BASE + '/porra'); await B.waitForSelector('text=Reparto de escaños'); await sleep(500);
  await fillPorra(B, [150, 100, 55, 45], 'PP', ['Vox']);
  await B.click('ion-button:has-text("Guardar porra")'); await B.waitForSelector('text=Así queda el Congreso'); step('porra B guardada');

  step('liga pública: B la crea, A se une y ve la porra de B antes del cierre');
  await B.goto(BASE + '/ligas'); await B.waitForSelector('text=Crear liga'); await sleep(400);
  await B.click('ion-button:has-text("Crear liga")'); await B.fill('input[name=leagueName]', 'Abierta'); await sleep(200);
  await B.click('ion-toggle[name=leaguePublic]'); await sleep(300);
  await B.screenshot({ path: `${out}/e6a-crear-publica.png` });
  await B.click('form ion-button[type=submit]'); await B.waitForSelector('[data-invite]'); await sleep(400);
  const pubCode = (await active(B).locator('[data-invite]').innerText()).trim();
  await A.goto(BASE + `/join/${pubCode}`); await A.waitForSelector('[data-public-warning]'); await sleep(400);
  await A.screenshot({ path: `${out}/e6a2-aviso-publica.png` });
  await A.click('[data-join]'); await A.waitForSelector('text=porras públicas'); await sleep(500);
  await A.screenshot({ path: `${out}/e6b-liga-publica.png` });
  await A.click('.wh-row:has-text("Marta")'); await A.waitForSelector('text=Los puntos llegarán tras el cierre'); await sleep(500);
  await A.screenshot({ path: `${out}/e6c-porra-publica.png` });

  step('antes del cierre: B no ve la porra de A');
  await B.goto(BASE + `/ligas`); await B.waitForSelector('text=Amigos del 29N'); await B.click('text=Amigos del 29N');
  await B.waitForSelector('[data-invite]'); await sleep(400);
  const txt = await active(B).locator('ion-content').innerText();
  if (/Escaños \d/.test(txt)) throw new Error('FUGA: se ven puntos antes del cierre');
  await B.screenshot({ path: `${out}/e6-antes-cierre.png` });
  const summary = (await active(B).locator('[data-summary]').innerText()).trim();
  step('gráfica del grupo: ' + summary);
  if (summary !== 'En tu grupo hay 1 votante del PP y 1 del PSOE.') throw new Error('Resumen de votantes inesperado: ' + summary);
  await active(B).locator('wh-voter-chart').scrollIntoViewIfNeeded(); await sleep(300);
  await B.screenshot({ path: `${out}/e6d-votantes-grupo.png` });

  step('metadatos OG del enlace de invitación');
  const ogHtml = await (await fetch(`${BASE}/join/${code}`)).text();
  if (!ogHtml.includes('Únete a «Amigos del 29N»') || !ogHtml.includes('<app-root')) throw new Error('Sin metadatos OG en /join');

  step('admin: panel');
  await login(admin, 'admin@x.es', 'Admin');
  await admin.waitForSelector('page-home');
  await admin.goto(BASE + '/admin'); await admin.waitForSelector('text=Media de escaños por partido'); await sleep(600);
  await admin.screenshot({ path: `${out}/e7-admin-resumen.png` });
  await admin.click('ion-segment-button[value=leagues]'); await admin.waitForSelector('text=Amigos del 29N'); await sleep(400);
  await admin.screenshot({ path: `${out}/e8-admin-ligas.png` });
  await admin.click('a:has-text("Amigos del 29N")'); await admin.waitForSelector('text=marta@x.es'); await sleep(500);
  await admin.screenshot({ path: `${out}/e9-admin-liga.png` });
  await admin.goBack(); await admin.waitForSelector('page-admin');
  await admin.click('ion-segment-button[value=users]'); await admin.waitForSelector('text=diego@x.es'); await sleep(400);
  await admin.screenshot({ path: `${out}/e10-admin-usuarios.png` });

  step('admin: sube resultados por CSV');
  await admin.click('ion-segment-button[value=results]'); await sleep(400);
  await admin.fill('page-admin textarea', 'party;seats\nPSOE;140\nPP;110\nVox;60\nOtros;40'); await sleep(300);
  await admin.click('ion-button:has-text("Validar")'); await admin.waitForSelector('pre'); await sleep(300);
  await admin.click('ion-button:has-text("Guardar")'); await admin.waitForSelector('text=Resultados guardados');
  await admin.locator('page-admin ion-segment').nth(1).locator('ion-segment-button[value=pact]').click(); await sleep(300);
  await admin.fill('page-admin textarea', 'kind,candidate,supporters\ngovernment,PSOE,Vox'); await sleep(300);
  await admin.click('ion-button:has-text("Validar")'); await admin.waitForSelector('pre'); await sleep(300);
  await admin.click('ion-button:has-text("Guardar")'); await admin.waitForSelector('text=Resultados guardados');
  step('resultados cargados');

  step('cierre (reloj del servidor → 29N 19:00Z)');
  await fetch(`${BASE}/__dev/now?iso=2026-11-29T19:00:00Z`);
  await A.goto(BASE + '/ligas'); await A.waitForSelector('text=Amigos del 29N'); await A.click('text=Amigos del 29N');
  await A.waitForSelector('text=Clasificación'); await sleep(600);
  await A.screenshot({ path: `${out}/e11-ranking.png` });
  await A.click('.wh-row:has-text("Marta")'); await A.waitForSelector('text=Pactómetro'); await sleep(500);
  await A.screenshot({ path: `${out}/e12-porra-marta.png` });

  step('porra cerrada: no se puede editar');
  await A.goto(BASE + '/porra'); await A.waitForSelector('text=está cerrada'); await sleep(300);
  await A.screenshot({ path: `${out}/e13-cerrada.png` });
  await fetch(`${BASE}/__dev/now`);

  for (const p of [admin, A, B]) console.log('errores', p.who, JSON.stringify(p.errs));
  await b.close();
})().catch((e) => { console.error('FALLO:', e.message.split('\n').slice(0, 4).join('\n')); process.exit(1); });
