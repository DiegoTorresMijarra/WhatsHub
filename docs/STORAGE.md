# Almacenamiento: comparativa y decisión (10–100 GB)

> Precios consultados en septiembre de 2026 en fuentes secundarias (las páginas oficiales no eran accesibles desde el entorno de trabajo). Están en USD, región US East para AWS (en las regiones de la UE suelen ser iguales o hasta un ~10 % más caros) y **sin IVA** (en España se suma un 21 %). **Confírmalos en la calculadora de cada proveedor antes de dar de alta nada.**

## 1. Tarifas base

| Opción | Almacenamiento $/GB·mes | Gratis | Subida (PUT) | Recuperar / descargar | Estancia mínima | Tamaño mínimo facturable | Versionado | Object Lock |
|---|---|---|---|---|---|---|---|---|
| **AWS S3 Standard** | 0,023 | — ¹ | 0,005 $/1000 | 0,09 $/GB de salida (100 GB/mes gratis en toda la cuenta) | — | — | ✅ | ✅ |
| **S3 Standard-IA** | 0,0125 | — | 0,01 $/1000 | +0,01 $/GB | 30 días | 128 KB | ✅ | ✅ |
| **S3 Glacier Instant Retrieval** | 0,004 | — | 0,02 $/1000 | +0,03 $/GB, inmediato | 90 días | 128 KB | ✅ | ✅ |
| **S3 Glacier Flexible Retrieval** | 0,0036 | — | 0,03 $/1000 | *restore* previo: de minutos (0,03 $/GB) a 5–12 h (gratis en bulk) | 90 días | +40 KB de sobrecarga por objeto | ✅ | ✅ |
| **S3 Glacier Deep Archive** | **0,00099** | — | 0,05 $/1000 | *restore* previo: 12 h (0,02 $/GB) o **48 h (0,0025 $/GB)** | **180 días** | +40 KB de sobrecarga por objeto | ✅ | ✅ |
| **Cloudflare R2** | 0,015 | **10 GB** | 4,50 $/millón | **salida gratis** | — | — | ⚠️ verificar ² | ✅ (bucket locks) |
| **Backblaze B2** | **0,00695** (6,95 $/TB) | **10 GB** | gratis | salida gratis hasta 3× lo almacenado | — | — | ✅ (nativo) | ✅ |
| **Hetzner Object Storage** | tarifa plana **6,49 €/mes** con ~1 TB + 1 TB de salida | — | gratis | incluida | — | — | ✅ | ✅ |
| Wasabi | 6,99 $/TB, pero **mínimo 1 TB facturado** | — | — | — | 90 días | — | ✅ | ✅ |

¹ Las cuentas nuevas de AWS reciben créditos de prueba en lugar de los antiguos 5 GB gratis durante 12 meses.
² A finales de 2025 el versionado de R2 estaba "en el roadmap"; hay fuentes de 2026 que lo dan por disponible. Hay que comprobarlo antes de elegir R2.

## 2. Coste mensual estimado (solo almacenamiento)

| Datos guardados | S3 Standard | Glacier IR | **Deep Archive** | R2 | **B2** | Hetzner |
|---|---|---|---|---|---|---|
| 10 GB | 0,23 $ | 0,04 $ | **0,01 $** | 0 $ | **0 $** | 6,49 € |
| 50 GB | 1,15 $ | 0,20 $ | **0,05 $** | 0,60 $ | **0,28 $** | 6,49 € |
| 100 GB | 2,30 $ | 0,40 $ | **0,10 $** | 1,35 $ | **0,63 $** | 6,49 € |

Coste de las **peticiones** (primera carga de ~30 000 ficheros de WhatsApp más un delta de ~100 al día):
- Deep Archive: 30 000 × 0,05 $/1000 = **1,50 $ una sola vez**, y después ~0,15 $/mes.
- La sobrecarga de 40 KB por objeto (8 KB facturados como Standard y 32 KB como Deep Archive) supone ~1,2 GB con 30 000 objetos, **< 0,03 $/mes**.
- B2 y Hetzner no cobran por subir.

