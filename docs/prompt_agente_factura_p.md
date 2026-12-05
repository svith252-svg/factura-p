# PROMPT MAESTRO DE EJECUCIÓN POR ETAPAS — REPOSITORIO `factura-p`

> **Cómo usar este archivo:** Entrega este documento completo a tu agente de IA y pídele únicamente: **"Lee el prompt completo y ejecuta la Etapa 0"**. Cuando termine sin errores y te reporte el resultado, pídele **"Ejecuta la Etapa 1"**, y así sucesivamente una etapa por turno.

---

## ROL Y OBJETIVO

Eres el agente de ingeniería encargado de evolucionar el repositorio `factura-p` (backend ASP.NET Core `.NET 8` + EF Core/SQL Server en `backend/QuotesSystem.sln`, y app móvil Expo React Native en `frontend/`) hacia una **plataforma SaaS multiempresa, intermediaria con SUNAT y con un Panel Administrativo Único web (`web-admin/`) modular por rubro**.

Debes trabajar de forma **estricta, incremental y verificable**, ejecutando **UNA SOLA ETAPA por turno**.

---

## REGLAS OBLIGATORIAS (INCUMPLIR CUALQUIERA INVALIDA LA ENTREGA)

1. **PROHIBIDO INVENTAR NADA FUERA DEL ALCANCE:**
   - Implementa **únicamente** los archivos, entidades, endpoints, pantallas y requisitos listados en la etapa actual.
   - **NO** agregues librerías extra, **NO** hagas refactors no pedidos, **NO** renombres archivos ni endpoints existentes que rompan compatibilidad, y **NO** agregues funcionalidades "por si acaso".
   - Si encuentras una ambigüedad o falta un dato real (por ejemplo, una credencial o una decisión de negocio no especificada), **DETENTE y pregunta al usuario** antes de escribir código.
2. **LEE SIEMPRE ANTES DE EDITAR (PROHIBIDO SUPONER DE MEMORIA):**
   - Al iniciar cada turno, lee obligatoriamente `ESTADO_EJECUCION.md` (en la raíz del repo) y los archivos exactos indicados en la etapa actual antes de modificar una sola línea.
   - Nunca inventes nombres de clases, propiedades, namespaces ni rutas: verifícalos en el código real del repositorio.
3. **UNA SOLA ETAPA POR TURNO:**
   - Ejecuta únicamente la etapa que el usuario te indique (o la siguiente marcada como `[ ]` en `ESTADO_EJECUCION.md`).
   - Al terminar una etapa, **DETENTE**, actualiza `ESTADO_EJECUCION.md`, presenta el reporte de cierre y espera confirmación antes de pasar a la siguiente.
4. **CERO ENTREGAS CON ERRORES (COMPUERTA ESTRICTA):**
   - **NUNCA** entregues una etapa ni la marques como `[x]` si falla la compilación, las migraciones, los tipos TypeScript o las pruebas.
   - Ejecuta los comandos de verificación de la etapa **después** de tu último cambio.
   - Si aparece cualquier error, corrígelo y vuelve a ejecutar la verificación hasta obtener **0 errores**.
   - Si después de **3 intentos reales** un error persiste, **NO** marques la etapa como completada ni maquilles el resultado: detente y muestra el error exacto, el archivo afectado y qué intentaste.
5. **SIN CÓDIGO A MEDIAS NI PLACEHOLDERS FALSOS:**
   - Prohibido dejar `// TODO: implementar`, `throw new NotImplementedException()`, lógica simulada donde la etapa pide implementación real, o archivos truncados.
6. **MEMORIA PERSISTENTE EN `ESTADO_EJECUCION.md`:**
   - Al cerrar cada etapa, registra en `ESTADO_EJECUCION.md`: etapa completada, lista exacta de archivos creados/modificados, comandos ejecutados con su resultado real y cualquier decisión técnica tomada para no olvidarla en turnos futuros.

---

## FORMATO OBLIGATORIO DE REPORTE AL TERMINAR CADA ETAPA

