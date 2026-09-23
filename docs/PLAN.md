# WhatsHub — Plan de desarrollo incremental

App Android escrita en .NET que sube cada día la copia de seguridad **local** de WhatsApp (chats + multimedia) a un almacenamiento en la nube **compatible con S3** (por defecto **Backblaze B2**; alternativa **AWS S3 + Glacier Deep Archive**), para no depender de Google Drive.

La comparativa de precios, Glacier y versionado está en [`STORAGE.md`](STORAGE.md).

Este documento está pensado para repartirse entre agentes: cada fase tiene objetivo, alcance, contratos, criterios de aceptación y un *prompt* sugerido. Las fases marcadas con 🔀 pueden ejecutarse en paralelo si ya existen los contratos de la fase 1.

> **v3:** destino por defecto B2 con **versionado de bucket** (sustituye a las carpetas de instantáneas y a la poda desde la app) y clase de almacenamiento configurable por categoría, para poder llevar la multimedia a Glacier Deep Archive. Dimensionado para 10–100 GB.
>
> **v2:** se descarta GitHub como destino. La copia supera los 3 GB; en GitHub habría que trocearla en partes de < 2 GiB y subir varios GB cada día a un servicio que no es de backup (sus condiciones permiten actuar ante un uso excesivo de almacenamiento). Técnicamente se podría, pero no merece la pena. La v2 cambia dos cosas: **destino S3-compatible** y **sincronización incremental**, para no volver a subir 3 GB cada día.

---

## 1. Viabilidad técnica (resumen de decisiones)

| Tema | Decisión | Motivo |
|---|---|---|
| Stack | **.NET 10 (LTS) + .NET MAUI**, target `net10.0-android` | .NET "principalmente" y una UI mínima de 3–4 pantallas. MAUI da UI + `SecureStorage` + `Preferences` sin escribir Java/Kotlin. |
| Lógica | Librería `WhatsHub.Core` (`net10.0`, sin dependencias de Android) | Se prueba en Linux/CI sin emulador; los agentes pueden trabajar sin dispositivo. |
| Qué se copia | `WhatsApp/Databases/` (chats, `msgstore*.db.crypt14/15`), `WhatsApp/Backups/` (ajustes, stickers) y, opcionalmente, `WhatsApp/Media/` (fotos, vídeos, audios, documentos). Todo cuelga de `/storage/emulated/0/Android/media/com.whatsapp/WhatsApp/` (Business: `com.whatsapp.w4b`). | El grueso de los 3 GB suele ser `Media/`, y eso cambia poco de un día a otro. |
| **Estrategia** | **Incremental por fichero.** La multimedia se sube una sola vez (sus ficheros no cambian); cada día solo van los ficheros nuevos o modificados. La base de datos de chats se sobrescribe cada día en la **misma clave**, y el **versionado del bucket** guarda las N anteriores. | La primera subida es de ~3 GB; después, solo el delta diario. La retención la aplica el servidor (reglas de ciclo de vida), no la app. |
| **Destino** | **S3-compatible** detrás de `IBackupDestination`. **Por defecto Backblaze B2** (10 GB gratis, después ~0,63 $/mes por 100 GB, versionado y Object Lock). **Perfil alternativo AWS híbrido:** DB y manifiesto en S3 Standard y multimedia en **Glacier Deep Archive** (~0,10 $/mes por 100 GB, restauración en 12–48 h). Otros: R2 (si confirma versionado), Hetzner o MinIO para > 1 TB. | Entre 10 y 100 GB todas cuestan < 1 $/mes: deciden la restauración y la protección. Detalle en `STORAGE.md`. |
| **Versionado** | **Obligatorio** en el bucket (la app lo comprueba en `ValidateAsync`). Reglas de ciclo de vida: conservar las N versiones anteriores de la DB y borrar versiones no actuales de la multimedia tras X días. Object Lock opcional (modo *Governance*, 30 días). | Retención sin código en la app y protección si roban la clave del móvil. |
| Ficheros grandes | **Subida multipart S3** (partes de 32–64 MB) **reanudable**: el `UploadId` y las partes completadas se guardan en local, y si Android mata el trabajo se continúa donde se quedó. | En el móvil, subir 3 GB de una vez sin poder reanudar es frágil. |
| Acceso a la carpeta | **SAF** (`ACTION_OPEN_DOCUMENT_TREE`) sobre `Android/media/com.whatsapp/WhatsApp`, con permiso persistente. Plan B: `MANAGE_EXTERNAL_STORAGE` (válido porque no se publica en Play Store). | La app no puede leer la carpeta sin que el usuario lo autorice; SAF lo pide una vez y lo recuerda. |
| Programación diaria | **WorkManager** (`Xamarin.AndroidX.Work.Runtime`): trabajo periódico de 24 h con retraso inicial hasta la hora objetivo (p. ej. 04:00), restricciones (Wi-Fi y, por defecto, cargando) y worker en **primer plano** (`foregroundServiceType="dataSync"`). | WhatsApp hace la copia local sobre las 02:00. WorkManager sobrevive a reinicios y al modo Doze; el primer plano permite trabajos largos. |
| Credenciales | *Access key* + *secret* **limitadas a un solo bucket y sin permiso para borrar versiones**: en B2, una *application key* de ese bucket sin `deleteFiles`; en AWS, un usuario IAM con `s3:PutObject`, `GetObject`, `ListBucket`, `AbortMultipartUpload`, `ListMultipartUploadParts`, `GetBucketVersioning` y `DeleteObject` solo si se usa el modo espejo (crea una marca de borrado), **nunca `s3:DeleteObjectVersion`**. Se guardan en `SecureStorage` (Android Keystore). | Si se filtran, no se puede destruir el histórico. |
| Clases de almacenamiento | `StorageClass` configurable **por categoría** (`Database`, `Media`, `Backups`, `Manifest`). B2 ignora el ajuste. En AWS: `STANDARD` para DB, manifiesto y Backups, y `DEEP_ARCHIVE` para Media. Se asigna **al subir** (sin coste de transición). | Permite el perfil Glacier sin cambiar código. |
| Librería S3 | **`AWSSDK.S3`** con `ServiceURL` personalizada y `ForcePathStyle` (funciona con R2, B2 y MinIO). | Madura, soporta multipart a bajo nivel. Si el APK queda demasiado grande con el *trimming*, se valora `Minio` .NET SDK. |

