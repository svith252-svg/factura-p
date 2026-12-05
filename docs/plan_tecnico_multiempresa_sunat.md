# Plan Técnico: Evolución de `factura-p` a Plataforma SaaS Multiempresa e Intermediario SUNAT con Panel Único

Este documento define la arquitectura técnica, los cambios de base de datos, los contratos de endpoints y la estructura del Panel Administrativo Único para transformar el repositorio actual `factura-p` (ASP.NET Core .NET 8 + EF Core/SQL Server + Expo React Native) en una plataforma **multiempresa**, **modular por rubro** y **conectada a SUNAT**, manteniendo una experiencia simple de usar y fácil de integrar.

---

## 1. Arquitectura Objetivo: Núcleo Único + Módulos por Rubro

La base actual en `backend/QuotesSystem.sln` ya implementa arquitectura limpia (`Quotes.Domain`, `Quotes.Application`, `Quotes.Infrastructure`, `Quotes.Api`) y aislamiento inicial por `CompanyId` mediante `HasQueryFilter` en `AppDbContext.cs`. En lugar de reescribir el proyecto, se evoluciona hacia un **Monolito Modular** dividido en tres capas funcionales:

1. **Core de Plataforma (compartido por todas las empresas — ~80% del sistema)**
   - Identidad multiempresa (`Company`, `User`, `CompanyMembership`), roles por empresa y rol global `SuperAdmin`.
   - Motor fiscal SUNAT asíncrono (UBL 2.1, firma XMLDSig, envío a SUNAT/OSE, almacenamiento privado de XML/CDR, Resumen Diario y Comunicación de Baja).
   - Emisión rápida ("Emitir y Cobrar"), caja, cuentas financieras, cuentas por cobrar, links de pago y reportes contables (Registro de Ventas).
   - Capa de intermediario externo: API Keys por empresa, idempotencia y Webhooks salientes firmados con HMAC-SHA256.
2. **Módulos por Rubro (activables por empresa — ~20% del sistema)**
   - Cada empresa selecciona un perfil de rubro (`CONSTRUCCION`, `SALUD`, `EDUCACION`, `COMERCIO`, `SERVICIOS`) que activa módulos, etiquetas de interfaz y reglas fiscales por defecto.
   - Los módulos existentes en `factura-p` (`Quotes`, `ServiceTemplates`, `QuoteDimensions` y motor AST) se desacoplan para convertirse en el primer módulo opcional (`CONSTRUCTION_QUOTES`).
3. **Clientes conectados a la misma API .NET 8**
   - **Panel Administrativo Único Web (`web-admin/`, Next.js + TypeScript + Tailwind)**: cliente principal de escritorio para operación diaria, configuración SUNAT, carga masiva, reportes y administración SuperAdmin.
   - **App Móvil (`frontend/`, Expo + React Native + SQLite)**: se conserva como app complementaria *offline-first* para cobros en campo y POS móvil, corrigiendo el aislamiento local en `useAuthStore.ts`.
   - **Integraciones Externas (ERPs / Tiendas / Sistemas propios)**: consumen `/api/v1/public/...` enviando JSON simple sin lidiar con XML ni certificados.

### Flujo Asíncrono de Emisión SUNAT (Patrón Outbox)

Actualmente, `ReceiptsService.EmitAsync` invoca `_billingProvider.SubmitAsync(...)` **dentro de la transacción SQL** después de reservar el correlativo en `DocumentSeries`. Si SUNAT tarda o falla, bloquea la serie o hace rollback perdiendo consistencia.

El nuevo flujo separa el registro contable del envío a SUNAT:

```mermaid
flowchart LR
    A["Cliente / Panel / API Externa"] --> B["POST /api/v1/receipts/emit"]
    B --> C["Transacción SQL: Correlativo + Receipt + CashMovement + Outbox"]
    C --> D["Respuesta inmediata (Estado: Enviando)"]
    C --> E["FiscalOutboxWorker (BackgroundService)"]
    E --> F["Generar UBL 2.1 + Firmar .pfx"]
    F --> G["Enviar a SUNAT / OSE"]
    G --> H["Guardar XML y CDR en Storage Privado"]
    H --> I["Actualizar estado + Disparar Webhook / WhatsApp / Correo"]
```

