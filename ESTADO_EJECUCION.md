# Estado de ejecución

| Etapa | Descripción | Estado |
|---|---|---|
| 0 | Línea Base y Archivo de Memoria | [x] |
| 1 | Modelo de Datos Multiempresa y Migración EF Core | [x] |
| 2 | Auth Multiempresa, Onboarding y Bootstrap | [x] |
| 3 | Almacenamiento Privado y API SuperAdmin | [x] |
| 4 | Bóveda Fiscal SUNAT y Cola Outbox | [x] |
| 5 | Motor SUNAT Asíncrono Real | [x] |
| 6 | Scaffold del Panel Administrativo Web | [x] |
| 7 | Pantallas Operativas Core y SuperAdmin | [x] |
| 8 | API Keys, Webhooks y Carga Masiva | [x] |
| 9 | Links de Cobro, Rubros y Validación Final | [x] |
| 10 | Acceso por empresa, sesión y layout SuperAdmin | [x] |
| 11 | Catálogo de rubros CIIU y perfiles operativos | [x] |
| 12 | Menú dinámico y vistas sectoriales | [x] |
| 13 | Cierre 2.0 y no-regresión integral | [x] |
| 14 | Cliente universal Expo (Android, iOS y Web) | [x] |
| UI-1 | Tokens, tema oscuro/claro y primitivos visuales | [x] |
| UI-2 | Shell renovado y checklist Primeros pasos | [x] |
| UI-3 | Vistas operativas, onboarding y SuperAdmin | [x] |

## Registro de etapas

### Etapa 0 — COMPLETADA

- Archivos creados: `ESTADO_EJECUCION.md`.
- Archivos modificados: ninguno.
- Inspección: `backend/QuotesSystem.sln` incluye Quotes.Domain, Quotes.Application, Quotes.Infrastructure, Quotes.Api y Quotes.Tests. `frontend/package.json` declara Jest con `test: jest`.
- Verificaciones:
  - `dotnet build backend/QuotesSystem.sln` → compilación correcta, 0 errores; 8 advertencias NU1900 por no poder consultar `https://api.nuget.org/v3/index.json`.
  - Primer `dotnet test backend/QuotesSystem.sln` → no inició el testhost porque faltaba `Microsoft.NETCore.App 8.0.0`.
  - Se instaló el SDK 8; `dotnet test backend/QuotesSystem.sln` → 55 superadas, 0 fallidas, 0 omitidas.

### Actualización del backend a .NET 10 LTS — COMPLETADA

- SDK disponible verificado con `dotnet --list-sdks`: 8.0.428 y 10.0.404.
- Los cinco proyectos de `backend/src/` y `backend/tests/` ahora apuntan a `net10.0`.
- Paquetes actualizados: EF Core, JwtBearer y ASP.NET Core MVC Testing a 10.0.15; Microsoft.NET.Test.Sdk a 18.12.0. `System.IdentityModel.Tokens.Jwt` a 7.7.1 por requisito de `Microsoft.Data.SqlClient 6.1.7`.
- El primer restore detectó NU1605 por la versión 7.1.2 de `System.IdentityModel.Tokens.Jwt`; se corrigió y el restore final pasó.
- `dotnet restore backend/QuotesSystem.sln` → OK.
- `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
- `dotnet test backend/QuotesSystem.sln` → OK, 55 superadas, 0 fallidas, 0 omitidas.

### Etapa 1 — COMPLETADA

- Archivos creados:
  - `backend/src/Quotes.Infrastructure/Persistence/Migrations/20261205015230_Phase4MultiTenant.cs`
  - `backend/src/Quotes.Infrastructure/Persistence/Migrations/20261205015230_Phase4MultiTenant.Designer.cs`
- Archivos modificados:
  - `backend/src/Quotes.Api/Auth/HttpCurrentUser.cs`
  - `backend/src/Quotes.Api/Quotes.Api.csproj`
  - `backend/src/Quotes.Application/Abstractions/Ports.cs`
  - `backend/src/Quotes.Application/Quotes.Application.csproj`
  - `backend/src/Quotes.Domain/Entities/Auth/AuthEntities.cs`
  - `backend/src/Quotes.Domain/Entities/Billing/DocumentSeries.cs`
  - `backend/src/Quotes.Domain/Entities/Clients/Client.cs`
  - `backend/src/Quotes.Domain/Entities/Settings/SettingsEntities.cs`
  - `backend/src/Quotes.Domain/Enums/DomainEnums.cs`
  - `backend/src/Quotes.Domain/Quotes.Domain.csproj`
  - `backend/src/Quotes.Infrastructure/Persistence/AppDbContext.cs`
  - `backend/src/Quotes.Infrastructure/Persistence/DevDataSeeder.cs`
  - `backend/src/Quotes.Infrastructure/Persistence/Migrations/AppDbContextModelSnapshot.cs`
  - `backend/src/Quotes.Infrastructure/Quotes.Infrastructure.csproj`
  - `backend/tests/Quotes.Tests/Quotes.Tests.csproj`
- Verificaciones finales:
  - `dotnet restore backend/QuotesSystem.sln` → OK.
  - `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
  - `dotnet test backend/QuotesSystem.sln` → OK, 55 superadas, 0 fallidas, 0 omitidas.
  - `dotnet ef migrations has-pending-model-changes --project backend/src/Quotes.Infrastructure/Quotes.Infrastructure.csproj --startup-project backend/src/Quotes.Api/Quotes.Api.csproj` → no hay cambios pendientes.
