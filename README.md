# WhatsHub
## Desarrollo
- `npm test` — tests de scoring (`shared/`) y de la API (PGlite en memoria).
- Base de datos: `psql "$DATABASE_URL" -f db/schema.sql` y `npx tsx scripts/seed.ts` (lista de partidos en `db/seed/parties.csv`).
- Variables de entorno: ver `.env.example`.
- Resultados oficiales: el admin sube un CSV a `PUT /api/admin/results/seats` (`party,seats`) y `PUT /api/admin/results/pact` (`kind,candidate,supporters` con apoyos separados por `|`). Añade `?dryRun=1` para validar sin guardar.