### Seguridad, Secretos y Almacenamiento Privado

- **Eliminar exposición pública de archivos**: retirar `app.UseStaticFiles()` para rutas de negocio en `Program.cs` y reemplazar `LocalFileStorageService.cs` por una implementación de `IFileStorageService` sobre almacenamiento privado (Cloudflare R2, AWS S3 o Azure Blob Storage) con URLs firmadas temporales para logos, vouchers, PDFs, XML y CDR.
- **Cifrado de credenciales fiscales**: la clave SOL secundaria, el archivo `.pfx` y su contraseña se cifran en reposo mediante `IDataProtectionProvider` (con persistencia de llaves) o Azure Key Vault / AWS KMS; nunca se devuelven en respuestas API.
- **Aislamiento en móvil**: en `frontend/store/useAuthStore.ts`, al ejecutar `logout()` o cambiar de empresa, se debe purgar la base SQLite local y cancelar colas pendientes en `syncEngine.ts`.

---

## 2. Cambios en Base de Datos (`AppDbContext` y Migraciones EF Core)

Los cambios se aplicarán sobre `AppDbContext.cs` en una nueva migración (`Phase4MultiTenantAndSunatPlatform`), preservando la compatibilidad con los datos existentes.

### 2.1 Entidades existentes a modificar

| Entidad actual | Archivo en `factura-p` | Cambios requeridos |
| :--- | :--- | :--- |
| `Company` | `Entities/Auth/AuthEntities.cs` | Agregar `Slug` (único), `IndustryCode` (`CONSTRUCCION`, `SALUD`, `EDUCACION`, `COMERCIO`, `SERVICIOS`), `PlanCode`, `Status` (`ACTIVA`, `SUSPENDIDA`, `PRUEBA`), `TrialEndsAtUtc` y `OnboardingCompleted`. |
| `User` | `Entities/Auth/AuthEntities.cs` | Desacoplar dependencia rígida a un solo `CompanyId` (dejar `DefaultCompanyId` nullable) y agregar `IsSuperAdmin` (bool) y `Phone`. El rol operativo por empresa pasa a `CompanyMembership`. |
| `BusinessProfile` | `Entities/Settings/SettingsEntities.cs` | Agregar `Ubigeo` (6 dígitos), `Department`, `Province`, `District`, `EstablishmentCode` (default `"0000"`) y `DefaultTaxAffectation` (según rubro, ej. `INAFECTO` para educación). |
| `DocumentSeries` | `Entities/Billing/DocumentSeries.cs` | Agregar `EstablishmentCode` y `Environment` (`BETA`, `PRODUCCION`) para evitar colisión de correlativos entre pruebas y producción. |
| `Client` | `Entities/Clients/Client.cs` | Agregar `CustomFieldsJson` (metadatos del rubro, ej. grado escolar, historia clínica, código de obra) e índice por `(CompanyId, DocumentNumber)`. |
| `Receipt` | `Entities/Billing/BillingEntities.cs` | Agregar `IdempotencyKey` (índice único por empresa), `SunatEnvironment`, `SunatResponseCode`, `SunatHumanMessage` (error traducido a español claro), `NextRetryAtUtc`, `RetryCount`, `CreditInstallmentsJson` (cuotas UBL para crédito), `DetractionCode`, `DetractionRateBps`, `DetractionAmountMinor` y `CustomFieldsJson`. |
| `ReceiptItem` | `Entities/Billing/BillingEntities.cs` | Agregar `UnitSunatCode` (Catálogo 03 UN/ECE, ej. `NIU`, `ZZ`, `M2`) y `TaxAffectationSunatCode` (Catálogo 07, ej. `10`, `20`, `30`). |
| `DomainEnums.cs` | `Enums/DomainEnums.cs` | Ampliar `DocumentType` (`NOTA_DEBITO`, `GUIA_REMISION`), ampliar `TaxStatus` (`PENDIENTE_ENVIO`, `ENVIANDO`, `OBSERVADO_FISCAL`) y crear `IndustryCode`, `SunatEnvironment`, `OutboxStatus`, `PaymentLinkStatus`. |

