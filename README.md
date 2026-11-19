# WhatsHub

PWA mobile-first para una **porra de las elecciones generales de España del 29N de 2026** (350 escaños) con **ligas privadas**.

- **App**: Ionic + Angular (PWA), Tailwind CSS (con `preflight` desactivado, lo resetea Ionic).
- **API**: funciones serverless de Vercel (`api/handler.ts`).
- **Base de datos**: Postgres en Neon.
- **Email (login mágico)**: Brevo.

Cada usuario tiene una porra global (escaños por partido + pactómetro con Plan A y Plan B), editable hasta el cierre (**20:00 hora peninsular del 29N**), que puntúa en todas sus ligas. Las porras ajenas solo se ven tras el cierre.

---

## Cómo arrancar

### Requisitos
- Node.js 22 o superior y npm.
- Para producción: cuentas gratuitas en [Neon](https://neon.com), [Brevo](https://www.brevo.com) y [Vercel](https://vercel.com).

### Opción A — Local sin cuentas (lo más rápido)
No necesita Neon ni Brevo: usa Postgres en memoria (PGlite) y los emails salen por consola.

```bash
git clone https://github.com/DiegoTorresMijarra/WhatsHub.git && cd WhatsHub
npm ci
npm --prefix app ci
npm run dev:local          # compila la app y arranca en http://localhost:4300
```

- Entra con cualquier email: el **código de 6 dígitos** y el enlace aparecen en la consola donde corre el servidor.
- El admin por defecto es `admin@x.es`. Para otro: `ADMIN_EMAILS=yo@correo.com npm run dev:local`.
- Los datos se pierden al parar el servidor (es memoria).

### Opción A2 — Local con Docker (Postgres real)
Levanta un Postgres 16 y la app, sin Neon ni Brevo. Requiere Docker con Compose.

```bash
docker compose up            # primera vez: instala dependencias y compila (tarda unos minutos)
```

- App en http://localhost:4300. Los emails de login (enlace y código) salen en los logs: `docker compose logs -f app`.
- Aplica el esquema y carga `db/seed/parties.csv` automáticamente; los datos persisten en el volumen `pgdata`.
- `docker compose up db` levanta solo Postgres (puerto 5432, usuario/clave/base `whatshub`) para usarlo desde tu máquina:
  `DATABASE_URL=postgres://whatshub:whatshub@localhost:5432/whatshub DB_DRIVER=pg npm run migrate`
- Admin por defecto `admin@x.es`; otro: `ADMIN_EMAILS=yo@correo.com docker compose up`.
- `docker compose down -v` borra también los datos.
- El contenedor fija `DATABASE_URL_UNPOOLED` a su propia base, para que un `.env.local` tuyo (apuntando a Neon) no se use por error.

### Opción B — Con tu base de datos Neon
1. **Instala el CLI y entra**
   ```bash
   npm i -g neon@latest      # o usa `npx neon@latest` en lugar de `neon`
   neon login                # abre el navegador
   ```
2. **Provisiona**: el repo ya trae `neon.ts`. Enlaza tu proyecto y despliega:
   ```bash
   neon init -y --org-id <TU_ORG_ID> --project-id <TU_PROJECT_ID> --branch production --services postgres
   neon deploy               # escribe DATABASE_URL, DATABASE_URL_UNPOOLED... en .env.local (ignorado por git)
   ```
3. **Crea las tablas y carga los partidos**
   ```bash
   npm run migrate           # aplica db/schema.sql (usa la conexión directa, sin pooler)
   npm run seed              # carga db/seed/parties.csv
   ```
4. **Arranca contra Neon**
   ```bash
   npm run dev:neon          # http://localhost:4300, con tus datos reales en Neon
   ```

### Opción C — Email real con Brevo
Sin `BREVO_API_KEY` el email se imprime en consola. Para enviarlo de verdad:

1. Crea una cuenta en Brevo.
2. **Valida un remitente**: *Senders, Domains & Dedicated IPs → Senders → Add a sender*, y confirma el email que te llega. Para producción conviene además **autenticar tu dominio** (DKIM/DMARC) para que no caiga en spam.
3. **Genera la API key**: *SMTP & API → API Keys → Generate a new API key*.
4. Pon en `.env.local` (o en Vercel):
   ```
   BREVO_API_KEY=xkeysib-...
   MAIL_FROM_EMAIL=el-remitente@validado.es
   MAIL_FROM_NAME=WhatsHub
   ```
   `MAIL_FROM_EMAIL` **debe ser el remitente validado** en Brevo, o la API rechazará el envío (el login devolverá un error en lugar de fingir que se envió).

---

## Despliegue en Vercel
1. Importa el repo en Vercel. `vercel.json` ya define el build (`npm --prefix app ci && npm --prefix app run build`), la carpeta de salida y la función de la API; las rutas que no son `/api` caen en `index.html`.
2. Define estas **variables de entorno** (ver `.env.example`):

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | La URL **pooled** de Neon (host con `-pooler`) |
   | `APP_URL` | El origen final, p. ej. `https://whatshub.vercel.app` (enlaces mágicos, CSRF y cookie `Secure`) |
   | `ADMIN_EMAILS` | Emails de admin separados por comas |
   | `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | Ver Opción C |

   No definas `DB_DRIVER`: en Vercel usa `node-postgres` con `attachDatabasePool` por defecto.
3. Despliega. El esquema y los partidos se cargan **una vez** desde tu máquina con `npm run migrate` y `npm run seed` (ver Opción B).

---

## Antes del 29N: datos a completar
1. **Lista de partidos**: ya cargada desde el CIS 3584 (16 partidos ≥0,2 % + Otros). Los `candidate` vacíos están por confirmar. Para cambiarla, edita `db/seed/parties.csv` (columnas `id,short_name,name,candidate,cis_pct,sort,is_other`; debe haber una fila `Otros` con `is_other=true`). Luego `npm run seed`. **Se rechaza si ya hay porras guardadas** (la lista queda congelada).
2. **Hora de cierre**: por defecto `2026-11-29T19:00:00Z` (20:00 CET). Se guarda en la tabla `settings` (`closes_at`).

## Invitaciones y enlaces compartidos
- El enlace de invitación (`/join/CÓDIGO`) muestra la liga («Te estás uniendo a la liga…», creador, participantes, si es pública) y pide confirmación con **Unirme**. Si no hay sesión, pide entrar y vuelve a la confirmación.
- SEO y vista previa en WhatsApp/Telegram/X/Facebook: `index.html` lleva `description`, Open Graph y Twitter Card con `og.png` (1200×630). Para `/join/CÓDIGO`, Vercel reescribe a `/api/og/join/CÓDIGO`, que devuelve el mismo `index.html` con título y descripción de la liga («Únete a «Amigos del 29N»…»). Las URLs absolutas salen de `APP_URL`. Si cambias de dominio, actualiza también las de `app/src/index.html`.
- WhatsApp cachea las vistas previas: si un enlace ya se compartió antes del cambio, puede tardar en actualizarse.

## Versión y actualizaciones
- **Versión de la web**: `npm run build` sella el commit y la hora de compilación (`app/scripts/write-version.mjs` → `version.generated.ts`, no versionado). En Vercel usa `VERCEL_GIT_COMMIT_SHA`.
- **Versión de la API**: `GET /api/version` (`commit`, `short`, `deploymentId`, `env`) y cabecera `x-app-version` en **todas** las respuestas.
- **Detector**: la app compara su commit con el `x-app-version` de cada llamada a la API (y al abrir/volver a la app y cada 15 min, además del aviso del service worker). Si no coinciden, hay versión nueva: recién abierta se recarga sola (una vez, sin bucles); si no, aviso «Versión nueva disponible · Recargar». Antes de recargar se activa la versión nueva del service worker para no volver a servir la caché.
- Se ve en **Perfil** (pie: «versión abc1234 · fecha») y en **Admin → Resumen** (API vs. web, «Al día» / «Desactualizada»).
- En local, `APP_COMMIT=loquesea npm run dev:local` simula un despliegue distinto para probar el aviso.

## Rellenar la porra

- Dos pasos: **1 · Escaños** (hay que cuadrar 350 para seguir) y **2 · Pactómetro** (planes A y B).
- Plantillas para no partir de cero (`app/src/app/core/templates.ts`):
  - **Resultados 2023**: el Congreso del 23J llevado a los partidos actuales (Sumar 31 → Frente Amplio 25, Podemos 4, Compromís 2; ERC → ERC-Podemos; CC → CC-PC; UPN → Otros).
  - **Estimación CIS**: el % de voto del CIS convertido a escaños con D'Hondt nacional (aproximado; el real es por provincia).
- El hemiciclo es solo una vista previa (los escaños sin asignar en gris); el reparto se ajusta con − / + o tecleando.
- La pestaña «Mi porra» muestra un aviso (!) mientras el usuario no la tenga guardada y no haya cerrado.

## Correo: remitente y contacto

| Variable | Valor recomendado | Para qué |
|---|---|---|
| `MAIL_FROM_NAME` | `WhatsHub` | Nombre del remitente que ve el usuario |
| `MAIL_FROM_EMAIL` | `whatshub@8841648.brevosend.com` (dominio de envío que Brevo asigna a la cuenta) | Remitente. Debe ser un dominio/remitente válido en Brevo o los correos fallan |
| `CONTACT_EMAIL` | la misma dirección del proyecto | Se muestra en Perfil → Contacto, en el login y en el pie del correo; también es el «Responder a» |

Orden seguro para cambiar el remitente: crear la dirección → añadirla y verificarla en Brevo → cambiar `MAIL_FROM_EMAIL` en Vercel → redesplegar.

## Anti-bots en el acceso

- **Honeypot**: el formulario de login lleva un campo oculto `website`. Si llega relleno, la API responde `ok` pero no envía correo.
- **reCAPTCHA v3** (invisible), opcional: se activa solo cuando en Vercel existen **`RECAPTCHA_SITE_KEY`** y **`RECAPTCHA_SECRET_KEY`**
  (opcional `RECAPTCHA_MIN_SCORE`, por defecto 0,5). Sin claves no se carga ningún script ni se exige nada.
  La web lee la clave pública de `/api/config`, así que basta con añadir las variables y redesplegar (no hay que tocar código).
  Al crear las claves en Google, registra el dominio `whats-hub-app.vercel.app` (y `localhost` para probar).
- Ya existente: máximo 5 solicitudes por email y hora; el código caduca y se bloquea tras 5 fallos.

### Pendiente antes del despliegue final: spam a correos ajenos

Alguien puede escribir el email de otra persona y hacer que le lleguen correos de acceso. Ideas a implementar:
1. **Enfriamiento por email**: no reenviar a la misma dirección antes de 60 s y bajar el tope a ~3/hora.
2. **Límite por IP**: máximo N solicitudes por IP y hora, y N emails *distintos* por IP (guardar la IP con hash en `login_tokens`).
3. **Tope global** de envíos por hora como freno de emergencia (protege la cuota de Brevo).
4. **Exclusión voluntaria**: enlace «No he sido yo, no volver a enviarme» en el correo → lista de bloqueo por email.
5. Con reCAPTCHA activo, exigir puntuación más alta cuando el email no existe todavía como usuario.

## Panel de administración
Entra con un email de `ADMIN_EMAILS` → **Perfil → Panel de administración** (`/ajustes/admin`):

- **Resumen**: usuarios, porras, ligas, cuenta atrás del cierre, media de escaños por partido y planes A/B más repetidos (agregados, sin revelar porras individuales).
- **Ligas**: todas las ligas con código, creador y porras rellenadas; al entrar en una, sus participantes (las puntuaciones solo tras el cierre).
- **Usuarios**: todos los usuarios con email, ligas y si tienen porra.
- **Resultados**: sube o pega un CSV, pulsa **Validar** (vista previa, no guarda) y luego **Guardar**. Todos los rankings se recalculan solos.

## Reglas de la porra
- Los escaños deben sumar 350.
- Plan A y Plan B deben ser alternativas reales: no pueden ser idénticos ni *compatibles* (si los dos son de gobierno, ningún bloque —candidato + apoyos— puede contener al otro).
- Al crear una liga se puede marcar **Porras públicas**: sus miembros ven las porras de los demás desde el principio (la puntuación sigue llegando al cierre). El creador puede activarlo o desactivarlo después desde la página de la liga, con confirmación (columna `leagues.public_predictions`).
- En cada liga, la tarjeta **«¿Qué vota tu grupo?»** resume los votantes orgullosos («En tu grupo hay 12 votantes del PP, 11 de Vox y 6 de SALF») con su gráfica.
- **Votante orgulloso** (Perfil): cada usuario puede elegir a qué partido vota; su avatar se tiñe con el color del partido y lleva una banderita. Opcional, visible para los miembros de sus ligas y se puede quitar (columna `users.voted_party_id`).
- Al entrar por primera vez se pide un nombre visible (columna `users.name_confirmed`). **Tras actualizar, aplica `npm run migrate`** en bases existentes para crear las columnas nuevas.

- **Escaños**: cabecera `party,seats`, un partido por fila (por `id` o nombre corto); lo que no esté en la lista va en «Otros»; debe sumar 350.
  ```
  party,seats
  PSOE,140
  PP,110
  Vox,60
  Otros,40
  ```
- **Pacto** (una sola fila): `kind,candidate,supporters`; `kind` es `government` o `repeat`, apoyos separados por `|`.
  ```
  kind,candidate,supporters
  government,PSOE,Vox|Otros
  ```
Acepta `,` o `;` como separador (Excel en español). Los puntos del pacto pueden subirse más tarde que los de escaños.

## Puntuación
Todos los pesos están en **un único archivo**: [`shared/scoring.config.ts`](shared/scoring.config.ts).

- **Escaños**: `1000 − Σ|predicho − real|` por partido (mínimo 0) + bonus fijo (50) por cada partido acertado exacto.
- **Pactómetro**: un plan acierta solo si coinciden candidato y conjunto exacto de apoyos (o ambos son «repetición electoral»). Acierta el Plan A → 100 % de los puntos del pacto; solo el Plan B → 50 %.
- Sin desempate: los empatados comparten posición.

---

## Desarrollo

| Comando | Qué hace |
|---|---|
| `npm test` | Tests de scoring (`shared/`), de la API (PGlite), del driver `pg` y del mailer de Brevo |
| `npm run build` | Compila la app (`app/dist/app/browser`) |
| `npm run dev:local` / `dev:neon` | Servidor local con PGlite / con la base de `.env.local` (Neon) |
| `docker compose up` | Postgres 16 + app en Docker (ver Opción A2) |
| `npm run migrate` / `npm run seed` | Esquema y partidos en la base de `DATABASE_URL_UNPOOLED` o `DATABASE_URL` |
| `npm --prefix app start` | Servidor de desarrollo de Angular en :4200 (hace proxy de `/api` a :3000, p. ej. con `vercel dev`) |
| `PARTIES_CSV=api/test/parties.fixture.csv npm run dev:local` + `node e2e/flow.cjs <carpeta>` | E2E con Playwright (2 usuarios + admin, hasta el ranking). Usa el fixture de 4 partidos; guarda capturas |

**Estructura**
```
app/      Ionic + Angular (PWA). Alias @shared/* hacia ../shared
api/      Función serverless (api/handler.ts) y lógica en api/_lib/
shared/   Tipos, validaciones y scoring, usados por app y API
db/       schema.sql y seed/parties.csv
scripts/  migrate, seed y dev-server (con endpoints /__dev/* solo para desarrollo/E2E)
e2e/      Prueba del flujo completo
docker-compose.yml   Postgres + app para pruebas en local
```

**Notas**
- Driver de base de datos: `node-postgres` en Vercel (URL pooled) y SQL sobre HTTPS (`@neondatabase/serverless`) fuera de Vercel. Se fuerza con `DB_DRIVER=pg|http`.
- El E2E contra Neon (`dev:neon`) escribe datos de prueba: úsalo en una rama de desarrollo (`neon checkout dev --create`) o limpia después.
- `neon.ts` declara también `auth: true` (Neon Auth), que **la app no usa**: el login es propio, con enlace mágico y código por email. Puedes quitarlo de `neon.ts` si no vas a migrar.