### Presupuesto de espacio (10–100 GB)

Almacenado ≈ `Media` + `Backups` + `DB × (1 + N versiones)`. Ejemplo con DB de 1 GB y N = 14: 15 GB solo de chats. **Si la DB pesa > 2 GB, baja N a 7.** Precios y tramos de crecimiento en [`STORAGE.md`](STORAGE.md#plan-de-crecimiento-de-10-a-100-gb). La app muestra el uso frente a una cuota configurable y avisa al 80 %.

### Riesgos y avisos

0. **Glacier (solo perfil AWS).** Lo que va a Deep Archive no se puede leer sin un *restore* previo de 12–48 h, y cada objeto se paga un mínimo de 180 días. Por eso la app nunca lee objetos de Glacier: el manifiesto y la DB van siempre en Standard.
1. **Cifrado.** La base de datos ya va cifrada por WhatsApp. **Recomendado:** activar la *copia cifrada de extremo a extremo* con **clave de 64 dígitos** (genera `crypt15`) y guardarla en tu gestor de contraseñas. **La multimedia NO va cifrada** en el disco: se sube tal cual, así que el bucket debe ser privado. Si esto te preocupa, la Fase 9 incluye cifrado propio (AES-GCM) antes de subir.
2. **Primera subida de ~3 GB.** Por Wi-Fi y con el móvil cargando puede tardar entre 30 min y varias horas. Para eso se usa la subida reanudable. Alternativa: hacer la primera carga desde el PC con la CLI, copiando antes la carpeta por USB.
3. **Ficheros borrados en el móvil.** Por defecto **no** se borran de la nube (así, si WhatsApp o tú borráis algo, sigue estando en la copia). Tendrás una opción "espejo": la app crea una marca de borrado y el versionado mantiene el fichero recuperable hasta que expire por la regla de ciclo de vida.
4. **Fabricantes agresivos con la batería** (Xiaomi, Huawei, Samsung…) pueden matar trabajos en segundo plano. Hay que pedir la exención de optimización de batería y documentar los ajustes manuales.
5. **Instalación por *sideload*** (APK firmado desde GitHub Actions). No se contempla Play Store.
6. **Los agentes no tienen móvil.** Todo lo que se puede verificar sin dispositivo va en `Core` + CLI de escritorio, probado contra un **MinIO en Docker**. Las fases Android tienen una lista de pruebas manuales que haces tú.

---

## 2. Arquitectura objetivo

```
WhatsHub.sln
├─ src/
│  ├─ WhatsHub.Core/            net10.0 — lógica pura, sin Android
│  │  ├─ Sources/               IBackupSource, SourceEntry, FileSystemBackupSource
│  │  ├─ Planning/              SyncPlanner (qué subir), filtros por categoría, BackupSelector (DB de chats a subir)
│  │  ├─ Manifest/              Manifest (estado remoto), ManifestStore
│  │  ├─ Destinations/          IBackupDestination + S3Destination (multipart reanudable)
│  │  ├─ Sync/                  SyncJob (orquesta todo), UploadStateStore (reanudación)
│  │  ├─ History/               IBackupHistory
│  │  └─ Settings/              AppSettings + ISettingsStore / ISecretStore
│  ├─ WhatsHub.Cli/             net10.0 — consola para probar Core desde el PC (y hacer la primera subida)
│  └─ WhatsHub.App/             net10.0-android (MAUI)
│     ├─ Platforms/Android/     SafBackupSource, SyncWorker, scheduler, notificaciones, permisos
│     ├─ Services/              implementaciones MAUI de los stores
│     └─ Pages/                 Estado, Configuración, Historial
└─ tests/
   ├─ WhatsHub.Core.Tests/      xUnit (unitarios)
   └─ WhatsHub.Integration.Tests/  xUnit contra MinIO (Testcontainers o docker compose en CI)
```

### Organización en el bucket

```
<bucket>/
├─ manifest.json                              ← STANDARD. Estado de lo subido (ruta → tamaño, mtime, sha256, clave, clase)
├─ databases/msgstore.db.crypt15              ← STANDARD. Misma clave cada día; el versionado guarda las N anteriores
├─ files/Backups/…                            ← STANDARD
└─ files/Media/WhatsApp Images/IMG-2026….jpg  ← B2: estándar / AWS: DEEP_ARCHIVE. Espejo incremental

Reglas de ciclo de vida (se configuran una vez en el bucket; la CLI `setup-bucket` las aplica):
  · databases/  → conservar 14 versiones no actuales (NewerNoncurrentVersions) y borrarlas a los 1 día de dejar de estar entre ellas
  · files/      → versiones no actuales y marcas de borrado: expiran a los 30 días
  · todo        → abortar multiparts incompletos a los 7 días
```

### Flujo diario

```
WorkManager (≈04:00, Wi-Fi, cargando) → SyncWorker (primer plano)
  → SyncJob.RunAsync()
     1. Reanudar subidas multipart pendientes (UploadStateStore)
     2. IBackupSource.EnumerateAsync()           → árbol de ficheros (ruta, tamaño, mtime)
     3. ManifestStore.LoadAsync()                → copia local; si falta, se baja del bucket
     4. SyncPlanner.Plan(entradas, manifiesto)   → lista de subidas:
          · Media/Backups: nuevo, o tamaño/mtime distinto
          · Databases: el msgstore más reciente → databases/<nombre> (solo si su sha256 ha cambiado)
     5. Para cada subida (de menor a mayor tamaño, con límite de concurrencia 2):
          hash en streaming → PutObject (< 64 MB) o multipart → actualizar el manifiesto cada X ficheros
     6. Modo espejo (opcional): DeleteObject de lo borrado en local → marca de borrado (la regla de ciclo de vida purga después)
     7. Subir manifest.json; registrar BackupRun; notificación con resumen
```

### Contratos (la Fase 1 los crea; el resto de fases los implementa)

```csharp
public enum EntryCategory { Database, Media, Backups, Other }

public sealed record SourceEntry(string RelativePath, long SizeBytes, DateTimeOffset LastModified,
                                 EntryCategory Category, string Locator);

public interface IBackupSource
{
    IAsyncEnumerable<SourceEntry> EnumerateAsync(CancellationToken ct);
    Task<Stream> OpenReadAsync(SourceEntry entry, CancellationToken ct);
}

public sealed record RemoteObject(string Key, long SizeBytes, DateTimeOffset LastModified);

public interface IBackupDestination
{
    Task<DestinationInfo> ValidateAsync(CancellationToken ct);   // credenciales, bucket, lectura/escritura, versionado activo, ¿Object Lock?
    Task<RemoteObject?> HeadAsync(string key, CancellationToken ct);
    Task UploadAsync(string key, Stream content, long length, StorageClass storageClass,
                     IDictionary<string,string> metadata, IProgress<long>? progress,
                     CancellationToken ct);                              // decide simple/multipart y reanuda
    IAsyncEnumerable<RemoteObject> ListAsync(string prefix, CancellationToken ct);
    IAsyncEnumerable<RemoteVersion> ListVersionsAsync(string key, CancellationToken ct);
    Task DeleteAsync(string key, CancellationToken ct);                  // solo marca de borrado; nunca borra versiones
    Task<Stream> DownloadAsync(string key, string? versionId, CancellationToken ct);
    Task<RestoreState> RequestRestoreAsync(string key, RestoreTier tier, int days, CancellationToken ct); // Glacier; en otros proveedores devuelve Ready
}

public enum StorageClass { Standard, InfrequentAccess, GlacierInstant, GlacierFlexible, DeepArchive }
public enum RestoreTier { Bulk, Standard, Expedited }
public enum RestoreState { Ready, InProgress, NotRequested }
public sealed record RemoteVersion(string Key, string VersionId, long SizeBytes, DateTimeOffset LastModified, bool IsLatest, bool IsDeleteMarker);
public sealed record DestinationInfo(bool VersioningEnabled, bool ObjectLockEnabled, bool SupportsStorageClasses);

public sealed record ManifestEntry(string RelativePath, string Key, long SizeBytes,
                                   DateTimeOffset LastModified, string Sha256, DateTimeOffset UploadedAt);
public sealed record Manifest(int Version, DateTimeOffset UpdatedAt, IReadOnlyDictionary<string, ManifestEntry> Files);

public interface ISecretStore   { Task<string?> GetAsync(string key); Task SetAsync(string key, string value); Task RemoveAsync(string key); }
public interface ISettingsStore { AppSettings Load(); void Save(AppSettings settings); }
public interface IBackupHistory { Task AddAsync(BackupRun run); Task<IReadOnlyList<BackupRun>> LatestAsync(int count); }

public enum BackupRunStatus { Completed, PartiallyCompleted, NothingToDo, SourceUnavailable, Failed }
public sealed record BackupRun(DateTimeOffset StartedAt, DateTimeOffset FinishedAt, BackupRunStatus Status,
                               int FilesUploaded, long BytesUploaded, int FilesPending, string? Error);

public sealed record AppSettings(
    string? SourceTreeUri,                 // URI SAF persistida (raíz WhatsApp/)
    string Endpoint, string Region, string Bucket,   // p. ej. https://<account>.r2.cloudflarestorage.com, "auto"
    bool IncludeMedia, IReadOnlySet<string> MediaFolders,   // p. ej. Images, Video, Voice Notes, Documents
    TimeOnly DailyTime,                    // 04:00
    bool WifiOnly, bool RequireCharging,   // true, true
    IReadOnlyDictionary<EntryCategory, StorageClass> StorageClasses, // por defecto todo Standard; perfil AWS: Media → DeepArchive
    bool MirrorDeletes,                    // false
    long QuotaBytes);                      // p. ej. 50 GB → avisos de espacio
// La retención (N versiones, días de gracia) vive en las reglas de ciclo de vida del bucket, no en la app.
```

---

## 3. Fases

Convenciones para todas las fases:
- Una rama por fase, PR pequeño, `dotnet build` + `dotnet test` en verde antes de hacer push.
- Nada de secretos en el repo. Credenciales solo en `SecureStorage` (app) o variables de entorno `WHATSHUB_S3_*` (CLI/tests).
- Logs sin credenciales ni contenido de ficheros. Las rutas de multimedia pueden revelar información: se registran solo como contadores o de forma abreviada.
- Código y comentarios en inglés; documentación de usuario en español.

---

### Fase 0 — Verificación y cuenta (manual, tú) ⏱ 20 min

1. WhatsApp → Ajustes → Chats → Copia de seguridad: hora de la copia, si la copia E2E está activa y el tipo de clave.
2. Con un explorador de archivos, dentro de `Android/media/com.whatsapp/WhatsApp/`, apunta el **tamaño por carpeta**: `Databases/` (y el tamaño del `msgstore.db.cryptNN`), `Backups/`, `Media/` y sus subcarpetas principales. **Esto decide el tramo de coste y cuántas versiones de la DB conservar.**
3. Elige el perfil (ver [`STORAGE.md`](STORAGE.md)) y crea un **bucket privado con versionado**:
   - **Backblaze B2 (recomendado):** bucket privado, *Object Lock* activado al crearlo (opcional), versionado "Keep all versions". Después crea una *Application Key* restringida a ese bucket con `listBuckets, listFiles, readFiles, writeFiles, readBucketEncryption, readBucketRetentions` (**sin `deleteFiles`**). Apunta el endpoint S3 (`s3.<region>.backblazeb2.com`), el keyID y la clave.
   - **AWS híbrido (Glacier):** bucket en `eu-west-3` (París) o `eu-south-2` (España) con versionado y bloqueo de acceso público, y un usuario IAM con la política mínima de la sección 1. Activa una alerta de facturación de AWS Budgets a 2 $.
   - Las reglas de ciclo de vida las aplica la CLI (`whatshub setup-bucket`, Fase 4), así quedan versionadas en el repo.
4. Versión de Android y fabricante del móvil.

**Salida:** rellenar la tabla "Datos del dispositivo" al final de este documento.

---

### Fase 1 — Esqueleto de solución y CI 🧱

**Objetivo:** solución compilable con los proyectos, los contratos de la sección 2 y CI.

- `global.json` fijando el SDK .NET 10; `Directory.Build.props` con `Nullable=enable`, `TreatWarningsAsErrors=true`.
- Proyectos `WhatsHub.Core`, `WhatsHub.Cli`, `WhatsHub.Core.Tests`, `WhatsHub.Integration.Tests` y `WhatsHub.App` (MAUI, solo Android, `ApplicationId=com.diegotorres.whatshub`, `SupportedOSPlatformVersion=26`).
- Interfaces y records de la sección 2 (sin implementación).
- `docker-compose.yml` con MinIO para desarrollo y tests.
- `.github/workflows/ci.yml`:
  - job `core`: build + tests unitarios.
  - job `integration`: levanta MinIO como *service container* y ejecuta los tests de integración.
  - job `android`: workload `maui-android`, `dotnet publish -f net10.0-android -c Release`, APK como artefacto.

Aceptación: los tres jobs en verde y el APK descargable.

> **Prompt:** "Lee `docs/PLAN.md` (sección 2 y Fase 1). Crea la solución .NET 10 con los proyectos, contratos, docker-compose de MinIO y workflow de CI indicados. No implementes lógica."

---

### Fase 2 — Origen y planificador incremental en Core 🔀

**Objetivo:** dado el árbol local y el manifiesto, decidir exactamente qué subir.

- `FileSystemBackupSource`: recorre una raíz `WhatsApp/`, asigna una `EntryCategory` por la primera carpeta e ignora `.Statuses`, `.nomedia`, `*.tmp`, `Sent/` si se configura, etc.
- `BackupSelector.PickLatestDatabase`: prioriza `msgstore.db.cryptNN`; si no, el de fecha más reciente en el nombre (`msgstore-AAAA-MM-DD.1.db.cryptNN`). Descarta ficheros modificados hace menos de 10 min (WhatsApp podría estar escribiéndolos).
- `SyncPlanner.Plan(entries, manifest, settings)` → `SyncPlan { Uploads, SnapshotUpload?, SnapshotsToDelete, MirrorDeletes, TotalBytes }`:
  - Media/Backups: sube si la ruta no está en el manifiesto o si difieren el tamaño o el mtime.
  - Clave remota: `files/<ruta relativa normalizada>` (con `/`, en NFC y escapando caracteres problemáticos).
  - DB: clave fija `databases/<nombre>`; se omite si el sha256 coincide con el último subido (manifiesto).
  - Cada subida lleva su `StorageClass` según la categoría (`AppSettings.StorageClasses`).
  - Orden: primero la DB de chats (lo más valioso) y después la multimedia de menor a mayor tamaño.
- `Sha256Hasher.ComputeAsync(Stream)` en streaming (buffer de 1 MiB).
- `Manifest` serializable con `System.Text.Json` (**source generators**, para que el *trimming* de Android no lo rompa).

Aceptación: tests para ficheros nuevos, modificados y borrados, manifiesto vacío (primera subida), mismo día con dos ejecuciones, asignación de clase por categoría, nombres con emojis/espacios y un árbol de 50 000 ficheros planificado en < 2 s.

> **Prompt:** "Implementa la Fase 2 de `docs/PLAN.md` en `WhatsHub.Core` con tests xUnit. Sin dependencias de Android ni de red."

---

### Fase 3 — Destino S3 con multipart reanudable 🔀

**Objetivo:** `S3Destination : IBackupDestination` sobre `AWSSDK.S3`.

- Configuración: `ServiceURL = Endpoint`, `ForcePathStyle = true`, `AuthenticationRegion = Region`. Compatibilidad con R2: desactivar las opciones de checksum que R2 no soporte (**verificar** `RequestChecksumCalculation`/`ResponseChecksumValidation` con la versión del SDK usada).
- `ValidateAsync`: `GetBucketVersioning` (**error si no está `Enabled`**), `GetObjectLockConfiguration`, escribe y lee `.whatshub-probe`; errores claros (credenciales, bucket inexistente, versionado desactivado, reloj del móvil desfasado → `RequestTimeTooSkewed`). No necesita permiso de borrado: la sonda se sobrescribe siempre en la misma clave.
- `StorageClass` → cabecera `x-amz-storage-class` (en `PutObject` e `InitiateMultipartUpload`). Si el proveedor no lo soporta (B2, MinIO), se omite.
- `RequestRestoreAsync`: `RestoreObject` (tier Bulk/Standard) + consulta de `x-amz-restore` en `HeadObject`. En objetos que no están en Glacier devuelve `Ready`.
- `UploadAsync`:
  - `< 64 MB` → `PutObject` con `Content-Length` conocido.
  - `≥ 64 MB` → multipart con partes de 32 MB (configurable; S3 exige ≥ 5 MB salvo la última), leyendo del `Stream` con `Seek` hasta el offset de la parte.
  - **Reanudación:** `UploadStateStore` guarda `{key, uploadId, partSize, sourceSize, sourceMtime, parts[{n, etag}]}` tras cada parte. Al reanudar, `ListParts` para reconciliar; si el fichero de origen ha cambiado, `AbortMultipartUpload` y se empieza de nuevo.
  - Metadatos `x-amz-meta-sha256`, `x-amz-meta-mtime`.
- Limpieza: la regla de ciclo de vida aborta los multiparts huérfanos; la app solo aborta los suyos si el origen ha cambiado.
- Reintentos con backoff exponencial (Polly o manual) para errores de red, 5xx y `SlowDown`; nunca para 403 o `NoSuchBucket`.

Aceptación (contra MinIO en Docker):
- subir 200 MB en multipart, **matar el proceso a mitad**, relanzar y comprobar que solo se suben las partes restantes y que el objeto final coincide byte a byte;
- modificar el origen entre intentos → se aborta y se sube de nuevo;
- bucket con versionado: subir 3 veces la misma clave → `ListVersionsAsync` devuelve 3 versiones; `DeleteAsync` crea una marca de borrado y la versión anterior sigue descargable;
- `StorageClass` se envía (se comprueba con un handler que captura cabeceras; MinIO lo acepta o lo ignora).

> **Prompt:** "Implementa la Fase 3 de `docs/PLAN.md`: `S3Destination` con AWSSDK.S3, multipart reanudable con estado persistido, y tests de integración contra MinIO (docker)."

---

### Fase 4 — Orquestador + CLI de escritorio

**Objetivo:** `SyncJob` completo y una CLI para probar el flujo y hacer la **primera carga desde el PC**.

- `SyncJob.RunAsync(ct)` sigue el flujo de la sección 2. Nunca lanza excepciones: devuelve `BackupRun`. Guarda el manifiesto cada 50 ficheros o 500 MB, para que al cortarse no se repita trabajo. Si se cancela, devuelve `PartiallyCompleted` con los ficheros pendientes.
- Modo espejo: `DeleteAsync` de lo borrado en local (solo marca de borrado) y marcar `deletedAt` en el manifiesto.
- Cálculo de uso (suma del manifiesto + versiones de la DB vía `ListVersionsAsync`) frente a `QuotaBytes`; aviso a partir del 80 %.
- CLI (System.CommandLine):
  - `whatshub validate`
  - `whatshub setup-bucket --profile b2|aws --keep-db-versions 14 --grace-days 30` (usa credenciales de administrador **del PC**, nunca las del móvil: activa el versionado si falta y aplica las reglas de ciclo de vida)
  - `whatshub plan --source <dir>` (simulación: qué subiría y cuánto ocupa)
  - `whatshub run --source <dir> [--no-media]`
  - `whatshub usage`
  - `whatshub versions databases/msgstore.db.crypt15` (lista las versiones de la DB con fecha y tamaño)
  - `whatshub restore --to <dir> [--db-version <id>|--date AAAA-MM-DD] [--no-media] [--tier bulk|standard]` (con objetos en Glacier: pide el *restore*, guarda el estado y se puede relanzar hasta que todo esté `Ready`)

Aceptación: con un árbol falso (1 DB + 500 ficheros de media), `run` sube todo; un segundo `run` da `NothingToDo`; al añadir 3 fotos solo se suben esas 3; `restore --date` recupera la versión de la DB de ese día y reproduce el árbol con los mismos hashes; con un destino falso que simula Glacier, `restore` pasa por `InProgress` → `Ready`.

---

### Fase 5 — App Android: acceso a la carpeta (SAF) 📱

- `SafBackupSource : IBackupSource`: recorre el árbol con `DocumentsContract.buildChildDocumentsUriUsingTree` + consultas al `ContentResolver` (mucho más rápido que `DocumentFile` en árboles grandes: pide solo `document_id`, nombre, tamaño, mtime y mime). `OpenReadAsync` con `ContentResolver.OpenFileDescriptor` → `FileStream` **con Seek** (lo necesita la reanudación multipart).
- Selector con `EXTRA_INITIAL_URI` apuntando a `primary:Android/media/com.whatsapp/WhatsApp` (y la variante `w4b`), con `TakePersistableUriPermission`.
- Si se pierde el permiso → estado "Requiere volver a elegir carpeta" + notificación.
- Plan B (ajuste "acceso total"): `MANAGE_EXTERNAL_STORAGE` + `FileSystemBackupSource`.

Pruebas manuales (tú): elegir la carpeta, reiniciar el móvil y comprobar que la app sigue listando; comparar el tiempo de enumeración de toda la carpeta Media (objetivo: < 30 s).

---

### Fase 6 — App Android: configuración y credenciales 📱🔀

UI mínima (MAUI `Shell`, 3 pestañas):

1. **Estado**: última ejecución (estado, ficheros, MB, duración), progreso en curso, próxima ejecución, **uso del bucket frente a la cuota** (barra), botón **"Sincronizar ahora"**.
2. **Configuración**: carpeta; perfil (B2 / AWS híbrido con Glacier / R2 / MinIO / personalizado → rellena endpoint y clases de almacenamiento), bucket, access key, secret (se muestra enmascarado); incluir multimedia y qué subcarpetas; hora, solo Wi-Fi, solo cargando; cuota de aviso; modo espejo; botón **"Probar conexión"** (avisa si el versionado está desactivado o Object Lock ausente).
3. **Historial**: últimas 50 `BackupRun`.

- `MauiSecretStore` (SecureStorage), `MauiSettingsStore` (Preferences), `SqliteBackupHistory` y `SqliteUploadStateStore` (`sqlite-net-pcl`); el manifiesto local va como fichero JSON en el almacenamiento interno de la app.
- MVVM con `CommunityToolkit.Mvvm`; los ViewModels solo dependen de interfaces de Core.

Aceptación: los ajustes persisten tras cerrar la app; "Probar conexión" da errores comprensibles.

---

### Fase 7 — App Android: ejecución programada 📱

- `SyncWorker` (WorkManager) → `SyncJob.RunAsync`, en primer plano (`SetForegroundAsync`, tipo `dataSync`) con notificación de progreso (MB subidos / total, fichero actual). Permisos: `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS`, `INTERNET`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK`.
- Límite de Android 15+ para `dataSync` (~6 h por cada 24 h): al llegar a `onStopped`/timeout se guarda el estado y se reprograma. La siguiente ejecución continúa gracias a la reanudación.
- `SyncScheduler.Schedule(AppSettings)`: `PeriodicWorkRequest` de 24 h, `ExistingPeriodicWorkPolicy.Update`, retraso inicial hasta `DailyTime`, restricciones (`Unmetered`, `RequiresCharging`), backoff exponencial. Si queda trabajo pendiente (`PartiallyCompleted`), encola un `OneTimeWorkRequest` de continuación con las mismas restricciones.
- "Sincronizar ahora" = `OneTimeWorkRequest` con nombre único (`ExistingWorkPolicy.Keep`, para que no corra en paralelo con la diaria).
- Exención de optimización de batería + enlace a dontkillmyapp.com para tu fabricante.
- Notificación final con resumen, o de error con la acción "Abrir app".

Pruebas manuales: primera subida completa por Wi-Fi (desactivando el Wi-Fi a mitad y volviendo a activarlo: debe reanudar); forzar con `adb shell cmd jobscheduler run -f com.diegotorres.whatshub <id>`; comprobar al día siguiente que solo se ha subido el delta.

---

### Fase 8 — Endurecimiento

- Verificación post-subida (tamaño con `HeadObject`; sha256 opcional en una muestra aleatoria cada semana).
- Reconstrucción del manifiesto desde el bucket (`ListObjects` + metadatos) si se pierde el local y el remoto.
- Aviso si no hay una sincronización correcta en 3 días.
- Firma del APK en CI con keystore en *secrets* y publicación del APK como release del repo de la app.
- `docs/USO.md`: instalación, alta en B2/AWS, `setup-bucket`, configuración y **restauración** (con la CLI `restore` → copiar `WhatsApp/` al móvil nuevo, renombrar la versión de la DB elegida a `Databases/msgstore.db.cryptNN` → instalar WhatsApp → restaurar con la clave E2E).

---

### Fase 9 — Opcionales (backlog)

- Cifrado propio de la multimedia (AES-GCM, clave derivada de una contraseña con Argon2/PBKDF2) antes de subir.
- Deduplicación por contenido (clave = sha256) para fotos reenviadas que WhatsApp guarda varias veces.
- `whatshub migrate --from <perfil> --to <perfil>` para cambiar de proveedor al superar los ~100 GB (p. ej. B2 → Hetzner).
- Otros destinos: WebDAV/Nextcloud, SFTP.
- Filtros por antigüedad ("no subir vídeos de más de 500 MB", "solo los últimos 12 meses de Media").
- Tile de ajustes rápidos "Sincronizar ahora".

---

## 4. Orden y paralelización sugeridos

```
Fase 0 (tú) ─┐
Fase 1 ──────┼─► Fase 2 ─┐
             └─► Fase 3 ─┴─► Fase 4 ─► Fase 5 ─┬─► Fase 7 ─► Fase 8
                              Fase 6 (UI) ─────┘
```

- Hito **MVP-PC** (fases 1–4): `setup-bucket` configura el bucket, la CLI hace la primera carga de ~3 GB y las siguientes ejecuciones solo suben el delta; `restore --date` recupera los chats de un día concreto.
- Hito **MVP-Móvil** (5–7): sincronización diaria automática y reanudable desde el teléfono.
- Hito **Estable** (8).

## 5. Datos del dispositivo (rellenar en la Fase 0)

| Dato | Valor |
|---|---|
| Fabricante / modelo | |
| Versión de Android | |
| WhatsApp o WhatsApp Business | |
| Hora de la copia local | |
| Copia E2E activada / tipo de clave | |
| Tamaño `Databases/` (y del `msgstore.db.cryptNN`) | |
| Tamaño `Backups/` | |
| Tamaño `Media/` (y subcarpetas principales) | |
| Perfil (B2 / AWS híbrido) y bucket | |
| Versiones de la DB a conservar (N) | |
| Endpoint / región | |
