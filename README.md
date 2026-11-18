# WhatsHub
## Desarrollo
- `npm test` — tests de scoring (`shared/`) y de la API (PGlite en memoria).
- Base de datos: `psql "$DATABASE_URL" -f db/schema.sql` y `npx tsx scripts/seed.ts` (lista de partidos en `db/seed/parties.csv`).
- Variables de entorno: ver `.env.example`.
- Resultados oficiales: el admin sube un CSV a `PUT /api/admin/results/seats` (`party,seats`) y `PUT /api/admin/results/pact` (`kind,candidate,supporters` con apoyos separados por `|`). Añade `?dryRun=1` para validar sin guardar.

### App (Ionic + Angular, PWA)
- `cd app && npm ci && npm start` — dev server en :4200, con proxy de `/api` a :3000 (`vercel dev`).
- `npm --prefix app run build` — build de producción (`app/dist/app/browser`).
- Tailwind 3 con `preflight: false` (lo resetea Ionic). Imports compartidos con la API vía alias `@shared/*`.
- Despliegue: `vercel.json` construye la app y sirve la API desde `api/[...path].ts`; las rutas no-API caen en `index.html`.

### Servidor local y E2E (sin Neon ni Resend)
- `npm --prefix app run build && npx tsx scripts/dev-server.ts` — API real sobre PGlite en memoria + app en http://localhost:4300. Los emails se imprimen en consola. Admin por defecto: `admin@x.es` (`ADMIN_EMAILS` para cambiarlo).
- `node e2e/flow.cjs <carpeta>` — recorre el flujo completo con Playwright (crear liga, invitar, porras, resultados por CSV, cierre y ranking) y guarda capturas. Los endpoints `/__dev/*` solo existen en este servidor.