- Decisiones confirmadas: perfiles iniciales con JSON vacíos, afectación `GRAVADO` salvo `EDUCACION=INAFECTO`; estados mínimos `OutboxStatus` y `PaymentLinkStatus`.
- Incidencias resueltas: se añadió el namespace de enums faltante en `AppDbContext`; la primera ejecución de pruebas con .NET 10 avisó cambios de modelo pendientes y se generó `Phase4MultiTenant`. Se alineó `dotnet-ef` a 10.0.15.

### Etapa 2 — COMPLETADA

- Implementados login y cambio de empresa por membresía, onboarding de empresa, bootstrap del tenant y cierre de sesión móvil con cancelación de sincronización y limpieza de SQLite.
- Archivos nuevos: `backend/src/Quotes.Api/Controllers/OnboardingController.cs`, `backend/src/Quotes.Api/Controllers/TenantBootstrapController.cs`, `backend/src/Quotes.Application/Features/Onboarding/OnboardingService.cs`.
- Pruebas añadidas para registro de empresa, `switch-company` y bootstrap; se ajustó la prueba de concurrencia de comprobantes para autenticar antes del tramo paralelo de emisiones.
- Verificaciones finales:
  - `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
  - `dotnet test backend/QuotesSystem.sln` → 58 superadas, 0 fallidas, 0 omitidas.
  - `cd frontend && npm test -- --watchAll=false` → 8 suites y 28 pruebas superadas.
  - `cd frontend && npm run typecheck` → OK.
- Pendiente operativo: antes de consultar RUC, configurar exactamente una credencial entre `APIS_NET_PE`, `DECOLECTA` y `FACTILIZA`; ninguna estaba disponible en el entorno durante esta etapa.

### Etapa 3 — COMPLETADA

- Los archivos nuevos se guardan fuera de `wwwroot`; las descargas requieren autenticación y `CompanyId` coincidente. Se conserva `/uploads/...` como ruta protegida para no romper URLs guardadas en móvil.
- Se retiró `UseStaticFiles()`, se añadieron los endpoints de listado/creación/actualización de empresas y gestión de módulos, todos protegidos por `RequireSuperAdmin`.
- Se agregaron pruebas de autorización SuperAdmin, operaciones administrativas, descarga por la empresa propietaria y denegación cross-tenant/anonima.
- Verificaciones:
  - `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
  - `dotnet test backend/QuotesSystem.sln --logger "console;verbosity=detailed"` → 59 superadas, 0 fallidas, 0 omitidas.
- Los dos PNG creados por ejecuciones de prueba anteriores bajo `wwwroot/uploads` fueron eliminados; la prueba actual usa almacenamiento privado temporal.

### Etapa 4 — COMPLETADA