### 2.2 Nuevas tablas a incorporar

| Nueva tabla | Propósito | Columnas clave | Filtro `CompanyId` |
| :--- | :--- | :--- | :--- |
| `CompanyMemberships` | Relación N:M entre usuarios y empresas con rol independiente por empresa. | `Id`, `UserId`, `CompanyId`, `Role`, `IsDefault`, `IsActive`, `CreatedAtUtc` (índice único `UserId + CompanyId`). | No (consultada en auth/switch) |
| `IndustryProfiles` | Catálogo maestro de rubros para onboarding automático y UI dinámica. | `Code` (PK), `DisplayName`, `DefaultModulesJson`, `LabelsJson` (ej. `"client": "Paciente"`), `DefaultTaxAffectation`, `DefaultSeriesJson`, `CustomFieldsSchemaJson`. | No (catálogo global) |
| `CompanyModules` | *Feature flags* y límites activos por empresa. | `Id`, `CompanyId`, `ModuleCode`, `IsEnabled`, `ConfigJson`, `MonthlyReceiptLimit`. | Sí |
| `CompanyFiscalConfigs` | Bóveda fiscal SUNAT/OSE por empresa (1:1 con `Company`). | `Id`, `CompanyId`, `ProviderType` (`SUNAT_DIRECT`, `OSE_NUBEFACT`, `OSE_CUSTOM`), `Environment` (`BETA`, `PRODUCCION`), `Ruc`, `SolUserEncrypted`, `SolPasswordEncrypted`, `PfxBlobEncrypted`, `PfxPasswordEncrypted`, `CertificateSubject`, `CertificateExpiresAtUtc`, `LastConnectionTestAtUtc`, `LastConnectionOk`. | Sí |
| `FiscalOutboxMessages` | Cola transaccional confiable para envío asíncrono a SUNAT. | `Id`, `CompanyId`, `AggregateType` (`RECEIPT`, `DAILY_SUMMARY`, `VOID_COMMUNICATION`), `AggregateId`, `Action` (`EMIT`, `CREDIT_NOTE`, `DEBIT_NOTE`, `QUERY_TICKET`), `Status`, `Attempts`, `MaxAttempts`, `NextAttemptAtUtc`, `LastErrorCode`, `LastErrorMessage`, `ProcessedAtUtc`. | No (leída por Worker) |
| `SunatDailySummaries` | Registro de Resumen Diario de Boletas (`RC`) y Comunicación de Baja (`RA`). | `Id`, `CompanyId`, `SummaryType` (`RC`, `RA`), `ReferenceDate`, `Correlative`, `Identifier` (`RC-YYYYMMDD-001`), `TicketNumber`, `TaxStatus`, `XmlUrl`, `CdrUrl`, `IncludedReceiptIdsJson`. | Sí |
| `CompanyApiKeys` | Autenticación para ERPs y tiendas externas. | `Id`, `CompanyId`, `Name`, `KeyPrefix`, `KeyHash` (SHA-256), `ScopesJson`, `RateLimitPerMinute`, `LastUsedAtUtc`, `ExpiresAtUtc`, `IsActive`. | Sí |
| `WebhookEndpoints` | Destinos configurados por cada empresa para recibir eventos. | `Id`, `CompanyId`, `Url`, `SigningSecretEncrypted`, `SubscribedEventsJson`, `IsActive`. | Sí |
| `WebhookDeliveries` | Bitácora y reintentos de entregas webhook. | `Id`, `CompanyId`, `WebhookEndpointId`, `EventType`, `PayloadJson`, `HttpStatusCode`, `Attempts`, `NextAttemptAtUtc`, `DeliveredAtUtc`. | Sí |
| `PaymentLinks` | Links/QR de cobro por WhatsApp con emisión automática de comprobante. | `Id`, `CompanyId`, `Code` (corto y amigable), `ClientId`, `DocumentType`, `DraftPayloadJson`, `AmountMinor`, `CurrencyIso`, `Provider` (`CULQI`, `IZIPAY`, `NIUBIZ`, `MANUAL_YAPE`), `ExternalPaymentId`, `Status`, `ExpiresAtUtc`, `EmittedReceiptId`. | Sí |
| `SystemAlerts` | Alertas preventivas de certificados `.pfx`, rechazos SUNAT y límites de plan. | `Id`, `CompanyId`, `AlertType` (`PFX_EXPIRING_30D`, `PFX_EXPIRING_7D`, `SUNAT_REJECTED`, `OUTBOX_STUCK`), `Severity`, `Title`, `Message`, `ActionUrl`, `IsRead`, `ResolvedAtUtc`. | Sí |