**Conclusión: entre 10 y 100 GB todas las opciones de pago salen por menos de 1 $ al mes, salvo Hetzner** (tarifa plana, que solo compensa a partir de ~1 TB). **El precio no decide. Deciden la velocidad de restauración, la complejidad y la protección frente a borrados.**

## 3. ¿Y Glacier?

Glacier Deep Archive es **el almacenamiento más barato** (0,10 $/mes por 100 GB) y encaja con una copia que *casi nunca* se lee. Pero tiene contrapartidas:

| Pega | Impacto en WhatsHub |
|---|---|
| **No se lee al instante.** Primero hay que pedir un *restore* (12–48 h) y después descargar. | Si pierdes el móvil, esperas hasta 2 días para recuperar los chats. La app **no puede** leer nada guardado en Glacier (el manifiesto tiene que ir en Standard). |
| **Estancia mínima de 180 días.** | Guardar una copia diaria de la base de datos y conservar solo 7 no ahorra nada: cada copia se paga 180 días. Con una DB de 1 GB son ~180 GB facturados, unos **0,18 $/mes** (barato igualmente, pero hay que saberlo). |
| **Restauración con dos pasos.** | La CLI necesita `RestoreObject` → esperar consultando `x-amz-restore` → `GET`. Supone más código y más pruebas. |
| **Salida de AWS a 0,09 $/GB** (100 GB/mes gratis). | Restaurar 100 GB en bulk cuesta ~0,25 $ más 0 $ de salida (entra en los 100 GB gratis). Asumible. |
| Glacier Instant Retrieval y Standard-IA facturan un mínimo de 128 KB por objeto. | Notas de voz y miniaturas de < 128 KB se facturan como si ocuparan 128 KB. Con Deep Archive esto no pasa. |

**Veredicto:** Glacier es viable y barato, pero solo tiene sentido **para la multimedia**, no para la base de datos de chats, que es lo que querrás recuperar rápido al cambiar de móvil.

## 4. Versionado (aplica a S3, B2, Hetzner y MinIO)

Con el versionado activado en el bucket, **cada sobrescritura guarda la versión anterior** y **cada borrado solo añade una "marca de borrado"**. Esto simplifica el diseño:

- **Chats:** se sube siempre a la **misma clave** `databases/msgstore.db.crypt15`. El bucket guarda las versiones anteriores y una **regla de ciclo de vida** conserva las N más recientes (`NoncurrentVersionExpiration` con `NewerNoncurrentVersions = N`, o por días). Desaparece la carpeta `snapshots/AAAA-MM-DD/` y la poda en la app.
- **Multimedia:** si activas el modo espejo y la app borra algo, el fichero sigue recuperable durante el periodo de gracia que fije la regla de ciclo de vida.
- **Protección frente a credenciales robadas:** la clave del móvil se crea **sin permiso para borrar versiones** (`s3:DeleteObjectVersion` en AWS; en B2, sin la capacidad `deleteFiles`). Aunque alguien robe la clave, **no puede destruir el histórico**: solo el ciclo de vida del servidor elimina versiones antiguas.
- **Object Lock (opcional):** hace inmutables las versiones durante X días, ni siquiera tú puedes borrarlas. Es la protección más fuerte, pero hay que activarlo **al crear el bucket**. Recomendado en modo *Governance* con 30 días.

Cuidado con el coste: el versionado **multiplica el tamaño de la base de datos por N**. Con 100 GB en total, la mayor parte debería ser multimedia (que no cambia) y no N copias de la DB.

## 5. Recomendación