- Implementadas las columnas SUNAT de `Receipt` y `ReceiptItem`, las entidades `CompanyFiscalConfig`, `FiscalOutboxMessage` y `SunatDailySummary`, la migración `Phase5SunatOutbox`, el cifrado con Data Protection y los endpoints de configuración fiscal y carga validada de certificados.
- Se eliminó el deadlock 1205 del generador de series: `SqlSeriesGenerator` adquiere un applock exclusivo y transaccional por empresa/tipo, y actualiza el correlativo en una sola sentencia `UPDATE ... OUTPUT`, sin `HOLDLOCK`.
- Verificaciones finales:
  - `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
  - `dotnet test backend/QuotesSystem.sln --filter FullyQualifiedName~Receipts_Concurrencia10Hilos` → 1 superada, repetida 2 veces consecutivas.
  - `dotnet test backend/QuotesSystem.sln` → 62 superadas, 0 fallidas, 0 omitidas.

### Etapa 5 — COMPLETADA

- Se completaron UBL 2.1, XMLDSig, SOAP SUNAT, Outbox fiscal, consulta de tickets, traducción de errores y alertas de vencimiento de certificados; los comprobantes se guardan y envían fuera de la transacción SQL.
- Se agregó `POST /api/v1/receipts/{id}/deliver`: correo mediante `IEmailSender`/SMTP nativo con XML adjunto cuando existe, y enlace `wa.me` para WhatsApp. La API devuelve `SMTP_NOT_CONFIGURED` si falta `SMTP_HOST`.
- Se agregaron enlaces con Data Protection de vigencia limitada a 7 días: vista pública imprimible A4/ticket con QR SVG local y descarga XML privada, ambas limitadas al tenant incluido en el token. La URL pública se configura mediante `PUBLIC_BASE_URL`.
- Se agregó `backend/receipts-delivery.http` y pruebas de integración que inyectan un `IEmailSender` de prueba, comprueban enlace/HTML/QR, adjunto XML, descarga privada y rechazo de tokens inválidos.
- Dependencia autorizada: `QRCoder` 1.9.0, sin dependencias transitivas.
- Verificaciones finales:
  - `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
  - `dotnet test backend/QuotesSystem.sln --filter FullyQualifiedName~ReceiptDeliveryTests` → 3 superadas, 0 fallidas.
  - `dotnet test backend/QuotesSystem.sln` → 77 superadas, 0 fallidas, 0 omitidas.
  - `dotnet list backend/QuotesSystem.sln package --vulnerable --include-transitive` → no se encontraron paquetes vulnerables.
- Para habilitar entrega real, configurar `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_USE_SSL` y `PUBLIC_BASE_URL` en el entorno/`backend/.env`; no se agregaron valores secretos al repositorio.

### Etapa 6 — COMPLETADA

- Se creó `web-admin/` con Next.js App Router 16.5, React 19, TypeScript estricto y Tailwind CSS 4; configuración ESLint, lockfile npm y política local `ignore-scripts=true`.
- Se implementó `httpClient.ts` para login, renovación automática, cambio de empresa y solicitudes API. El access token vive solo en memoria; el refresh token se guarda en cookie HttpOnly, SameSite=Lax y Secure en producción.
- Se añadieron `useTenantBootstrap`, filtro multitérmino insensible a tildes con resaltado, tabla con scroll interno/encabezado sticky, sidebar de seis accesos y selector de empresa con modo SuperAdmin condicionado por `isSuperAdmin`.
- Se implementaron login y onboarding de tres pasos RUC → rubro/cuenta administradora → confirmación de creación en Beta. El mensaje de confirmación aclara que no verifica credenciales SOL ni envía documentos.
- Se agregaron políticas de CSP y cabeceras de seguridad; las URLs de API de producción se configuran mediante `API_BASE_URL` y `NEXT_PUBLIC_API_BASE_URL`, sin secretos en archivos versionados.
- Verificaciones:
  - `cd web-admin && npx tsc --noEmit` → OK.
  - `cd web-admin && npm run build` → OK.
  - `cd web-admin && npm run lint` → OK.
  - `cd web-admin && npm audit` → 0 vulnerabilidades.
  - Prueba visual en navegador: `/login` y `/onboarding` renderizan; la consulta RUC comunica el fallo de conexión sin usar datos simulados.