### 2.3 Ajustes en `ICurrentUser` y `AppDbContext`

- Extender `ICurrentUser` (`Quotes.Application/Abstractions/Ports.cs`) con `bool IsSuperAdmin { get; }` y `bool IsApiKeyAuth { get; }`.
- Agregar un middleware `TenantResolutionMiddleware` que resuelva `CompanyId` desde:
  1. El claim `company_id` del JWT (para usuarios del panel web y app móvil).
  2. El header `X-API-Key` (para integraciones externas hacia `/api/v1/public/...`).
- En operaciones de `SuperAdmin` y en `FiscalOutboxWorker`, consultar mediante `.IgnoreQueryFilters()` de forma explícita y controlada, siempre filtrando por `CompanyId` cuando corresponda a un tenant puntual.

---

## 3. Diseño de Endpoints REST

Todas las rutas mantienen el prefijo `/api/v1/`. Los endpoints existentes (`CashFlowController`, `MasterControllers`, `QuotesController`, `ReportsController`, `SyncController`) siguen funcionando sin romper el cliente móvil actual.

### 3.1 Autenticación, Multiempresa y Bootstrap

| Método | Ruta | Quién accede | Propósito |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Público | Autentica al usuario; si pertenece a 1 empresa devuelve JWT directo, si pertenece a varias devuelve la lista de empresas disponibles + JWT de la empresa por defecto. |
| `POST` | `/api/v1/auth/switch-company` | Autenticado | Recibe `{ companyId }` y emite un nuevo par Access/Refresh Token para la empresa seleccionada sin pedir contraseña nuevamente. |
| `GET` | `/api/v1/tenant/bootstrap` | Autenticado | Endpoint de arranque del Panel Único: devuelve empresa activa, rol, módulos habilitados, etiquetas del rubro, estado de conexión SUNAT y alertas activas. |
| `POST` | `/api/v1/onboarding/lookup-ruc/{ruc}` | Autenticado / Registro | Consulta RUC en proveedor externo (`APIS_NET_PE` / `DECOLECTA` / `FACTILIZA`) para autocompletar paso 1 del onboarding. |
| `POST` | `/api/v1/onboarding/register-company` | Público / SuperAdmin | Onboarding en 3 pasos: crea `Company`, `BusinessProfile`, `CompanyMembership` (`Admin`), series iniciales (`F001`, `B001`, `FC01`, `BC01`), cuentas base (*Efectivo, Yape/Plin, Banco*) y activa los módulos del rubro elegido en modo `BETA`. |

#### Ejemplo de respuesta `GET /api/v1/tenant/bootstrap`