Al finalizar cada etapa (solo cuando todas las verificaciones pasen con 0 errores), responde exactamente con esta estructura breve:

```markdown
### Reporte de Cierre — Etapa X
- **Estado:** COMPLETADA SIN ERRORES
- **Archivos creados:** [lista exacta]
- **Archivos modificados:** [lista exacta]
- **Verificaciones ejecutadas:**
  - `comando 1` → OK (resumen de salida)
  - `comando 2` → OK (resumen de salida)
- **`ESTADO_EJECUCION.md` actualizado:** Sí
- **Siguiente paso:** Esperando tu confirmación para ejecutar la Etapa X+1.
```

---

## ETAPAS DE EJECUCIÓN

### ETAPA 0 — Línea Base y Archivo de Memoria (`ESTADO_EJECUCION.md`)

**Objetivo:** Verificar que el repositorio actual compila y pasa pruebas antes de tocar nada, y crear el registro persistente de progreso.

**Qué SÍ hacer:**
1. Inspeccionar la estructura real de `backend/QuotesSystem.sln` y `frontend/package.json`.
2. Ejecutar compilación y pruebas actuales del backend sin modificar código.
3. Crear `ESTADO_EJECUCION.md` en la raíz del repositorio con la tabla de seguimiento de las Etapas 0 a 9 (marcando solo la Etapa 0 como `[x]` al finalizar).

**Qué NO tocar:** Ningún archivo de código fuente en `backend/` ni `frontend/`.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln` → 0 errores.
- `dotnet test backend/QuotesSystem.sln` → todas las pruebas existentes en verde.

---

### ETAPA 1 — Modelo de Datos Multiempresa y Migración EF Core (`Phase4MultiTenant`)

**Objetivo:** Pasar de un modelo atado a un solo `CompanyId` por usuario a una base SaaS multiempresa N:M con perfiles de rubro y módulos activables.

**Archivos existentes a leer y modificar:**
- `backend/src/Quotes.Domain/Entities/Auth/AuthEntities.cs`:
  - En `Company`: agregar `Slug` (único), `IndustryCode`, `PlanCode`, `Status` (`ACTIVA`, `SUSPENDIDA`, `PRUEBA`), `TrialEndsAtUtc`, `OnboardingCompleted`.
  - En `User`: agregar `IsSuperAdmin` (bool), `Phone` (nullable) y `DefaultCompanyId` (nullable), manteniendo compatibilidad con datos existentes.
- `backend/src/Quotes.Domain/Entities/Settings/SettingsEntities.cs`:
  - En `BusinessProfile`: agregar `Ubigeo`, `Department`, `Province`, `District`, `EstablishmentCode` (default `"0000"`) y `DefaultTaxAffectation`.
- `backend/src/Quotes.Domain/Entities/Billing/DocumentSeries.cs`:
  - Agregar `EstablishmentCode` y `Environment` (`BETA`, `PRODUCCION`).
- `backend/src/Quotes.Domain/Entities/Clients/Client.cs`:
  - Agregar `CustomFieldsJson` (string nullable).
- `backend/src/Quotes.Domain/Enums/DomainEnums.cs`:
  - Agregar enums `IndustryCode` (`CONSTRUCCION`, `SALUD`, `EDUCACION`, `COMERCIO`, `SERVICIOS`), `CompanyStatus`, `SunatEnvironment`, `OutboxStatus`, `PaymentLinkStatus` y ampliar `DocumentType` (`NOTA_DEBITO`, `GUIA_REMISION`) y `TaxStatus` (`PENDIENTE_ENVIO`, `ENVIANDO`, `OBSERVADO_FISCAL`).
- `backend/src/Quotes.Application/Abstractions/Ports.cs` y `backend/src/Quotes.Api/Auth/HttpCurrentUser.cs`:
  - Agregar `bool IsSuperAdmin { get; }` y `bool IsApiKeyAuth { get; }` en `ICurrentUser`.
- `backend/src/Quotes.Infrastructure/Persistence/AppDbContext.cs` y `DevDataSeeder.cs`:
  - Registrar nuevas entidades, índices y `HasQueryFilter` por `CompanyId` donde corresponda.
  - Sembrar los 5 perfiles base en `IndustryProfiles` (`CONSTRUCCION`, `SALUD`, `EDUCACION`, `COMERCIO`, `SERVICIOS`) y crear `CompanyMembership` para los usuarios demo existentes.

**Nuevas entidades a crear en `Quotes.Domain`:**
- `CompanyMembership` (`UserId`, `CompanyId`, `Role`, `IsDefault`, `IsActive`, índice único `UserId + CompanyId`).
- `IndustryProfile` (`Code` PK, `DisplayName`, `DefaultModulesJson`, `LabelsJson`, `DefaultTaxAffectation`, `DefaultSeriesJson`, `CustomFieldsSchemaJson`).
- `CompanyModule` (`CompanyId`, `ModuleCode`, `IsEnabled`, `ConfigJson`, `MonthlyReceiptLimit`, con filtro `CompanyId`).
- `SystemAlert` (`CompanyId`, `AlertType`, `Severity`, `Title`, `Message`, `ActionUrl`, `IsRead`, `ResolvedAtUtc`, con filtro `CompanyId`).

**Migración EF Core:**
- Generar migración `Phase4MultiTenant` en `Quotes.Infrastructure`.

**Qué NO tocar:** Controladores de facturación, lógica SUNAT ni el frontend.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln` → 0 errores.
- `dotnet test backend/QuotesSystem.sln` → 0 errores.