- Limitación operativa: el backend no estaba ejecutándose en `localhost:5151` y el registro previo indica que no hay proveedor RUC (`APIS_NET_PE`, `DECOLECTA` o `FACTILIZA`) configurado; no fue posible validar autocompletado contra SUNAT/proveedor real.

### Etapa 7 — COMPLETADA

- Se completaron las vistas de dashboard diario/mensual, emisión de boleta o factura, directorio de clientes con `CustomFieldsJson`, comprobantes, caja/cobros, SUNAT/series/usuarios y herramientas SuperAdmin.
- Se añadieron los contratos mínimos autorizados: consulta DNI genérica configurable por URL HTTPS, encabezado y token; y gestión de membresías/roles por empresa. La consulta DNI fallida mantiene el ingreso manual; la facturación exige RUC. Las solicitudes de emisión conservan su clave de idempotencia y bloquean cambios mientras el resultado de una petición previa siga siendo desconocido.
- Se añadió `backend/company-users.http` y pruebas de contratos para membresías, aislamiento entre empresas, campos personalizados, bootstrap y consulta DNI.
- El dashboard consume los reportes reales existentes de libro de ventas y flujo de caja en el rango diario de Lima; la vista imprimible pública existente sirve para imprimir/guardar PDF desde el navegador, ya que el backend no expone una descarga PDF.
- Se alineó `backend/.env.example` con las variables RUC que consume el servicio y se documentó la configuración opcional de DNI. No se agregaron valores de credenciales.
- Verificaciones finales:
  - `cd web-admin && npx tsc --noEmit` → OK.
  - `cd web-admin && npm run build` → OK.
  - `cd web-admin && npm run lint` → OK.
  - `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
  - `dotnet test backend/QuotesSystem.sln` → 81 superadas, 0 fallidas, 0 omitidas. Una colisión inicial con un DNI de fixture se resolvió usando un DNI válido generado por la prueba; la repetición completa pasó.
- Limitaciones operativas: la consulta DNI/RUC requiere configurar su proveedor en el entorno. Sin configuración, el panel permite completar el nombre manualmente. El PDF se obtiene mediante la opción de impresión/guardar de la vista imprimible existente.

### Etapa 8 — COMPLETADA

- Se añadieron `CompanyApiKey`, `WebhookEndpoint` y `WebhookDelivery`, su configuración EF y la migración `Phase6Integrations`.
- Se implementó autenticación `X-API-Key` con hash SHA-256, scopes `receipts:read`/`receipts:write`, aislamiento por empresa y rate limit por empresa; las rutas públicas emiten y consultan comprobantes.
- Se completaron la gestión de API keys/webhooks, el despachador firmado con HMAC-SHA256, la cola persistida con reintentos y el worker de fondo. Las conexiones webhook deshabilitan redirects y rechazan destinos que resuelvan a IP no pública.
- Se implementó `POST /api/v1/receipts/batch-import` para CSV y XLSX, con límites de carga, comprobación de filas individual y creación de comprobantes encolados para envío fiscal asíncrono. El panel incluye gestión de integraciones y carga con resultados por fila.
- Se añadieron pruebas de aislamiento API key, firma HMAC, reintento 5xx y carga CSV/XLSX.
- Verificaciones finales:
  - `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
  - `dotnet test backend/QuotesSystem.sln` → 85 superadas, 0 fallidas, 0 omitidas.
  - `dotnet ef migrations has-pending-model-changes ...` → no hay cambios pendientes.
  - `cd web-admin && npx tsc --noEmit` → OK.
  - `cd web-admin && npm run build` → OK.
  - `cd web-admin && npm run lint` → OK.

  ### Etapa 9 — COMPLETADA

  - Se creó `PaymentLink` y la migración `Phase7PaymentsAndVerticals`. El borrador fiscal se cifra; el webhook HMAC valida el importe, moneda y referencia, registra el pago, emite el comprobante y encola SUNAT dentro de la transacción. Los reintentos idempotentes reutilizan el comprobante existente.
  - Los checkouts de CULQI, IZIPAY y NIUBIZ usan la URL HTTPS creada por el operador; no se invocan APIs de pasarelas ni se simulan pagos. Yape/Plin muestra los datos de la cuenta y requiere confirmación autenticada desde el panel.
  - Se integró la creación/seguimiento de links en Caja y se añadieron la página pública `/pago/[code]` y las vistas Obras, Salud y Educación, limitadas por `enabledModules`. Salud preselecciona pacientes en emisión; Educación muestra datos académicos y enlaza la importación masiva con afectación `INAFECTO`.
  - Se corrigió la emisión multiempresa desde webhooks para que el comprobante y su mensaje Outbox usen el `CompanyId` explícito, sin exigir un tenant JWT en la solicitud anónima. Se ajustó la prueba de onboarding para validar el módulo sectorial predeterminado de Construcción y se reparó la estructura de la prueba de concurrencia de 20 emisiones.
  - Se añadieron pruebas de links, página pública, firma inválida/válida, secreto ausente, confirmación manual, aislamiento JWT/API key, emisión idempotente, movimiento de caja y Outbox. Los campos `Provider` y los detalles nulos se rechazan como solicitudes inválidas.
  - Si falla el envío del comprobante después de confirmar el pago, el webhook idempotente repetido no reintenta automáticamente el correo; se puede reenviar desde Comprobantes.
  - Verificaciones finales:
    - `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias y 0 errores.
    - `dotnet test backend/QuotesSystem.sln` → 92 superadas, 0 fallidas, 0 omitidas.
    - `dotnet test ... --filter FullyQualifiedName~Receipts_Concurrencia20Hilos` → 1 superada, repetida 2 veces consecutivas.
    - `dotnet ef migrations has-pending-model-changes ...` → no hay cambios pendientes.
    - `cd web-admin && npx tsc --noEmit`, `npm run lint` y `npm run build` → OK.
    - `cd frontend && npm test -- --watchAll=false` → 8 suites y 28 pruebas superadas.

  ### Etapa 10 — COMPLETADA

  - Se leyó `docs/plan_master_2_0.md`, sección exacta Etapa 10. Alcance: selección de empresa en `/empresas`, rutas `/e/[slug]/...` y redirecciones desde rutas planas, layout independiente SuperAdmin, persistencia de sesión por refresh HttpOnly al recargar, bootstrap/contratos y logout con revocación backend + limpieza de cookie + redirect `/login`.
  - Alcance backend confirmado: selección por membresías activas en `AuthService`; completar `GET /api/v1/tenant/bootstrap` de manera aditiva con `id`, nombre, slug, RUC, rubro, marca, logo y environment SUNAT; etiquetas completas `clientSingular`, `clientPlural`, `itemSingular`, `primaryAction`, `verticalMenuTitle`; verificar revocación por `POST /api/v1/auth/logout`.
  - Evidencia previa: `AuthAndRbacTests.Auth_LoginRefreshYDeteccionDeReutilizacion_DebeFuncionar` espera login OK para una membresía; `Auth_SwitchCompany_UsaMembershipYPersisteLaEmpresaPredeterminada` prepara dos membresías activas; `TenantBootstrap_DevuelveContextoFiscalModulosYRutasDeAlertasDeLaEmpresaActiva` comprueba bootstrap. No hay prueba en `Quotes.Tests` que exija `COMPANY_REQUIRED` para usuarios duplicados/varias membresías.
  - Estado del contrato previo: bootstrap expone nombre, rubro y estado, pero no slug/RUC/marca/logo ni environment en `company`; `defaults.sunatEnvironment` se obtiene de la serie de factura. Las etiquetas sembradas solo cubren singular/plural de clientes, aunque el plan técnico ejemplifica también `itemSingular` y `primaryAction`.
  - Estado previo de logout: API ya revoca el refresh token asociado al usuario; el proxy lee la cookie HttpOnly y llama al backend solo si también recibe un Bearer token. El layout del panel no ofrece un control de logout/redirect.
  - Estado previo de navegación: login siempre navega a `/`; no existían selector `/empresas`, rutas con slug, redirect de rutas planas ni layout exclusivo SuperAdmin. El layout ya restaura la sesión en una carga nueva mediante `getCurrentSession()` → `refreshSession()` cuando no hay access token en memoria.
  - Versiones inspeccionadas: backend dirigido a `net10.0`; `web-admin` usa Next.js 16.5.0, React 19.3.1 y TypeScript 6.0.3. No se prevé agregar dependencias ni cambiar modelos de datos.
  - Cambios implementados: auth por membresía y slug/RUC/rubro en las empresas; bootstrap aditivo y etiquetas completas con valores por defecto para perfiles antiguos; selector `/empresas`, rutas `/e/[slug]/...`, redirects planos, switch de empresa por slug y layout SuperAdmin independiente; cierre de sesión desde ambos layouts y revocación del refresh token vía cookie HttpOnly en el proxy.
  - Pruebas añadidas: login multi-membresía sin default (elige primera y devuelve todas), login duplicado legacy (candidato default determinista), revocación de refresh por logout; bootstrap verifica id/slug/RUC/marca/logo/environment y etiquetas.
  - Verificación final: `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias/0 errores; `dotnet test backend/QuotesSystem.sln` → 95 superadas, 0 fallidas, 0 omitidas; `cd web-admin && npx tsc --noEmit` → OK; `npm run lint` → OK; `npm run build` → OK, incluidas rutas `/empresas`, `/e/[slug]/...` y `/admin/*`.
  - Incidencias de verificación resueltas: el primer `tsc` tras mover las rutas admin detectó referencias antiguas en `.next/types`; `npm run build` regeneró esos artefactos. El primer lint detectó `setState` síncrono en el efecto de cambio de empresa; se sustituyó por un guard con `useRef` y los gates finales pasaron. No hubo que suprimir advertencias ni agregar paquetes.

  ### Etapa 11 — COMPLETADA

  - Se ampliaron los diez perfiles de industria, los campos CIIU, el endpoint público de catálogo, el onboarding dinámico y la migración aditiva `Phase8PeruIndustries`; se añadieron pruebas de catálogo y registro.
  - Se corrigió `CS0411` en `Stage7ContractsTests.cs` importando `Microsoft.EntityFrameworkCore`, para que la prueba invoque la extensión `SingleAsync` de EF Core sobre `DbSet`.
  - Verificaciones: `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias/0 errores; `dotnet test backend/QuotesSystem.sln` → 96 superadas, 0 fallidas, 0 omitidas; `cd web-admin && npx tsc --noEmit`, `npm run lint` y `npm run build` → OK.

  ### Etapa 12 — COMPLETADA

  - El menú usa etiquetas y módulos de `tenant/bootstrap`, con iconografía SVG; se añadieron operaciones sectoriales para Comercio, Alimentos, Deporte, Seguridad y Transporte, accesibles desde rutas planas y por slug.
  - Verificaciones: `cd web-admin && npx tsc --noEmit`, `npm run lint` y `npm run build` → OK; el build generó las rutas sectoriales para ambos esquemas de navegación.

  ### Etapa 13 — COMPLETADA

  - Se documentaron variables de entorno sin secretos en `backend/.env.example` y `web-admin/.env.example`.
  - Se añadieron pruebas de bootstrap para los cinco rubros y de aislamiento entre Salud y Deporte, incluyendo clientes, comprobantes y archivos; también se verifica que logout revoca el refresh token y rechaza su reutilización.
  - La prueba integral detectó que empresas nuevas no tenían categorías de caja para ingresos. El onboarding ahora crea categorías iniciales de ingresos y egresos, permitiendo emitir comprobantes de contado sin configuración manual.
  - Verificaciones finales: `dotnet build backend/QuotesSystem.sln` → OK, 0 advertencias/0 errores; `dotnet test backend/QuotesSystem.sln` → 98 superadas, 0 fallidas, 0 omitidas; `dotnet ef migrations has-pending-model-changes --project backend/src/Quotes.Infrastructure --startup-project backend/src/Quotes.Api` → sin cambios pendientes; `cd web-admin && npx tsc --noEmit`, `npm run lint` y `npm run build` → OK; `cd frontend && npm test -- --watchAll=false` → 8 suites y 28 pruebas superadas.

## Rediseño visual de web-admin — COMPLETADO

- **UI-1:** se incorporaron tokens dark/light, preferencia `facturap_theme` con persistencia protegida, conmutador de tema, familia de iconos SVG, skeletons reutilizables y estados vacíos.
- **UI-2:** se reorganizó el shell con selector de empresa en el sidebar, navegación agrupada y colapsable, perfil/logout, drawer responsive, ambiente SUNAT y acciones globales; se añadió el checklist de Primeros pasos con estado basado en configuración real.
- **UI-3:** se rediseñaron Inicio, emisión con catálogo existente y resumen de cobro, comprobantes con filtros y tabs, Caja con tabs funcionales, onboarding con selección de uso y datos de ubicación disponibles, y la consola SuperAdmin.
- **Archivos principales:** `web-admin/src/app/globals.css`, `web-admin/src/app/layout.tsx`, `web-admin/src/app/(panel)/layout.tsx`, `web-admin/src/app/(panel)/primeros-pasos/page.tsx`, `web-admin/src/app/(panel)/e/[slug]/primeros-pasos/page.tsx`, `web-admin/src/components/shell/Sidebar.tsx`, `web-admin/src/components/shell/CompanySwitcher.tsx`, `web-admin/src/components/ui/`, `web-admin/src/components/panel/DashboardOverview.tsx`, `web-admin/src/app/(panel)/emitir/page.tsx`, `web-admin/src/app/(panel)/comprobantes/page.tsx`, `web-admin/src/app/(panel)/caja/page.tsx`, `web-admin/src/app/(auth)/onboarding/page.tsx` y `web-admin/src/app/(superadmin)/admin/layout.tsx`.
- **Integridad de alcance:** no se modificaron `backend/`, `frontend/`, `httpClient.ts`, `contracts.ts`, `useTenantBootstrap.ts` ni `useInlineTableFilter.ts`; no se agregaron dependencias ni se inventaron módulos o proveedores.
- **Verificación final:** `cd web-admin && npx tsc --noEmit && npm run lint && npm run build` → OK; Next.js compiló todas las rutas existentes y las nuevas rutas `/primeros-pasos` y `/e/[slug]/primeros-pasos`.

## Etapa 14 — Cliente universal Expo — COMPLETADA

- `frontend/` queda como el único cliente para Android, iOS y Web, con Expo Router, rutas adaptadas a escritorio/móvil y adaptadores web para sesión, descargas, SQLite y carga de archivos. Se retiró `web-admin/`.
- Se mantuvieron los contratos de la API. En Web, el refresh usa cookie HttpOnly/SameSite=Lax; en nativo se conserva SecureStore. CORS permite explícitamente el origen local de Expo Web con credenciales.
- Datos Development: usuario SuperAdmin y comprobante de prueba `B001-DEV-000001` con XML/CDR locales; la contraseña se configura fuera del repositorio mediante `FACTURALO_DEV_SUPERADMIN_PASSWORD`.
- Validación: login SuperAdmin → HTTP 200; renovación con cookie → HTTP 200; cookie marcada HttpOnly y SameSite=Lax; logout → HTTP 204; refresh sin cookie → HTTP 204. El backend quedó operativo en `localhost:5151`, conectado a SQL Server y sin migraciones pendientes.
- Pruebas funcionales web realizadas previamente: vistas SuperAdmin, descarga XML/CDR, apertura del flujo de impresión, alta de empresa en los tres pasos y consulta DNI con mensaje limpio cuando el proveedor no está configurado. El cuadro de impresión del navegador se abrió; su contenido no pudo verificarse visualmente porque la automatización expiró al abrir el diálogo.
- Gates finales: `npx tsc --noEmit` → OK; `npx expo export --platform web` → OK; `npm test -- --watchAll=false` → 8 suites y 28 pruebas superadas; `git diff --check` → OK; `dotnet build backend/src/Quotes.Api/Quotes.Api.csproj --no-restore` → 0 advertencias y 0 errores.
- No existe `package.json` raíz; los scripts del cliente permanecen en `frontend/package.json`. El README raíz documenta el flujo único para iniciar y validar la aplicación.