```json
{
  "company": {
    "id": "b1f2c3d4-...",
    "tradeName": "Clínica San Lucas S.A.C.",
    "ruc": "20601234567",
    "industryCode": "SALUD",
    "sunatEnvironment": "PRODUCCION",
    "sunatStatus": "CONECTADO",
    "certificateExpiresInDays": 24
  },
  "user": {
    "id": "u9a8b7c6-...",
    "fullName": "María Torres",
    "role": "Admin",
    "isSuperAdmin": false,
    "availableCompaniesCount": 3
  },
  "enabledModules": [
    "CORE_BILLING",
    "CORE_CASHFLOW",
    "CORE_PAYMENT_LINKS",
    "HEALTH_PATIENTS"
  ],
  "labels": {
    "clientSingular": "Paciente",
    "clientPlural": "Pacientes",
    "itemSingular": "Atención / Servicio",
    "primaryAction": "Emitir y Cobrar"
  },
  "defaults": {
    "taxAffectation": "GRAVADO",
    "currencyIso": "PEN",
    "boletaSeries": "B001",
    "facturaSeries": "F001"
  },
  "alerts": [
    {
      "type": "PFX_EXPIRING_30D",
      "severity": "WARNING",
      "message": "Tu certificado digital vence en 24 días. Renuévalo para evitar interrupciones."
    }
  ]
}
```

### 3.2 Configuración Fiscal SUNAT y Operación de Comprobantes

| Método | Ruta | Propósito |
| :--- | :--- | :--- |
| `GET` / `PUT` | `/api/v1/fiscal/config` | Consulta estado (sin exponer secretos) o guarda usuario SOL secundario, ambiente (`BETA`/`PRODUCCION`) y ubigeo. |
| `POST` | `/api/v1/fiscal/certificate` | Sube archivo `.pfx` + contraseña (`multipart/form-data`), valida vigencia, extrae titular/fecha de vencimiento y lo guarda cifrado. |
| `POST` | `/api/v1/fiscal/test-connection` | Ejecuta prueba real contra SUNAT/OSE en vivo y devuelve diagnóstico legible (*"Conexión exitosa"*, *"Clave SOL incorrecta"*, *"Certificado vencido"*). |
| `POST` | `/api/v1/receipts/emit` | Flujo unificado **"Emitir y Cobrar"** con header `Idempotency-Key`. Crea comprobante, registra ingreso en caja si es contado, encola en `FiscalOutboxMessages` y responde en <300 ms. |
| `POST` | `/api/v1/receipts/{id}/retry-sunat` | Permite corregir datos observados y reencolar un comprobante en estado `Requiere revisión`. |
| `GET` | `/api/v1/receipts/{id}/files/{type}` | Genera URL firmada temporal para descargar `pdf-a4`, `pdf-ticket`, `xml` o `cdr`. |
| `POST` | `/api/v1/receipts/{id}/deliver` | Envía el comprobante (PDF + XML) por correo electrónico o genera enlace directo de envío por WhatsApp. |
| `POST` | `/api/v1/receipts/batch-import` | Carga masiva por Excel/CSV (pensiones escolares, liquidaciones médicas o facturación recurrente) con validación previa y emisión asíncrona en lote. |
| `POST` | `/api/v1/fiscal/daily-summaries` | Genera y envía Resumen Diario de Boletas (`RC`) para una fecha específica. |
| `POST` | `/api/v1/fiscal/void-communications` | Genera y envía Comunicación de Baja (`RA`) para facturas anuladas dentro del plazo SUNAT. |

### 3.3 Cobros Automáticos (Links de Pago)

| Método | Ruta | Propósito |
| :--- | :--- | :--- |
| `POST` | `/api/v1/payment-links` | Crea un link de cobro compartible por WhatsApp vinculado a una venta o cuota pendiente. |
| `GET` | `/api/v1/public/pay/{code}` | Página pública de pago para el cliente final (muestra empresa, monto y medios habilitados). |
| `POST` | `/api/v1/webhooks/payments/{provider}` | Webhook receptor de pasarela (Culqi, Niubiz, Izipay). Al confirmar pago, registra el ingreso en caja, emite automáticamente la boleta/factura en SUNAT y envía el comprobante al cliente. |

### 3.4 API Pública Intermediaria (Plug & Play) e Integraciones

