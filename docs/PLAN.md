# WhatsHub — Plan de desarrollo incremental

App Android escrita en .NET que sube cada día la copia de seguridad **local** de WhatsApp a un repositorio **privado** de GitHub, para no depender de Google Drive.

Este documento está pensado para repartirse entre agentes: cada fase tiene objetivo, alcance, contratos, criterios de aceptación y un *prompt* sugerido. Las fases marcadas con 🔀 pueden ejecutarse en paralelo si ya existen los contratos de la fase 1.

---

## 1. Viabilidad técnica (resumen de decisiones)

| Tema | Decisión | Motivo |
|---|---|---|
| Stack | **.NET 10 (LTS) + .NET MAUI**, target `net10.0-android` | .NET "principalmente" y una UI mínima de 3–4 pantallas. MAUI da UI + `SecureStorage` + `Preferences` sin escribir Java/Kotlin. |
| Lógica | Librería `WhatsHub.Core` (`net10.0`, sin dependencias de Android) | Se prueba en Linux/CI sin emulador; los agentes pueden trabajar sin dispositivo. |
| Dónde está la copia | `/storage/emulated/0/Android/media/com.whatsapp/WhatsApp/Databases/` (`msgstore.db.crypt14/15` + históricos `msgstore-AAAA-MM-DD.1.db.cryptNN`). WhatsApp Business: `com.whatsapp.w4b`. | Desde Android 11, WhatsApp escribe en `Android/media`, que **sí** es accesible (al contrario que `Android/data`). |
| Acceso a la carpeta | **SAF** (`ACTION_OPEN_DOCUMENT_TREE`) con permiso persistente, precargando la ruta de WhatsApp como sugerencia. Plan B: `MANAGE_EXTERNAL_STORAGE` (válido porque no se publica en Play Store). | La app no puede "pillar" la carpeta sola sin permiso del usuario; SAF lo pide una vez y lo recuerda. |
| Programación diaria | **WorkManager** (`Xamarin.AndroidX.Work.Runtime`) con trabajo periódico de 24 h, retraso inicial calculado a la hora objetivo (p. ej. 04:00), restricciones de red y worker en **primer plano** (`foregroundServiceType="dataSync"`). | WhatsApp hace la copia local ~02:00. WorkManager sobrevive a reinicios y Doze. No es exacto al minuto, pero para esto da igual. Se pide excluir la app de la optimización de batería. |
| Destino en GitHub | **Releases + assets** (una release por día, tag `backup-AAAA-MM-DD`), **no commits**. | Assets de hasta **2 GiB** cada uno, subida en *streaming* binario (sin base64 ni cargar el fichero en memoria), no engordan el historial git y la retención es tan fácil como borrar releases viejas. Con commits: límite de 100 MB por fichero y el repo crece sin control. |
| Credenciales | **Fine-grained PAT** limitado a **un solo repo privado**, permiso `Contents: Read and write` (suficiente para releases). Guardado con `SecureStorage` (Android Keystore). | Mínimo privilegio; si se filtra, sólo expone ese repo. |
| Extensibilidad | Interfaz `IBackupDestination` | Más adelante: S3 / MinIO / WebDAV sin tocar el resto. |

### Riesgos y avisos (léelos antes de empezar)

1. **Cifrado de la copia.**
   - `crypt14`: la clave vive en `/data/data/com.whatsapp/files/key` (sin root no se lee); WhatsApp la recupera de sus servidores al restaurar con el mismo número. Funciona, pero dependes de WhatsApp.
   - **Recomendado:** activar *copia cifrada de extremo a extremo* con **clave de 64 dígitos** (genera `crypt15`). Guarda esa clave en tu gestor de contraseñas: sin ella la copia no sirve, y con ella la copia es inútil para cualquiera que acceda al repo.
2. **GitHub no es un servicio de backup.** Las condiciones de uso permiten a GitHub actuar ante un uso excesivo de almacenamiento/ancho de banda. Para una prueba de concepto personal con retención (p. ej. 7–30 copias) es razonable; no guardes cientos de GB. Por eso existe `IBackupDestination`.
3. **Multimedia.** Sólo se sube la base de datos de chats (decenas–cientos de MB). Fotos/vídeos (`Media/`) pueden ser muchos GB: queda como fase opcional, con troceado a 2 GiB.
4. **Fabricantes agresivos con la batería** (Xiaomi, Huawei, Samsung…) pueden matar trabajos en segundo plano. Hay que pedir la exención y documentar los ajustes manuales.
5. **Instalación por *sideload*** (APK firmado desde GitHub Actions). No se contempla Play Store (política de `MANAGE_EXTERNAL_STORAGE` y de acceso a datos de terceros).
6. **Los agentes no tienen móvil.** Todo lo verificable sin dispositivo va en `Core` + CLI de escritorio. Las fases Android tienen una lista de pruebas manuales que haces tú.

