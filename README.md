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