| Método | Ruta | Autenticación | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` / `DELETE` | `/api/v1/integrations/api-keys` | JWT (`Admin`) | Genera y revoca API Keys por empresa (la llave completa se muestra una sola vez). |
| `GET` / `POST` / `POST /test` | `/api/v1/integrations/webhooks` | JWT (`Admin`) | Configura URLs de webhook y prueba entregas firmadas con header `X-Signature-256`. |
| `POST` | `/api/v1/public/receipts/emit` | `X-API-Key` + `Idempotency-Key` | Emite boleta, factura o nota de crédito enviando un JSON simple; la plataforma resuelve correlativos, UBL 2.1, firma, SUNAT y PDF/QR. |
| `GET` | `/api/v1/public/receipts/{id}` | `X-API-Key` | Consulta estado SUNAT simplificado y URLs firmadas de PDF, XML y CDR. |

#### Ejemplo de JSON simple para integraciones externas (`POST /api/v1/public/receipts/emit`)

```json
{
  "documentType": "BOLETA",
  "series": "B001",
  "currency": "PEN",
  "client": {
    "documentType": "DNI",
    "documentNumber": "45871234",
    "name": "Carlos Mendoza"
  },
  "items": [
    {
      "description": "Consulta médica general",
      "unitCode": "ZZ",
      "quantity": 1,
      "unitPrice": 80.00,
      "taxAffectation": "GRAVADO"
    }
  ],
  "payment": {
    "condition": "CONTADO",
    "method": "YAPE_PLIN",
    "paidAmount": 80.00
  },
  "sendTo": {
    "email": "carlos@ejemplo.com",
    "whatsapp": "+51999888777"
  }
}
```

### 3.5 Panel SuperAdmin (Gestión de Plataforma)

| Método | Ruta | Propósito |
| :--- | :--- | :--- |
| `GET` / `POST` / `PATCH` | `/api/v1/admin/companies` | Lista todas las empresas, crea nuevas empresas, cambia plan/rubro o suspende/activa tenants. |
| `PUT` | `/api/v1/admin/companies/{id}/modules` | Activa o desactiva módulos específicos por empresa sin desplegar código. |
| `GET` | `/api/v1/admin/sunat-queue` | Monitor global de `FiscalOutboxMessages` con filtros por empresa y estado fallido, más acción de reintento masivo. |
| `GET` | `/api/v1/admin/certificates/expiring` | Lista empresas cuyos certificados `.pfx` vencen en los próximos 30 días. |

---

## 4. Estructura del Panel Administrativo Único (`web-admin/`)

El Panel Único se construye como una aplicación web **Next.js (App Router) + TypeScript + Tailwind CSS** dentro del mismo repositorio (`web-admin/`), consumiendo la API `.NET 8`.

### 4.1 Principios de UX y Diseño de Escritorio

- **UI dirigida por configuración**: al cargar la sesión, el layout consulta `GET /api/v1/tenant/bootstrap`. Las etiquetas (*Cliente* vs *Paciente* vs *Alumno*) y el bloque de *Herramientas del rubro* se renderizan dinámicamente desde ese contrato; no existen paneles duplicados por rubro.
- **Menú limpio y fijo (máximo 6 ítems operativos)**:
  1. **Inicio** (resumen del día, cobros recibidos, alertas SUNAT y vencimiento de `.pfx`).
  2. **Emitir y Cobrar** (pantalla principal unificada de 3 pasos: cliente → ítems → forma de pago → emitir y compartir por WhatsApp/Correo).
  3. **Comprobantes** (listado con semáforo humano: `Aceptado`, `Enviando`, `Requiere revisión` + descarga rápida de PDF/XML/CDR y emisión de Nota de Crédito/Baja).
  4. **Clientes / Pacientes / Alumnos** (etiqueta dinámica según rubro, con alta rápida por DNI/RUC).
  5. **Caja y Cobros** (sesión de caja, movimientos, cuentas por cobrar y Links de Pago por WhatsApp).
  6. **Herramientas del Rubro** (solo visible si la empresa tiene módulos sectoriales activos: *Presupuestos de Obra*, *Órdenes de Atención*, *Pensiones y Carga Masiva*, etc.).
  - *Configuración* (Series, Conexión SUNAT, Certificado `.pfx`, Usuarios, API Keys y Webhooks) se mantiene separada en el pie de la barra lateral para no recargar la operación diaria.
- **Selector de empresa y Modo SuperAdmin**: en la barra superior, los usuarios con varias empresas tienen un selector directo (`switch-company`). Si `isSuperAdmin === true`, aparece un conmutador limpio entre **Vista Plataforma (SuperAdmin)** y **Vista Empresa**.
- **Ergonomía de escritorio (sobria y rápida)**:
  - Escalado proporcional fluido (`clamp()` y layouts conscientes del contenedor) para adaptarse con naturalidad a monitores de distintos tamaños sin recortes ni espacios muertos.
  - Scroll interno en tablas y listados con encabezados fijos (*sticky headers*) y barras discretas, evitando scroll global incómodo.
  - Diseño limpio y sobrio sin tarjetas pesadas de colores saturados, sin bordes anidados redundantes y sin modales innecesarios.
  - Búsqueda en tablas en tiempo real, insensible a tildes y multitérmino, con resaltado directo del texto coincidente dentro de la misma tabla (sin modales flotantes de búsqueda).

### 4.2 Estructura de carpetas propuesta (`web-admin/src/`)

```text
web-admin/src/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   └── onboarding/page.tsx              # Wizard de 3 pasos (RUC → Rubro → SUNAT Beta)
│   ├── (panel)/
│   │   ├── layout.tsx                       # Shell único: Sidebar dinámica + Topbar con selector de empresa
│   │   ├── inicio/page.tsx                  # Dashboard diario + alertas .pfx y SUNAT
│   │   ├── emitir/page.tsx                  # Pantalla "Emitir y Cobrar" en 3 campos
│   │   ├── comprobantes/page.tsx            # Tabla con semáforo humano, búsqueda inline y acciones
│   │   ├── clientes/page.tsx                # Directorio con etiqueta y campos extra del rubro
│   │   ├── caja/page.tsx                    # Sesiones de caja, movimientos y links de cobro WhatsApp
│   │   ├── rubro/
│   │   │   ├── obras/page.tsx               # Módulo CONSTRUCCION (cotizaciones y plantillas AST)
│   │   │   ├── salud/page.tsx               # Módulo SALUD (atenciones y liquidaciones)
│   │   │   └── educacion/page.tsx           # Módulo EDUCACION (alumnos, pensiones y carga Excel/CSV)
│   │   └── configuracion/
│   │       ├── sunat/page.tsx               # Certificado .pfx, SOL, Beta/Producción y "Probar conexión"
│   │       ├── series/page.tsx              # Series F001/B001/FC01/BC01
│   │       ├── usuarios/page.tsx            # Invitación y roles por empresa
│   │       └── integraciones/page.tsx       # API Keys, Webhooks y ejemplos JSON
│   └── (superadmin)/
│       └── admin/
│           ├── empresas/page.tsx            # Alta, rubros, módulos y suspensión de tenants
│           ├── cola-sunat/page.tsx          # Monitor global de FiscalOutboxMessages
│           └── certificados/page.tsx        # Alertas de .pfx por vencer
├── core/
│   ├── api/httpClient.ts                    # Interceptor JWT + refresh + switch-company
│   ├── bootstrap/useTenantBootstrap.ts      # Carga módulos, etiquetas y alertas
│   └── search/useInlineTableFilter.ts       # Filtrado multitérmino sin tildes + resaltado inline
└── components/
    ├── shell/Sidebar.tsx
    ├── shell/CompanySwitcher.tsx
    ├── billing/SunatStatusBadge.tsx         # Semáforo humano + tooltip con error traducido
    └── table/DataTableSticky.tsx            # Tabla con scroll interno y sticky header