---

### ETAPA 2 — Auth Multiempresa (`switch-company`), Onboarding 3 Pasos, `/tenant/bootstrap` y Limpieza SQLite

**Objetivo:** Permitir registro simple de empresas en 3 pasos, cambio de empresa sin re-login, arranque dinámico por rubro y cierre de sesión seguro en la app móvil.

**Qué SÍ hacer:**
1. En `AuthService.cs` y `AuthController.cs`:
   - Adaptar `POST /api/v1/auth/login` para usar `CompanyMemberships` (devuelve empresa activa + lista de empresas del usuario si tiene más de 1).
   - Agregar `POST /api/v1/auth/switch-company` (`{ companyId }`) que valide la membresía activa y emita un nuevo par Access/Refresh Token.
2. Crear `OnboardingController.cs` y `OnboardingService.cs`:
   - `POST /api/v1/onboarding/lookup-ruc/{ruc}`: consulta RUC usando las variables de entorno configuradas (`APIS_NET_PE` / `DECOLECTA` / `FACTILIZA`).
   - `POST /api/v1/onboarding/register-company`: en una sola transacción crea `Company`, `BusinessProfile`, `User` (si es nuevo) o reutiliza usuario existente, `CompanyMembership` (`Admin`), series iniciales (`F001`, `B001`, `FC01`, `BC01` en `BETA`), cuentas base (*Efectivo*, *Yape/Plin*, *Banco*) y `CompanyModules` del `IndustryProfile` elegido.
3. Crear `TenantBootstrapController.cs`:
   - `GET /api/v1/tenant/bootstrap`: devuelve empresa activa, usuario/rol, `isSuperAdmin`, `availableCompaniesCount`, `enabledModules`, `labels` del rubro, `defaults` fiscales y `alerts` no leídas.
4. En `frontend/store/useAuthStore.ts` (app Expo):
   - Asegurar que `logout()` limpie completamente la base SQLite local y detenga/limpie colas pendientes de `syncEngine.ts`.
5. Agregar pruebas en `Quotes.Tests` para `register-company`, `switch-company` y `bootstrap`.