---

## 2. Arquitectura objetivo

```
WhatsHub.sln
├─ src/
│  ├─ WhatsHub.Core/            net10.0 — lógica pura, sin Android
│  │  ├─ Backups/               localizar y seleccionar la copia (IBackupSource, BackupFile, BackupSelector)
│  │  ├─ Destinations/          IBackupDestination + GitHubReleasesDestination
│  │  ├─ Sync/                  BackupJob (orquesta: detectar → deduplicar → subir → retención → registrar)
│  │  ├─ History/               IBackupHistory (registro de ejecuciones)
│  │  └─ Settings/              AppSettings (modelo) + ISettingsStore / ISecretStore
│  ├─ WhatsHub.Cli/             net10.0 — consola para probar Core desde PC (subir un fichero, listar, podar)
│  └─ WhatsHub.App/             net10.0-android (MAUI)
│     ├─ Platforms/Android/     SafBackupSource, BackupWorker, scheduler, notificaciones, permisos
│     ├─ Services/              implementaciones MAUI de ISettingsStore / ISecretStore / IBackupHistory
│     └─ Pages/                Estado, Configuración, Historial
└─ tests/
   └─ WhatsHub.Core.Tests/      xUnit
```

Flujo diario:

```
WorkManager (≈04:00, con red) → BackupWorker (foreground)
  → BackupJob.RunAsync()
     1. IBackupSource.ListAsync()          → ficheros msgstore*.crypt*
     2. BackupSelector.PickLatest()        → el más reciente (por fecha en nombre / lastModified)
     3. ¿SHA-256 == último subido?         → sí: registrar "sin cambios" y salir
     4. IBackupDestination.UploadAsync()   → release backup-AAAA-MM-DD + asset (streaming)
     5. IBackupDestination.PruneAsync(N)   → borra releases más antiguas que N
     6. IBackupHistory.AddAsync(resultado) → notificación de éxito/error
```

### Contratos (fase 1 los crea; el resto de fases los implementa)

```csharp
public sealed record BackupFile(string Name, long SizeBytes, DateTimeOffset LastModified, string Locator);

public interface IBackupSource
{
    Task<IReadOnlyList<BackupFile>> ListAsync(CancellationToken ct);
    Task<Stream> OpenReadAsync(BackupFile file, CancellationToken ct);
}

public sealed record UploadResult(string RemoteId, string Url, long BytesUploaded);

public interface IBackupDestination
{
    Task ValidateAsync(CancellationToken ct);                       // credenciales + acceso al repo
    Task<bool> ExistsAsync(string backupKey, string sha256, CancellationToken ct);
    Task<UploadResult> UploadAsync(string backupKey, BackupFile file, Stream content,
                                   string sha256, IProgress<long>? progress, CancellationToken ct);
    Task<int> PruneAsync(int keepLast, CancellationToken ct);
}

public interface ISecretStore   { Task<string?> GetAsync(string key); Task SetAsync(string key, string value); Task RemoveAsync(string key); }
public interface ISettingsStore { AppSettings Load(); void Save(AppSettings settings); }
public interface IBackupHistory { Task AddAsync(BackupRun run); Task<IReadOnlyList<BackupRun>> LatestAsync(int count); }

public enum BackupRunStatus { Uploaded, Unchanged, NoBackupFound, Failed }
public sealed record BackupRun(DateTimeOffset StartedAt, DateTimeOffset FinishedAt, BackupRunStatus Status,
                               string? FileName, long? SizeBytes, string? Sha256, string? RemoteUrl, string? Error);

public sealed record AppSettings(
    string? SourceTreeUri,          // URI SAF persistida
    string RepoOwner, string RepoName,
    TimeOnly DailyTime,             // por defecto 04:00
    bool WifiOnly,                  // por defecto true
    bool RequireCharging,           // por defecto false
    int KeepLast);                  // por defecto 14
```

---

## 3. Fases