```

---

## 5. Hoja de Ruta de Implementación sobre `factura-p`

| Fase | Objetivo principal | Cambios concretos en el repositorio | Entregable verificable |
| :--- | :--- | :--- | :--- |
| **Fase 1: Base SaaS y Seguridad** | Habilitar multiempresa real N:M, onboarding simple y aislar archivos/datos. | Migración `Phase4MultiTenant`: `CompanyMembership`, `IndustryProfile`, `CompanyModule`, `SystemAlert`. Actualizar `AuthService.cs`, `HttpCurrentUser.cs`, `AppDbContext.cs`. Implementar `OnboardingController` y `TenantBootstrapController`. Cambiar `LocalFileStorageService` por storage privado con URLs firmadas. Limpiar SQLite al cerrar sesión en `frontend/store/useAuthStore.ts`. | Un usuario puede registrar una empresa en 3 pasos, cambiar entre 2 empresas sin re-loguearse y ver sus datos 100% aislados. |
| **Fase 2: Motor SUNAT Asíncrono** | Reemplazar `InternalDocumentProvider` por emisión real UBL 2.1 con Outbox y Worker. | Crear `CompanyFiscalConfig`, `FiscalOutboxMessage` y `SunatDailySummary`. Refactorizar `ReceiptsService.EmitAsync` para encolar en Outbox fuera de la llamada HTTP a SUNAT. Implementar `SunatUbl21Builder`, `XmlDsigSigner`, `SunatSoapClient` (Beta/Producción) y `FiscalOutboxWorker` (`BackgroundService`) con reintentos exponenciales, traductor de códigos de error SUNAT y job diario de alertas `.pfx` (30/15/7 días). | Emisión real de boletas, facturas, notas de crédito, Resumen Diario (`RC`) y Bajas (`RA`) en SUNAT Beta con XML y CDR almacenados. |
| **Fase 3: Panel Administrativo Único (`web-admin/`)** | Construir el panel web único dirigido por `bootstrap` para operación diaria y SuperAdmin. | Crear proyecto `web-admin/` en Next.js + Tailwind. Implementar Shell único con selector de empresa, Onboarding 3 pasos, pantalla **Emitir y Cobrar**, tabla de **Comprobantes** con semáforo humano y búsqueda inline, **Configuración SUNAT** con botón *Probar conexión*, y vistas **SuperAdmin**. | Flujo completo desde navegador: alta de empresa → prueba SUNAT → emisión y cobro en 3 campos → descarga/envío por WhatsApp. |
| **Fase 4: Intermediario Plug & Play, Cobros y Rubros** | Abrir API para terceros, automatizar cobros y activar rubros verticales. | Implementar `CompanyApiKeys`, `ApiKeyAuthHandler`, `/api/v1/public/receipts/emit`, `WebhookDispatcherWorker` con firma HMAC-SHA256, `PaymentLinks` + webhook de pasarela con auto-emisión, carga masiva Excel/CSV (`batch-import`), y activar los perfiles de **Construcción** (reusando `Quotes`), **Salud** y **Educación**. | Un sistema externo emite boletas enviando JSON simple con `X-API-Key`, y un cliente que paga un link por WhatsApp recibe su boleta automáticamente. |

---

## 6. Criterios de Validación antes de Producción

1. **Aislamiento multiempresa (pruebas de integración en `Quotes.Tests`)**: verificar que un JWT o `X-API-Key` de la Empresa A nunca pueda leer, emitir, anular ni descargar archivos de la Empresa B.
2. **Idempotencia y correlativos sin saltos**: simular 20 peticiones concurrentes a `POST /api/v1/receipts/emit` con la misma serie y comprobar correlativos continuos sin duplicados ni bloqueos cuando SUNAT responde lento o devuelve HTTP 500.
3. **Homologación SUNAT Beta**: validar generación UBL 2.1, firma XMLDSig y recepción de CDR aceptado para Factura gravada, Boleta gravada, Boleta inafecta (Educación), Nota de Crédito y Resumen Diario antes de habilitar el cambio a `PRODUCCION`.
