# WhatsHub — Plan de desarrollo incremental

App Android escrita en .NET que sube cada día la copia de seguridad **local** de WhatsApp (chats + multimedia) a un almacenamiento en la nube **compatible con S3** (Cloudflare R2, Backblaze B2, MinIO propio…), para no depender de Google Drive.

Este documento está pensado para repartirse entre agentes: cada fase tiene objetivo, alcance, contratos, criterios de aceptación y un *prompt* sugerido. Las fases marcadas con 🔀 pueden ejecutarse en paralelo si ya existen los contratos de la fase 1.

> **Cambio respecto a la v1:** se descarta GitHub como destino. La copia supera los 3 GB; en GitHub habría que trocearla en partes de < 2 GiB y subir varios GB cada día a un servicio que no es de backup (sus condiciones permiten actuar ante un uso excesivo de almacenamiento). Técnicamente se podría, pero no merece la pena. La v2 cambia dos cosas: **destino S3-compatible** y **sincronización incremental**, para no volver a subir 3 GB cada día.

---

## 1. Viabilidad técnica (resumen de decisiones)

| Tema | Decisión | Motivo |
|---|---|---|
| Stack | **.NET 10 (LTS) + .NET MAUI**, target `net10.0-android` | .NET "principalmente" y una UI mínima de 3–4 pantallas. MAUI da UI + `SecureStorage` + `Preferences` sin escribir Java/Kotlin. |
| Lógica | Librería `WhatsHub.Core` (`net10.0`, sin dependencias de Android) | Se prueba en Linux/CI sin emulador; los agentes pueden trabajar sin dispositivo. |
| Qué se copia | `WhatsApp/Databases/` (chats, `msgstore*.db.crypt14/15`), `WhatsApp/Backups/` (ajustes, stickers) y, opcionalmente, `WhatsApp/Media/` (fotos, vídeos, audios, documentos). Todo cuelga de `/storage/emulated/0/Android/media/com.whatsapp/WhatsApp/` (Business: `com.whatsapp.w4b`). | El grueso de los 3 GB suele ser `Media/`, y eso cambia poco de un día a otro. |
| **Estrategia** | **Incremental por fichero.** La multimedia se sube una sola vez (sus ficheros no cambian); cada día solo van los ficheros nuevos o modificados. De la base de datos de chats se guarda una **instantánea diaria** con retención de N días. | La primera subida es de ~3 GB; después, solo el delta diario (normalmente decenas o cientos de MB). |
| **Destino** | **Almacenamiento de objetos S3-compatible** detrás de `IBackupDestination`. Opciones gratuitas: **Cloudflare R2** (~10 GB gratis, sin coste de descarga) o **Backblaze B2** (~10 GB gratis). Si te quedas corto: **MinIO** en un PC/NAS de casa, sin límite. | Una sola implementación sirve para todos. Es lo que querías ("S3 o MinIO") dentro de una capa gratuita. *Comprueba las condiciones actuales en la Fase 0.* |
| Ficheros grandes | **Subida multipart S3** (partes de 32–64 MB) **reanudable**: el `UploadId` y las partes completadas se guardan en local, y si Android mata el trabajo se continúa donde se quedó. | En el móvil, subir 3 GB de una vez sin poder reanudar es frágil. |
| Acceso a la carpeta | **SAF** (`ACTION_OPEN_DOCUMENT_TREE`) sobre `Android/media/com.whatsapp/WhatsApp`, con permiso persistente. Plan B: `MANAGE_EXTERNAL_STORAGE` (válido porque no se publica en Play Store). | La app no puede leer la carpeta sin que el usuario lo autorice; SAF lo pide una vez y lo recuerda. |
| Programación diaria | **WorkManager** (`Xamarin.AndroidX.Work.Runtime`): trabajo periódico de 24 h con retraso inicial hasta la hora objetivo (p. ej. 04:00), restricciones (Wi-Fi y, por defecto, cargando) y worker en **primer plano** (`foregroundServiceType="dataSync"`). | WhatsApp hace la copia local sobre las 02:00. WorkManager sobrevive a reinicios y al modo Doze; el primer plano permite trabajos largos. |
| Credenciales | *Access key* + *secret* del bucket, **limitadas a un solo bucket** (token de R2 con permiso *Object Read & Write* en ese bucket, o *application key* de B2 restringida a ese bucket). Se guardan en `SecureStorage` (Android Keystore). | Mínimo privilegio: si se filtran, solo exponen ese bucket. |
| Librería S3 | **`AWSSDK.S3`** con `ServiceURL` personalizada y `ForcePathStyle` (funciona con R2, B2 y MinIO). | Madura, soporta multipart a bajo nivel. Si el APK queda demasiado grande con el *trimming*, se valora `Minio` .NET SDK. |

### Presupuesto de espacio (con ~10 GB gratis)