Convenciones para todas las fases:
- Rama por fase, PR pequeño, `dotnet build` + `dotnet test` en verde antes de hacer push.
- Nada de secretos en el repo. El PAT sólo en `SecureStorage` (app) o variable de entorno `WHATSHUB_GITHUB_TOKEN` (CLI/tests de integración).
- Logs sin tokens ni contenido de los ficheros.
- Código y comentarios en inglés; documentación de usuario en español.

---

### Fase 0 — Verificación en tu móvil (manual, tú) ⏱ 15 min

No la hace un agente; desbloquea decisiones.

1. WhatsApp → Ajustes → Chats → Copia de seguridad: anota la hora, si está activada la copia E2E y si la clave es de 64 dígitos.
2. Con un explorador de archivos, comprueba que existe `Android/media/com.whatsapp/WhatsApp/Databases/` y anota: nombres de fichero, extensión (`crypt14`/`crypt15`), tamaño del mayor.
3. Crea un repo **privado** vacío, p. ej. `whatshub-backups`, con un README (las releases necesitan al menos un commit).
4. Crea un **fine-grained PAT**: *Settings → Developer settings → Fine-grained tokens* → Repository access: *Only select repositories* → `whatshub-backups` → Permissions: *Contents: Read and write* (Metadata: Read se añade solo). Caducidad: la máxima que te permita y apúntala.
5. Versión de Android y fabricante del móvil.

**Salida:** rellenar la tabla "Datos del dispositivo" al final de este documento.

---

### Fase 1 — Esqueleto de solución y CI 🧱

**Objetivo:** solución compilable con los tres proyectos, los contratos de la sección 2 y CI.

Tareas:
- `global.json` fijando SDK .NET 10; `Directory.Build.props` con `Nullable=enable`, `TreatWarningsAsErrors=true`, `LangVersion=latest`.
- Proyectos `WhatsHub.Core`, `WhatsHub.Cli`, `WhatsHub.Core.Tests` (xUnit) y `WhatsHub.App` (plantilla `maui`, sólo target Android, `ApplicationId=com.diegotorres.whatshub`, `SupportedOSPlatformVersion=26`).
- Interfaces y records de la sección 2 (sin implementación).
- `.github/workflows/ci.yml`:
  - job `core`: `ubuntu-latest`, `dotnet build` + `dotnet test` de Core/Cli/Tests.
  - job `android`: instala workload `maui-android`, `dotnet publish -f net10.0-android -c Release`, sube el APK como artefacto (firmado con debug key de momento).
- `.gitignore` de .NET, `README.md` con cómo compilar.

Aceptación: CI verde en ambos jobs; APK descargable como artefacto.

> **Prompt:** "Lee `docs/PLAN.md` (secciones 2 y Fase 1). Crea la solución .NET 10 con los proyectos, contratos y workflow de CI indicados. No implementes lógica. Verifica `dotnet build` y `dotnet test` localmente para Core/Cli/Tests."

---

### Fase 2 — Selección de la copia en Core 🔀

**Objetivo:** dado un listado de ficheros, decidir cuál subir y con qué clave.

- `BackupSelector.PickLatest(IEnumerable<BackupFile>)`:
  - acepta `msgstore.db.crypt\d+` y `msgstore-\d{4}-\d{2}-\d{2}\.\d+\.db\.crypt\d+`; ignora el resto (`wa.db`, temporales…).
  - prioriza `msgstore.db.cryptNN` (el actual); si falta, el de fecha más reciente.
  - rechaza ficheros modificados hace menos de X minutos (WhatsApp aún escribiendo) → configurable, por defecto 10 min.
- `BackupKey.For(BackupFile, TimeZoneInfo)` → `backup-AAAA-MM-DD` según la fecha de `LastModified` local.
- `Sha256Hasher.ComputeAsync(Stream, IProgress<long>?)` en streaming (buffers de 1 MiB).
- `FileSystemBackupSource` (implementación de `IBackupSource` sobre ruta normal; la usa la CLI y los tests).

Aceptación: tests unitarios de nombres válidos/ inválidos, empates, fichero "aún escribiéndose", zona horaria alrededor de medianoche, hash de un fichero de 300 MB sin superar ~10 MB de memoria.

> **Prompt:** "Implementa la Fase 2 de `docs/PLAN.md` en `WhatsHub.Core` con tests xUnit. Sin dependencias de Android."

---

### Fase 3 — Destino GitHub Releases en Core 🔀

