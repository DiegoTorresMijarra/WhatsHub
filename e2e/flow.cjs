// E2E del flujo completo (2 usuarios + admin) contra scripts/dev-server.mts. Requiere playwright.
// Uso: npx tsx scripts/dev-server.mts  &&  node e2e/flow.cjs <carpeta-capturas>
const { chromium } = require('playwright');
const BASE = 'http://localhost:4300';
const out = process.argv[2] || '.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (m) => console.log('•', m);

async function newUser(b, name) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|403|404|422/.test(m.text())) page.errs.push(m.text()); });
  page.who = name;
  return page;
}
async function login(page, email, path = '/') {
  await page.goto(BASE + path);
  await page.waitForSelector('page-login');
  await page.fill('ion-input input', email); await sleep(400);
  await page.click('ion-button[type=submit]');
  await page.waitForSelector('text=código de 6 dígitos');
  const mail = await (await fetch(`${BASE}/__dev/mail?to=${encodeURIComponent(email)}`)).text();
  const code = mail.match(/código: (\d{6})/)[1];
  await page.fill('ion-input input', code); await sleep(400);
  await page.click('ion-button[type=submit]');
}
async function fillPorra(page, seats, cand, supporters) {
  await page.click('ion-tab-button[tab=porra]');
  await page.waitForSelector('text=1. Escaños'); await sleep(500);
  const inputs = page.locator('input[type=number]');
  for (let i = 0; i < seats.length; i++) await inputs.nth(i).fill(String(seats[i]));
  const plans = page.locator('plan-editor');
  await plans.nth(0).locator('ion-select').click();
  await page.locator('.action-sheet-button', { hasText: cand }).click(); await sleep(400);
  for (const s of supporters) await plans.nth(0).locator('button', { hasText: s }).click();
  await plans.nth(1).locator('ion-segment-button[value=repeat]').click(); await sleep(300);
}

(async () => {
  const b = await chromium.launch();
  const admin = await newUser(b, 'admin'), A = await newUser(b, 'diego'), B = await newUser(b, 'marta');

  step('A: login, crear liga');
  await login(A, 'diego@x.es');
  await A.waitForSelector('page-leagues'); await sleep(500);
  await A.click('text=Crear liga'); await A.fill('ion-alert input', 'Amigos del 29N');
  await A.click('ion-alert button:has-text("Crear")');
  await A.waitForSelector('text=Amigos del 29N'); await sleep(500);
  await A.screenshot({ path: `${out}/e1-ligas.png` });
  await A.click('ion-card:has-text("Amigos del 29N")');
  await A.waitForSelector('text=Código de invitación');
  const code = (await A.locator('.font-mono').innerText()).trim();
  step('código de liga: ' + code);

  step('A: rellenar y guardar porra');
  await A.goBack(); await A.waitForSelector('page-leagues');
  await fillPorra(A, [140, 110, 60, 40], 'PSOE', ['Vox']);
  await sleep(300);
  await A.screenshot({ path: `${out}/e2-porra.png` });
  await A.click('text=Guardar porra');
  await A.waitForSelector('text=Porra guardada'); step('porra A guardada');

  step('B: entra por enlace de invitación (login a mitad)');
  await login(B, 'marta@x.es', `/join/${code}`);
  await B.waitForSelector('text=Código de invitación', { timeout: 15000 });
  step('B está dentro de la liga: ' + await B.locator('ion-title').first().innerText());
  await B.goto(BASE + '/porra'); await B.waitForSelector('text=1. Escaños'); await sleep(500);
  await fillPorra(B, [150, 100, 55, 45], 'PP', ['Vox']);
  await B.click('text=Guardar porra'); await B.waitForSelector('text=Porra guardada'); step('porra B guardada');

  step('antes del cierre: B no ve la porra de A');
  await B.goto(BASE + '/ligas'); await B.waitForSelector('text=Amigos del 29N'); await B.click('ion-card:has-text("Amigos del 29N")');
  await B.waitForSelector('text=Código de invitación'); await sleep(400);
  const txt = await B.locator('.ion-page:not(.ion-page-hidden) ion-content').last().innerText();
  if (/Escaños \d/.test(txt) || /\b1\d{3}\b/.test(txt.replace(code, ''))) throw new Error('FUGA: se ven puntos antes del cierre');
  await B.screenshot({ path: `${out}/e3-antes-cierre.png` });

  step('admin: sube resultados por CSV');
  await login(admin, 'admin@x.es');
  await admin.waitForSelector('page-leagues');
  await admin.goto(BASE + '/admin'); await admin.waitForSelector('text=Resultados oficiales'); await sleep(500);
  await admin.fill('ion-textarea textarea', 'party;seats\nPSOE;140\nPP;110\nVox;60\nOtros;40'); await sleep(300);
  await admin.click('ion-button:has-text("Validar")'); await admin.waitForSelector('pre'); await sleep(300);
  await admin.click('ion-button:has-text("Guardar")'); await admin.waitForSelector('text=Resultados guardados');
  await admin.screenshot({ path: `${out}/e4-admin.png` });
  await admin.click('ion-segment-button[value=pact]'); await sleep(300);
  await admin.fill('ion-textarea textarea', 'kind,candidate,supporters\ngovernment,PSOE,Vox'); await sleep(300);
  await admin.click('ion-button:has-text("Validar")'); await admin.waitForSelector('pre'); await sleep(300);
  await admin.click('ion-button:has-text("Guardar")'); await admin.waitForSelector('text=Resultados guardados');
  step('resultados cargados');

  step('cierre (reloj del servidor → 29N 19:00Z)');
  await fetch(`${BASE}/__dev/now?iso=2026-11-29T19:00:00Z`);
  await A.goto(BASE + '/ligas'); await A.waitForSelector('text=Amigos del 29N'); await A.click('ion-card:has-text("Amigos del 29N")');
  await A.waitForSelector('text=Diego'); await sleep(600);
  await A.screenshot({ path: `${out}/e5-ranking.png` });
  const rank = await A.locator('ion-item').allInnerTexts();
  console.log(JSON.stringify(rank.map((r) => r.replace(/\s+/g, ' '))));
  await A.click('ion-item:has-text("Marta")'); await A.waitForSelector('text=Pactómetro'); await sleep(500);
  await A.screenshot({ path: `${out}/e6-porra-marta.png` });

  step('porra cerrada: no se puede editar');
  await A.goto(BASE + '/porra'); await A.waitForSelector('text=está cerrada'); await sleep(300);
  await A.screenshot({ path: `${out}/e7-cerrada.png` });

  for (const p of [admin, A, B]) console.log('errores', p.who, JSON.stringify(p.errs));
  await b.close();
})().catch((e) => { console.error('FALLO:', e.message.split('\n').slice(0, 4).join('\n')); process.exit(1); });