```
Media (una vez, crece despacio)        ~2,5 GB   ← estimación; confírmala en la Fase 0
Instantáneas de chats  N × tamaño DB   p. ej. 7 × 300 MB ≈ 2,1 GB
Backups/ + manifiesto                  < 50 MB
----------------------------------------------------
Total                                  ~4,7 GB   → cabe; la app muestra el uso y avisa al 80 %
```

Si `msgstore.db.cryptNN` fuera enorme (> 1 GB), se baja N (p. ej. 3) o se pasa a MinIO propio.

### Riesgos y avisos

1. **Cifrado.** La base de datos ya va cifrada por WhatsApp. **Recomendado:** activar la *copia cifrada de extremo a extremo* con **clave de 64 dígitos** (genera `crypt15`) y guardarla en tu gestor de contraseñas. **La multimedia NO va cifrada** en el disco: se sube tal cual, así que el bucket debe ser privado. Si esto te preocupa, la Fase 9 incluye cifrado propio (AES-GCM) antes de subir.
2. **Primera subida de ~3 GB.** Por Wi-Fi y con el móvil cargando puede tardar entre 30 min y varias horas. Para eso se usa la subida reanudable. Alternativa: hacer la primera carga desde el PC con la CLI, copiando antes la carpeta por USB.
3. **Ficheros borrados en el móvil.** Por defecto **no** se borran de la nube (así, si WhatsApp o tú borráis algo, sigue estando en la copia). Tendrás una opción "espejo" con periodo de gracia.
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
│  │  ├─ Planning/              SyncPlanner (qué subir), filtros por categoría, BackupSelector (instantánea de chats)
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
├─ manifest.json                         ← estado de lo subido (ruta → tamaño, mtime, sha256, clave)
├─ files/Media/WhatsApp Images/IMG-2026….jpg     ← espejo incremental (Media/, Backups/)
├─ files/Backups/…
└─ snapshots/2026-09-23/msgstore.db.crypt15      ← instantánea diaria de chats, retención N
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
          · Databases: el msgstore más reciente → snapshots/AAAA-MM-DD/ (si su sha256 ha cambiado)
     5. Para cada subida (de menor a mayor tamaño, con límite de concurrencia 2):
          hash en streaming → PutObject (< 64 MB) o multipart → actualizar el manifiesto cada X ficheros
     6. Retención: borrar snapshots/ más antiguas que N; opción espejo para files/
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
    Task ValidateAsync(CancellationToken ct);   // credenciales, bucket existe, lectura/escritura/borrado OK
    Task<RemoteObject?> HeadAsync(string key, CancellationToken ct);
    Task UploadAsync(string key, Stream content, long length, IDictionary<string,string> metadata,
                     IProgress<long>? progress, CancellationToken ct);   // decide simple/multipart y reanuda
    IAsyncEnumerable<RemoteObject> ListAsync(string prefix, CancellationToken ct);
    Task DeleteAsync(string key, CancellationToken ct);
    Task<Stream> DownloadAsync(string key, CancellationToken ct);        // manifiesto y restauración
}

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
    int KeepSnapshots,                     // 7
    bool MirrorDeletes, int MirrorGraceDays,  // false, 30
    long QuotaBytes);                      // 10 GB → avisos de espacio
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
2. Con un explorador de archivos, dentro de `Android/media/com.whatsapp/WhatsApp/`, apunta el **tamaño por carpeta**: `Databases/` (y el tamaño del `msgstore.db.cryptNN`), `Backups/`, `Media/` y sus subcarpetas principales. **Esto decide si cabe en 10 GB y cuántas instantáneas conservar.**
3. Elige un proveedor y crea un **bucket privado**:
   - **Cloudflare R2** (recomendado): R2 → crear bucket → *Manage API tokens* → token con *Object Read & Write* **solo en ese bucket**. Apunta el *Account ID*, el *Access Key ID* y el *Secret*.
   - **Backblaze B2**: bucket privado → *Application Keys* → clave restringida a ese bucket. Apunta el endpoint S3 (`s3.<region>.backblazeb2.com`).
   - **MinIO propio**: si tienes un PC o NAS siempre encendido.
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
  - Instantánea: `snapshots/<AAAA-MM-DD local>/<nombre>`; se omite si el sha256 coincide con la última instantánea.
  - Orden: primero la instantánea de chats (lo más valioso) y después la multimedia de menor a mayor tamaño.
- `Sha256Hasher.ComputeAsync(Stream)` en streaming (buffer de 1 MiB).
- `Manifest` serializable con `System.Text.Json` (**source generators**, para que el *trimming* de Android no lo rompa).

Aceptación: tests para ficheros nuevos, modificados y borrados, manifiesto vacío (primera subida), mismo día con dos ejecuciones, zona horaria cerca de medianoche, nombres con emojis/espacios y un árbol de 50 000 ficheros planificado en < 2 s.

> **Prompt:** "Implementa la Fase 2 de `docs/PLAN.md` en `WhatsHub.Core` con tests xUnit. Sin dependencias de Android ni de red."