**Objetivo:** `GitHubReleasesDestination : IBackupDestination` con `HttpClient` puro (sin Octokit, para controlar el streaming y el tamaño del APK).

- `ValidateAsync`: `GET /repos/{owner}/{repo}`; error claro si 401 (token), 404 (repo o permisos), o si el repo **no es privado** (negarse a subir a un repo público).
- `ExistsAsync`: `GET /repos/{o}/{r}/releases/tags/{key}`; existe si hay un asset con el mismo nombre y el sha256 coincide (guardado en el `body` de la release o en el nombre del asset, p. ej. `msgstore.db.crypt15` + body `sha256: …`).
- `UploadAsync`:
  1. obtener o crear la release (`POST /releases`, `tag_name=key`, `target_commitish` = rama por defecto, `body` con sha256/tamaño/fecha/dispositivo).
  2. si ya existe un asset con ese nombre y distinto hash, borrarlo.
  3. `POST https://uploads.github.com/repos/{o}/{r}/releases/{id}/assets?name=…` con `StreamContent` + `Content-Length` + `application/octet-stream`, `HttpCompletionOption.ResponseHeadersRead`, timeout largo (p. ej. 60 min), progreso por bytes.
  4. validar 2 GiB máx. antes de empezar.
- `PruneAsync(keepLast)`: lista releases con prefijo `backup-`, ordena por tag y borra release **y tag** (`DELETE /git/refs/tags/{key}`) de las sobrantes.
- Cabeceras: `Authorization: Bearer`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version`, `User-Agent: WhatsHub`.
- Reintentos con backoff exponencial para 5xx/429/errores de red; respeta `Retry-After` y `X-RateLimit-Reset`. Nunca reintentar 401/403/404/422.

Aceptación: tests con `HttpMessageHandler` falso cubriendo cada rama; test de integración **opcional** (se salta si falta `WHATSHUB_GITHUB_TOKEN`/`WHATSHUB_TEST_REPO`) que sube 5 MB aleatorios, comprueba, poda y limpia.

> **Prompt:** "Implementa la Fase 3 de `docs/PLAN.md`: `GitHubReleasesDestination` con HttpClient y streaming, tests con handler falso y un test de integración que se salte sin variables de entorno."

---

### Fase 4 — Orquestador + CLI de escritorio

**Objetivo:** `BackupJob` y una CLI para probar el flujo completo desde el PC sin móvil.

- `BackupJob.RunAsync(ct)` sigue el flujo de la sección 2; devuelve `BackupRun`, nunca lanza (captura y registra). Guarda "último sha256 subido" vía `ISettingsStore`/historial para el atajo *Unchanged*.
- `InMemoryBackupHistory`, `JsonFileSettingsStore`, `EnvSecretStore` para la CLI.
- `WhatsHub.Cli` (System.CommandLine):
  - `whatshub validate --repo owner/name`
  - `whatshub run --source <dir> --repo owner/name --keep 14`
  - `whatshub list --repo owner/name`
  - `whatshub prune --repo owner/name --keep N`

Aceptación: con un directorio de prueba con `msgstore.db.crypt15` falso, `run` sube, un segundo `run` devuelve *Unchanged*, `prune` deja N. Tests del orquestador con dobles.

---

### Fase 5 — App Android: acceso a la carpeta (SAF) 📱

- `SafBackupSource : IBackupSource` en `Platforms/Android`: usa `DocumentFile`/`DocumentsContract` sobre el tree URI; `OpenReadAsync` vía `ContentResolver.OpenInputStream` (streaming).
- Selector de carpeta con `ACTION_OPEN_DOCUMENT_TREE`, `EXTRA_INITIAL_URI` apuntando a `primary:Android/media/com.whatsapp/WhatsApp/Databases` (y variante `w4b`), `TakePersistableUriPermission` (lectura).
- Detección: si el permiso persistido se pierde, estado "Requiere volver a elegir carpeta".
- Plan B detrás de un ajuste "modo acceso total": `MANAGE_EXTERNAL_STORAGE` + `FileSystemBackupSource` con la ruta fija.

Pruebas manuales (tú): elegir carpeta, reiniciar móvil, la app sigue listando los ficheros y su tamaño.

---

### Fase 6 — App Android: configuración y credenciales 📱🔀

UI mínima (MAUI, `Shell` con 3 pestañas):

1. **Estado**: última ejecución (estado, fecha, tamaño, enlace a la release), próxima ejecución, botón **"Subir ahora"**.
2. **Configuración**: carpeta (botón elegir), repo `owner/name`, token (campo contraseña; tras guardar sólo se muestra `github_pat_…1234`), hora diaria, sólo Wi-Fi, sólo cargando, nº de copias a conservar, botón **"Probar conexión"** (`ValidateAsync`).
3. **Historial**: lista de las últimas 50 `BackupRun`.

- `MauiSecretStore` (SecureStorage), `MauiSettingsStore` (Preferences), `SqliteBackupHistory` (`sqlite-net-pcl`).
- MVVM con `CommunityToolkit.Mvvm`; los ViewModels sólo dependen de interfaces de Core (testeables).

Aceptación: guardar/recuperar ajustes tras cerrar la app; "Probar conexión" muestra errores comprensibles (token caducado, repo inexistente, repo público).

---

### Fase 7 — App Android: ejecución programada 📱

- `BackupWorker : Worker` (WorkManager) que resuelve servicios desde el contenedor de MAUI y llama a `BackupJob.RunAsync`.
- `SetForegroundAsync`/`ForegroundInfo` con notificación de progreso (%), tipo `dataSync`; permisos `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS` (Android 13+), `INTERNET`, `ACCESS_NETWORK_STATE`.
- `BackupScheduler.Schedule(AppSettings)`: `PeriodicWorkRequest` 24 h, `ExistingPeriodicWorkPolicy.Update`, retraso inicial = siguiente `DailyTime`, restricciones (`Unmetered` si `WifiOnly`, `RequiresCharging`), backoff exponencial. Reprogramar al cambiar ajustes.
- "Subir ahora" = `OneTimeWorkRequest` expedited.
- Diálogo para `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` y enlace a instrucciones por fabricante (dontkillmyapp.com).
- Notificación final: éxito (tamaño + duración) o error (motivo + acción "Abrir app").

Pruebas manuales: "Subir ahora" con pantalla apagada; forzar ejecución con `adb shell cmd jobscheduler run -f com.diegotorres.whatshub <id>`; comprobar que al día siguiente hay nueva release sin abrir la app.

---

### Fase 8 — Endurecimiento

- Mutex para que manual y programada no corran a la vez (`ExistingWorkPolicy.Keep` + nombre único).
- Cancelación limpia (si WorkManager para el worker, borrar el asset a medio subir).
- Detección de token próximo a caducar (cabecera `github-authentication-token-expiration`) → aviso 7 días antes.
- Verificación post-subida: tamaño del asset == tamaño local.
- Firma de release del APK en CI con keystore en *secrets* (`ANDROID_KEYSTORE_BASE64`, etc.) y publicación del APK como release del repo de la app.
- `docs/USO.md`: instalación, configuración, cómo **restaurar** (descargar asset → copiar a `Databases/` renombrado a `msgstore.db.cryptNN` → reinstalar WhatsApp → restaurar con clave E2E).

---

### Fase 9 — Opcionales (backlog)

- Subir también `Media/` (troceado en partes < 2 GiB, manifest JSON por release).
- Otros destinos: S3/MinIO/Cloudflare R2 (capa gratuita 10 GB), WebDAV/Nextcloud.
- Cifrado adicional propio (AES-GCM con clave del usuario) antes de subir.
- Widget/Quick Settings tile "Subir ahora".
- Login por OAuth Device Flow en vez de PAT.

---

## 4. Orden y paralelización sugeridos

```
Fase 0 (tú) ─┐
Fase 1 ──────┼─► Fase 2 ─┐
             └─► Fase 3 ─┴─► Fase 4 ─► Fase 5 ─┬─► Fase 7 ─► Fase 8
                              Fase 6 (UI) ─────┘
```

- Hito **MVP-PC** (fases 1–4): la CLI sube una copia real copiada del móvil al repo.
- Hito **MVP-Móvil** (5–7): subida diaria automática desde el teléfono.
- Hito **Estable** (8).

## 5. Datos del dispositivo (rellenar en Fase 0)

| Dato | Valor |
|---|---|
| Fabricante / modelo | |
| Versión de Android | |
| WhatsApp o WhatsApp Business | |
| Hora de la copia local | |
| Copia E2E activada / tipo de clave | |
| Ruta real de `Databases/` | |
| Nombre y tamaño del fichero principal | |
| Repo destino | |
| Caducidad del PAT | |