| Perfil | Opción | Coste a 100 GB | Restauración |
|---|---|---|---|
| **Por defecto (recomendado)** | **Backblaze B2**, un bucket con versionado + ciclo de vida + Object Lock | ~0,63 $/mes | Inmediata, descarga gratis |
| **Máximo ahorro con AWS** | **Híbrido AWS S3**: `databases/` y `manifest.json` en **S3 Standard** (versionado, N = 7) y `files/Media/` en **Glacier Deep Archive** (subida directa con `StorageClass=DEEP_ARCHIVE`, sin coste de transición) | ~0,10 $ + DB × 7 × 0,023 $ (≈ 0,26 $ con DB de 1 GB) ≈ **0,36 $/mes** | Chats inmediatos; multimedia en 12–48 h |
| Si R2 confirma el versionado | Cloudflare R2 | ~1,35 $/mes (gratis hasta 10 GB) | Inmediata, descarga gratis |
| Si superas ~1 TB | Hetzner Object Storage o MinIO propio | 6,49 €/mes fijos | Inmediata |

**Elijo B2 como opción por defecto.** Cuesta lo mismo en la práctica que el híbrido de AWS (la diferencia es de ~3 $ al año), restaura todo al instante y no obliga a implementar el flujo de *restore* de Glacier. **El código se diseña para que el híbrido de AWS sea solo cuestión de configuración** (clase de almacenamiento por categoría), así puedes cambiar sin reescribir nada.

### Plan de crecimiento de 10 a 100 GB

| Tramo | Qué ocupa | Acción |
|---|---|---|
| 0–10 GB | Primera carga (~3 GB de multimedia + DB + versiones) | B2 gratis. Ciclo de vida: 14 versiones de la DB y 30 días para lo borrado. |
| 10–50 GB | La multimedia crece ~1–3 GB/mes | < 0,30 $/mes. La app avisa al 80 % de la cuota que configures (p. ej. 50 GB) para no llevarte sorpresas. |
| 50–100 GB | Años de multimedia, vídeos | Revisar los filtros (excluir vídeos > X MB, `Sent/`, estados). Si la DB pesa > 2 GB, bajar N a 7. Opcional: pasar a AWS híbrido con Deep Archive para la multimedia. |
| > 100 GB | — | Pasar a Hetzner (tarifa plana) o MinIO propio. La app solo cambia endpoint y claves; la CLI `migrate` copia de un bucket a otro. |

## Fuentes

- [S3 Pricing (AWS)](https://aws.amazon.com/s3/pricing/)
- [Glacier and Deep Archive Pricing: The Complete 2026 Cost Guide](https://securityboulevard.com/2026/06/glacier-and-deep-archive-pricing-the-complete-2026-cost-guide/)
- [Glacier and Deep Archive Pricing Guide (Usage.ai)](https://www.usage.ai/blogs/aws/storage-cost/glacier-deep-archive-pricing/)
- [AWS Glacier Pricing – How to Calculate the Real Cost (Arq)](https://www.arqbackup.com/aws-glacier-pricing.html)
- [S3 Storage Class Pricing: When Each Tier Actually Saves](https://spendark.com/blog/s3-storage-class-pricing/)
- [Cloudflare R2 Pricing 2026 (Mecanik)](https://mecanik.dev/en/posts/cloudflare-r2-pricing-explained-real-costs-vs-s3-and-backblaze/)
- [R2 Pricing: The 3 Costs Cloudflare Buries (LeanOps)](https://leanopstech.com/blog/cloudflare-r2-pricing-2026/)
- [R2 object versioning – Cloudflare Developers](https://www.answeroverflow.com/m/1445118038889205820?focus=1445118038889205820)
- [Cloudflare R2 vs AWS S3 in 2026](https://www.kunalganglani.com/blog/cloudflare-r2-vs-aws-s3)
- [B2 Cloud Storage Pricing (Backblaze)](https://www.backblaze.com/cloud-storage/pricing)
- [Backblaze B2 Pricing 2026: $6.95/TB](https://comparebestai.com/tools/backblaze-b2)
- [Hetzner Object Storage](https://www.hetzner.com/storage/object-storage/) · [Versioning – Hetzner Docs](https://docs.hetzner.com/storage/object-storage/howto-protect-objects/protect-versioning/)
- [Hetzner Object Storage tenant backups (bex.co)](https://bex.co/blog/2026/09/11/hetzner-object-storage-tenant-backup-backend)