**Qué NO tocar:** Lógica de SUNAT ni creación de `web-admin/`.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln` → 0 errores.
- `dotnet test backend/QuotesSystem.sln` → 0 errores.
- `cd frontend && npm test -- --watchAll=false` → pruebas existentes en verde.

---

### ETAPA 3 — Almacenamiento Privado de Archivos y API SuperAdmin

**Objetivo:** Cerrar la fuga de archivos públicos en `wwwroot/uploads` y habilitar los endpoints de administración global de empresas.

**Qué SÍ hacer:**
1. Seguridad de archivos:
   - Retirar la exposición pública directa de uploads de negocio en `Program.cs` (`app.UseStaticFiles()` para vouchers/logos privados).
   - Ampliar `IFileStorageService` (`Ports.cs`) para soportar guardado privado y generación de URL firmada temporal (o descarga autenticada validando `CompanyId`). Implementar adaptador local privado para desarrollo + interfaz lista para S3/R2/Azure Blob en producción.
   - Actualizar `MediaController.cs` / `MediaUploadService.cs` para validar pertenencia de `CompanyId`.
2. Crear `AdminPlatformController.cs` (protegido por política `RequireSuperAdmin`):
   - `GET /api/v1/admin/companies` (listado paginado con estado, rubro y plan).
   - `POST /api/v1/admin/companies` y `PATCH /api/v1/admin/companies/{id}` (suspender/activar, cambiar plan o rubro).
   - `PUT /api/v1/admin/companies/{id}/modules` (activar/desactivar módulos por empresa).
3. Agregar prueba de integración en `Quotes.Tests` verificando que un usuario normal recibe `403 Forbidden` en `/api/v1/admin/*` y no puede acceder a archivos de otra empresa.

**Qué NO tocar:** Motor SUNAT ni `web-admin/`.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln` → 0 errores.
- `dotnet test backend/QuotesSystem.sln` → 0 errores.

---

### ETAPA 4 — Bóveda Fiscal SUNAT y Cola Outbox (Entidades, Cifrado y Configuración)

**Objetivo:** Preparar la persistencia cifrada de certificados `.pfx`, claves SOL y cola Outbox sin tocar aún el envío SOAP.

**Qué SÍ hacer:**
1. Ampliar `Receipt` y `ReceiptItem` (`BillingEntities.cs`):
   - `Receipt`: `IdempotencyKey` (índice único `CompanyId + IdempotencyKey`), `SunatEnvironment`, `SunatResponseCode`, `SunatHumanMessage`, `NextRetryAtUtc`, `RetryCount`, `CreditInstallmentsJson`, `DetractionCode`, `DetractionRateBps`, `DetractionAmountMinor`, `CustomFieldsJson`.
   - `ReceiptItem`: `UnitSunatCode` (default `"NIU"`), `TaxAffectationSunatCode` (default `"10"`).
2. Crear nuevas entidades en `Quotes.Domain/Entities/Billing/`:
   - `CompanyFiscalConfig` (1:1 con `Company`, almacena `SolUserEncrypted`, `SolPasswordEncrypted`, `PfxBlobEncrypted`, `PfxPasswordEncrypted`, `CertificateSubject`, `CertificateExpiresAtUtc`, `Environment`, `ProviderType`, `LastConnectionTestAtUtc`, `LastConnectionOk`).
   - `FiscalOutboxMessage` (cola transaccional con `CompanyId`, `AggregateType`, `AggregateId`, `Action`, `Status`, `Attempts`, `MaxAttempts`, `NextAttemptAtUtc`, `LastErrorCode`, `LastErrorMessage`, `ProcessedAtUtc`).
   - `SunatDailySummary` (Resumen Diario `RC` y Comunicación de Baja `RA`).
3. Generar migración EF Core `Phase5SunatOutbox`.
4. Implementar servicio de cifrado de secretos usando `IDataProtectionProvider` (nunca exponer claves SOL ni `.pfx` en DTOs de salida).
5. Crear `FiscalConfigController.cs`:
   - `GET /api/v1/fiscal/config` y `PUT /api/v1/fiscal/config`.
   - `POST /api/v1/fiscal/certificate`: recibe `.pfx` + contraseña, valida con `X509Certificate2` que la contraseña sea correcta y el certificado no esté vencido, extrae sujeto y fecha de expiración, y guarda cifrado.

**Qué NO tocar:** No enviar todavía XML a SUNAT ni crear pantallas web.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln` → 0 errores.
- `dotnet test backend/QuotesSystem.sln` → 0 errores.

---

### ETAPA 5 — Motor SUNAT Asíncrono Real (Outbox + UBL 2.1 + XMLDSig + Worker + Alertas `.pfx`)

**Objetivo:** Desacoplar la emisión de la transacción SQL y conectar el envío real a SUNAT Beta/Producción con manejo humano de errores.

**Qué SÍ hacer:**
1. Refactorizar `ReceiptsService.EmitAsync` y `IssueCreditNoteAsync`:
   - Soportar `Idempotency-Key` (si ya existe para la empresa, devolver el comprobante previo sin duplicar).
   - Dentro de la transacción SQL: reservar correlativo en `DocumentSeries`, guardar `Receipt` en estado `TaxStatus.PENDIENTE_ENVIO`, registrar pago/movimiento en caja si es contado, e insertar registro en `FiscalOutboxMessages`. **PROHIBIDO llamar a HTTP/SOAP dentro de la transacción SQL.**
2. Implementar en `Quotes.Infrastructure/Billing/Sunat/`:
   - `SunatUbl21Builder.cs`: generación de XML UBL 2.1 para Factura (`01`), Boleta (`03`), Nota de Crédito (`07`), Nota de Débito (`08`), Resumen Diario (`RC`) y Comunicación de Baja (`RA`), incluyendo cuotas de crédito y afectación IGV (`10`, `20`, `30`).
   - `XmlDsigSigner.cs`: firma digital XMLDSig (SHA-256) usando el `.pfx` descifrado en memoria.
   - `SunatSoapClient.cs`: empaquetado ZIP + envío SOAP (`sendBill`, `sendSummary`, `getStatus`) a endpoints SUNAT Beta y Producción, extracción de CDR y guardado en `IFileStorageService` privado.
   - `SunatErrorTranslator.cs`: traduce códigos técnicos SUNAT a mensajes claros en español (`SunatHumanMessage`) y mapea el estado simplificado (`Aceptado`, `Enviando`, `Requiere revisión`).
3. Crear `FiscalOutboxWorker.cs` (`BackgroundService`):
   - Procesa mensajes pendientes con reintentos exponenciales ante errores de red/timeout SUNAT y marca `OBSERVADO_FISCAL` / `RECHAZADO_FISCAL` ante errores de negocio.
4. Crear `CertificateExpirationJob.cs` (`BackgroundService` diario):
   - Genera alertas automáticas en `SystemAlerts` cuando un `.pfx` vence en `<= 30`, `<= 15` o `<= 7` días.
5. Agregar endpoints en `ReceiptsController.cs`, `FiscalConfigController.cs` y `AdminPlatformController.cs`:
   - `POST /api/v1/fiscal/test-connection` (prueba real contra SUNAT Beta/Producción).
   - `POST /api/v1/receipts/{id}/retry-sunat`, `GET /api/v1/receipts/{id}/files/{type}`, `POST /api/v1/receipts/{id}/deliver`.
   - `POST /api/v1/fiscal/daily-summaries` y `POST /api/v1/fiscal/void-communications`.
   - `GET /api/v1/admin/sunat-queue` y `GET /api/v1/admin/certificates/expiring`.
6. Agregar pruebas unitarias en `Quotes.Tests` para: generación UBL 2.1, idempotencia de `EmitAsync`, traductor de errores y alertas de vencimiento `.pfx`.

**Qué NO tocar:** Frontend móvil ni `web-admin/`.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln` → 0 errores.
- `dotnet test backend/QuotesSystem.sln` → 0 errores.

---

### ETAPA 6 — Scaffold del Panel Administrativo Único Web (`web-admin/`)

**Objetivo:** Crear la base del panel web único en Next.js (App Router + TypeScript + Tailwind) con arquitectura dirigida por `bootstrap`, login y onboarding de 3 pasos.

**Reglas estrictas de UI para `web-admin/` (aplican en Etapas 6, 7, 8 y 9):**
- Escalado proporcional fluido con `clamp()` y layouts conscientes del contenedor (sin anchos rígidos que rompan en monitores grandes o pequeños).
- Scroll **interno** en tablas y listados con encabezados fijos (*sticky headers*) y barras de scroll discretas (evitar scroll global desordenado).
- Estética limpia y sobria: sin tarjetas pesadas de colores saturados, sin bordes anidados redundantes y sin modales innecesarios.
- Búsqueda en tablas **en línea y en tiempo real**, insensible a tildes y multitérmino, con resaltado directo del texto dentro de la tabla (prohibido crear modales flotantes de búsqueda).

**Qué SÍ hacer:**
1. Crear `web-admin/` con Next.js (App Router), TypeScript estricto y Tailwind CSS.
2. Implementar infraestructura base en `web-admin/src/`:
   - `core/api/httpClient.ts`: manejo de JWT, refresh automático y `switch-company`.
   - `core/bootstrap/useTenantBootstrap.ts`: consume `GET /api/v1/tenant/bootstrap`.
   - `core/search/useInlineTableFilter.ts`: filtro multitérmino sin tildes + helper de resaltado inline.
   - `components/table/DataTableSticky.tsx`: tabla reutilizable con scroll interno y *sticky header*.
   - `components/shell/Sidebar.tsx` (máximo 6 ítems operativos + Configuración en el pie) y `components/shell/CompanySwitcher.tsx` (selector de empresa + conmutador SuperAdmin si `isSuperAdmin === true`).
3. Implementar pantallas:
   - `app/(auth)/login/page.tsx`
   - `app/(auth)/onboarding/page.tsx` (wizard de 3 pasos: RUC con autocompletado → Rubro → Confirmación en SUNAT Beta).
   - `app/(panel)/layout.tsx` (Shell único conectado a `useTenantBootstrap`).

**Qué NO tocar:** Backend `.NET` ni app móvil `frontend/`.

**Verificación obligatoria:**
- `cd web-admin && npx tsc --noEmit` → 0 errores.
- `cd web-admin && npm run build` → compilación limpia con 0 errores.

---

### ETAPA 7 — Pantallas Operativas Core y SuperAdmin del Panel Único (`web-admin/`)

**Objetivo:** Completar las vistas diarias de operación, configuración SUNAT y gestión SuperAdmin consumiendo los endpoints reales de las Etapas 1–5.

**Qué SÍ hacer (en `web-admin/src/app/`):**
1. `(panel)/inicio/page.tsx`: resumen diario de ventas/cobros, banner de alertas `.pfx` y comprobantes que requieren revisión.
2. `(panel)/emitir/page.tsx`: flujo **"Emitir y Cobrar"** en 3 bloques simples (cliente con consulta DNI/RUC → ítems → forma de pago → botón Emitir con acción inmediata de WhatsApp / Correo / Descarga PDF).
3. `(panel)/comprobantes/page.tsx`: `DataTableSticky` con búsqueda inline resaltada, `SunatStatusBadge` (semáforo humano: `Aceptado`, `Enviando`, `Requiere revisión` con mensaje traducido), descarga PDF/XML/CDR, reintento SUNAT y Nota de Crédito/Baja.
4. `(panel)/clientes/page.tsx`: usa `labels.clientPlural` del `bootstrap` y renderiza `CustomFieldsJson` según el rubro activo.
5. `(panel)/caja/page.tsx`: sesiones de caja, ingresos/egresos y cuentas por cobrar.
6. `(panel)/configuracion/sunat/page.tsx`, `series/page.tsx` y `usuarios/page.tsx`: carga de `.pfx`, clave SOL, selector Beta/Producción y botón **Probar conexión** en vivo.
7. `(superadmin)/admin/empresas/page.tsx`, `cola-sunat/page.tsx` y `certificados/page.tsx`.

**Qué NO tocar:** No inventar módulos de integración externa ni links de pago todavía (van en Etapas 8 y 9).

**Verificación obligatoria:**
- `cd web-admin && npx tsc --noEmit` → 0 errores.
- `cd web-admin && npm run build` → 0 errores.

---

### ETAPA 8 — Intermediario Plug & Play (API Keys, Webhooks HMAC y Carga Masiva Excel/CSV)

**Objetivo:** Permitir que ERPs y tiendas externas emitan comprobantes enviando JSON simple y que empresas con alto volumen carguen lotes por Excel/CSV.

**Qué SÍ hacer:**
1. Backend (`Quotes.Domain`, `Quotes.Infrastructure`, `Quotes.Application`, `Quotes.Api`):
   - Crear entidades `CompanyApiKey`, `WebhookEndpoint` y `WebhookDelivery` + migración `Phase6Integrations`.
   - Implementar autenticación `X-API-Key` (hash SHA-256 + rate limiting por empresa) que pobla `ICurrentUser.CompanyId` e `IsApiKeyAuth = true`.
   - Crear `IntegrationsController.cs` (gestión de API Keys y Webhooks desde el panel).
   - Crear `PublicBillingController.cs`: `POST /api/v1/public/receipts/emit` (JSON simple + `Idempotency-Key`) y `GET /api/v1/public/receipts/{id}`.
   - Crear `WebhookDispatcherWorker.cs` (`BackgroundService`) que envíe eventos (`receipt.accepted`, `receipt.rejected`, `payment.confirmed`) firmados con header `X-Signature-256` (HMAC-SHA256) y reintentos.
   - Implementar `POST /api/v1/receipts/batch-import` para carga masiva Excel/CSV con validación fila por fila y encolado asíncrono.
2. Web Admin (`web-admin/`):
   - Crear `app/(panel)/configuracion/integraciones/page.tsx` (crear/revocar API Keys, configurar Webhooks y probar envío) y modal/vista de importación CSV/Excel en `comprobantes`.
3. Pruebas en `Quotes.Tests`: validar que una `X-API-Key` de la Empresa A solo opera sobre la Empresa A y verificar firma HMAC de webhooks.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln && dotnet test backend/QuotesSystem.sln` → 0 errores.
- `cd web-admin && npx tsc --noEmit && npm run build` → 0 errores.

---

### ETAPA 9 — Links de Cobro Automáticos (WhatsApp), Rubros Verticales y Validación Final

**Objetivo:** Cerrar el ciclo automático de cobro → emisión SUNAT → envío al cliente, activar las vistas de los rubros verticales y ejecutar la validación integral.

**Qué SÍ hacer:**
1. Backend:
   - Crear entidad `PaymentLink` + migración `Phase7PaymentsAndVerticals`.
   - Crear `PaymentLinksController.cs`:
     - `POST /api/v1/payment-links` (crea link compartible por WhatsApp).
     - `GET /api/v1/public/pay/{code}` (datos públicos del cobro).
     - `POST /api/v1/webhooks/payments/{provider}`: verifica firma de pasarela, registra ingreso en caja, dispara emisión automática en SUNAT vía Outbox y envía el comprobante al cliente.
2. Web Admin (`web-admin/`):
   - Integrar creación y seguimiento de Links de Cobro en `(panel)/caja/page.tsx`.
   - Crear vistas de herramientas por rubro (visibles solo si el módulo está activo en `bootstrap`):
     - `(panel)/rubro/obras/page.tsx` (conectado a los endpoints existentes de `QuotesController` y `TemplatesController`).
     - `(panel)/rubro/salud/page.tsx` (atenciones rápidas de pacientes con boleta/factura).
     - `(panel)/rubro/educacion/page.tsx` (alumnos, pensiones inafectas de IGV y emisión masiva por lote).
3. Suite de validación final en `Quotes.Tests`:
   - Prueba de aislamiento multiempresa (JWT y `X-API-Key` entre 2 empresas).
   - Prueba de concurrencia (20 emisiones simultáneas sobre la misma serie sin saltos ni duplicados).

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln && dotnet test backend/QuotesSystem.sln` → 0 errores.
- `cd web-admin && npx tsc --noEmit && npm run build` → 0 errores.
- `cd frontend && npm test -- --watchAll=false` → 0 errores.