---

### Fase 3 — Destino S3 con multipart reanudable 🔀

**Objetivo:** `S3Destination : IBackupDestination` sobre `AWSSDK.S3`.

- Configuración: `ServiceURL = Endpoint`, `ForcePathStyle = true`, `AuthenticationRegion = Region`. Compatibilidad con R2: desactivar las opciones de checksum que R2 no soporte (**verificar** `RequestChecksumCalculation`/`ResponseChecksumValidation` con la versión del SDK usada).
- `ValidateAsync`: escribe, lee y borra `.whatshub-probe`; errores claros (credenciales, bucket inexistente, sin permiso de borrado, reloj del móvil desfasado → `RequestTimeTooSkewed`).
- `UploadAsync`:
  - `< 64 MB` → `PutObject` con `Content-Length` conocido.
  - `≥ 64 MB` → multipart con partes de 32 MB (configurable; S3 exige ≥ 5 MB salvo la última), leyendo del `Stream` con `Seek` hasta el offset de la parte.
  - **Reanudación:** `UploadStateStore` guarda `{key, uploadId, partSize, sourceSize, sourceMtime, parts[{n, etag}]}` tras cada parte. Al reanudar, `ListParts` para reconciliar; si el fichero de origen ha cambiado, `AbortMultipartUpload` y se empieza de nuevo.
  - Metadatos `x-amz-meta-sha256`, `x-amz-meta-mtime`.
- Limpieza: aborta multiparts huérfanos con más de 7 días (`ListMultipartUploads`). Recomendación extra: regla de ciclo de vida en el bucket.
- Reintentos con backoff exponencial (Polly o manual) para errores de red, 5xx y `SlowDown`; nunca para 403 o `NoSuchBucket`.

Aceptación (contra MinIO en Docker):
- subir 200 MB en multipart, **matar el proceso a mitad**, relanzar y comprobar que solo se suben las partes restantes y que el objeto final coincide byte a byte;
- modificar el origen entre intentos → se aborta y se sube de nuevo;
- `ListAsync`/`DeleteAsync` con prefijos.

> **Prompt:** "Implementa la Fase 3 de `docs/PLAN.md`: `S3Destination` con AWSSDK.S3, multipart reanudable con estado persistido, y tests de integración contra MinIO (docker)."

---

### Fase 4 — Orquestador + CLI de escritorio

**Objetivo:** `SyncJob` completo y una CLI para probar el flujo y hacer la **primera carga desde el PC**.

- `SyncJob.RunAsync(ct)` sigue el flujo de la sección 2. Nunca lanza excepciones: devuelve `BackupRun`. Guarda el manifiesto cada 50 ficheros o 500 MB, para que al cortarse no se repita trabajo. Si se cancela, devuelve `PartiallyCompleted` con los ficheros pendientes.
- Retención de instantáneas (`KeepSnapshots`) y modo espejo con periodo de gracia (se marca `deletedAt` en el manifiesto y se borra tras `MirrorGraceDays`).
- Cálculo de uso (suma del manifiesto + instantáneas) frente a `QuotaBytes`; aviso a partir del 80 %.
- CLI (System.CommandLine):
  - `whatshub validate`
  - `whatshub plan --source <dir>` (simulación: qué subiría y cuánto ocupa)
  - `whatshub run --source <dir> [--no-media]`
  - `whatshub usage`
  - `whatshub restore --to <dir> [--snapshot AAAA-MM-DD] [--no-media]`

Aceptación: con un árbol falso (1 DB + 500 ficheros de media), `run` sube todo; un segundo `run` da `NothingToDo`; al añadir 3 fotos solo se suben esas 3; `restore` reproduce el árbol con los mismos hashes.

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
2. **Configuración**: carpeta; proveedor (R2 / B2 / MinIO / personalizado → rellena el endpoint), bucket, access key, secret (se muestra enmascarado); incluir multimedia y qué subcarpetas; hora, solo Wi-Fi, solo cargando; instantáneas a conservar; modo espejo; botón **"Probar conexión"**.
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
- `docs/USO.md`: instalación, alta en R2/B2, configuración y **restauración** (con la CLI `restore` → copiar `WhatsApp/` al móvil nuevo, renombrar la instantánea a `Databases/msgstore.db.cryptNN` → instalar WhatsApp → restaurar con la clave E2E).

---

### Fase 9 — Opcionales (backlog)

- Cifrado propio de la multimedia (AES-GCM, clave derivada de una contraseña con Argon2/PBKDF2) antes de subir.
- Deduplicación por contenido (clave = sha256) para fotos reenviadas que WhatsApp guarda varias veces.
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

- Hito **MVP-PC** (fases 1–4): la CLI hace la primera carga de los ~3 GB al bucket real y las siguientes ejecuciones solo suben el delta.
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
| Proveedor y bucket | |
| Endpoint / región | |
