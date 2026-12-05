# PLAN MASTER 2.0 — EVOLUCIÓN NO-DESTRUCTIVA DE `factura-p` (ETAPAS 10 A 13)

> **Propósito:** Corregir las brechas reales detectadas tras el cierre de las Etapas 0–9 (commit `42fe91e`): separación clara del acceso por empresa, cierre de sesión real, persistencia de sesión al recargar, layout independiente para SuperAdmin, catálogo ampliado de rubros reales del Perú (CIIU Rev. 4) y menú 100% guiado por `bootstrap`, **sin romper ninguna de las 92 pruebas del backend, 28 pruebas del frontend móvil ni las rutas ya construidas en `web-admin`**.

---

## REGLAS OBLIGATORIAS DE EJECUCIÓN (ANTI-REGRESIÓN Y CERO INVENTOS)

1. **REGLA DE ORO — CERO ROMPIMIENTO (BACKWARD COMPATIBILITY):**
   - **NO** elimines ni renombres endpoints existentes de `/api/v1/*`.
   - **NO** elimines ni modifiques valores existentes del enum `IndustryCode` (`CONSTRUCCION`, `SALUD`, `EDUCACION`, `COMERCIO`, `SERVICIOS`); solo amplía de forma aditiva.
   - **NO** rompas ninguna de las 92 pruebas actuales de `Quotes.Tests` ni las 28 pruebas de `frontend/`.
   - **NO** rompas las rutas existentes de `web-admin/` (`/inicio`, `/emitir`, `/comprobantes`, etc.): si introduces rutas con slug `/e/[slug]/...`, mantén redirección limpia desde las rutas anteriores.
2. **LEE ANTES DE EDITAR:**
   - Antes de iniciar cada etapa, lee `ESTADO_EJECUCION.md`, la sección exacta de la etapa en este documento y los archivos reales del repo que vas a tocar.
3. **CERO INVENTOS:**
   - Implementa únicamente lo listado en la etapa actual. Prohibido agregar librerías innecesarias, refactors cosméticos fuera de alcance o `// TODO`.
4. **EJECUCIÓN CONTINUA CON COMPUERTA DE CERO ERRORES:**
   - Al terminar una etapa con **0 errores** en todos sus comandos de verificación, actualiza `ESTADO_EJECUCION.md` (agregando las Etapas 10–13 al checklist) y continúa automáticamente con la siguiente etapa sin pedir confirmación.
   - Si un error persiste tras **3 intentos reales**, o falta un dato externo que no existe en el repo, **DETENTE** y reporta el archivo y error exacto sin marcar la etapa como `[x]`.

---

## ETAPA 10 — Acceso Separado por Empresa, Cerrar Sesión Real y Layout SuperAdmin Independiente

**Problema real que corrige:**
- Hoy `web-admin` no tiene botón de **Cerrar sesión** (`logout`), todas las empresas se ven idénticas bajo las mismas URLs planas (`/inicio`), no hay selector previo de empresa tras el login cuando un usuario pertenece a varias empresas, el bloque `Plataforma` (SuperAdmin) aparece mezclado dentro del menú operativo de una empresa, y recargar la página (`F5`) puede perder el estado de sesión en memoria.

**Qué SÍ hacer:**

### 1. Backend (`Quotes.Application`, `Quotes.Api`)
- Revisar `TenantBootstrapController.cs` / servicio de bootstrap y confirmar que `GET /api/v1/tenant/bootstrap` incluya en `company`: `id`, `name`, `slug`, `ruc`, `industryCode`, `brandPrimaryHex`, `logoUrl`, `sunatEnvironment`, y en `labels`: `clientSingular`, `clientPlural`, `itemSingular`, `primaryAction`, `verticalMenuTitle`.
- Verificar que `POST /api/v1/auth/logout` revoque correctamente el refresh token sin romper los tests existentes.

### 2. Panel Web (`web-admin/`)
- **Persistencia segura de sesión tras `F5`:** en `web-admin/src/core/api/httpClient.ts`, asegurar que al recargar la página el cliente pueda restaurar sesión limpiamente mediante el `refresh` token (sin almacenar contraseñas y limpiando todo en `logout()`).
- **Botón real de "Cerrar sesión":** agregar control visible de **Cerrar sesión** en `PanelLayout` / barra superior que llame a `POST /api/v1/auth/logout`, borre estado local y redirija a `/login`.
- **Selector de empresa al iniciar sesión (`/empresas`):**
  - Crear `web-admin/src/app/(auth)/empresas/page.tsx`.
  - En `login/page.tsx`: si el usuario autenticado tiene **1 sola empresa**, entrar directo a `/e/[slug]/inicio`; si tiene **2 o más empresas**, redirigir a `/empresas` para que elija con cuál empresa va a trabajar (mostrando nombre, RUC, rubro y rol en cada tarjeta limpia, más acceso directo a `/admin/empresas` si `isSuperAdmin === true`).
- **Espacio visual separado por empresa (`/e/[slug]/...`):**
  - Crear rutas con slug `web-admin/src/app/(panel)/e/[slug]/...` (reutilizando exactamente los mismos componentes de página ya existentes en `(panel)/` para no duplicar lógica).
  - En `app/(panel)/layout.tsx`: validar que el `[slug]` coincida con la empresa activa (o disparar `switchCompany` automáticamente si el usuario tiene membresía en ese slug), mostrar el **nombre, RUC, rubro y acento de marca (`brandPrimaryHex`)** de esa empresa en la cabecera.
  - Mantener redirecciones limpias desde `/inicio`, `/emitir`, `/comprobantes`, `/clientes`, `/caja`, `/rubro`, `/configuracion/*` hacia `/e/[slug-activo]/...` para no romper ningún enlace previo.
- **Layout independiente para SuperAdmin (`/admin/...`):**
  - Mover el grupo `/admin/*` a un layout propio (`web-admin/src/app/(superadmin)/admin/layout.tsx`) con su propia barra lateral exclusiva de plataforma (`Empresas`, `Cola SUNAT`, `Certificados .pfx`, más botón "Ir a mis empresas" y "Cerrar sesión").
  - Retirar el bloque `Plataforma` del `Sidebar.tsx` operativo de empresa (dejar únicamente el enlace discreto en `CompanySwitcher.tsx` cuando `isSuperAdmin === true`).

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln && dotnet test backend/QuotesSystem.sln` → 0 errores.
- `cd web-admin && npx tsc --noEmit && npm run lint && npm run build` → 0 errores.

---

## ETAPA 11 — Catálogo Real de Rubros del Perú (CIIU Rev. 4 + 10 Perfiles Operativos)

**Contexto técnico (Perú — INEI / SUNAT):**
En Perú la clasificación oficial CIIU Rev. 4 agrupa las actividades en 21 secciones, concentrándose más del 90% de las MYPES y empresas formales en Comercio, Servicios, Alimentos/Restaurantes, Manufactura, Transporte, Construcción, Salud, Educación, Seguridad y Deporte. Hoy `IndustryCode` está limitado a 5 valores rígidos.

**Qué SÍ hacer:**

### 1. Dominio y Base de Datos (`Quotes.Domain`, `Quotes.Infrastructure`)
- En `DomainEnums.cs`, **ampliar** `IndustryCode` (sin eliminar ni renombrar ninguno de los 5 existentes):
  - Existentes: `CONSTRUCCION`, `SALUD`, `EDUCACION`, `COMERCIO`, `SERVICIOS`.
  - Nuevos: `ALIMENTOS`, `DEPORTE`, `SEGURIDAD`, `TRANSPORTE`, `MANUFACTURA`.
- En `Company` (`AuthEntities.cs`) y/o `BusinessProfile` (`SettingsEntities.cs`), agregar campos opcionales:
  - `CiiuCode` (`string?`, máx. 10 chars, ej. `"5610"`, `"8010"`, `"9311"`).
  - `CiiuDescription` (`string?`, máx. 200 chars).
- Generar migración EF Core **`Phase8PeruIndustries`** (aditiva, 100% compatible con datos existentes).
- En `DevDataSeeder.cs` / sembrado de `IndustryProfiles`, asegurar los **10 perfiles completos** con etiquetas reales, módulos por defecto, series sugeridas, afectación IGV y `CustomFieldsSchemaJson`:

| `Code` | Nombre visible | Etiqueta cliente | Afectación IGV base | Módulo sectorial clave |
| :--- | :--- | :--- | :--- | :--- |
| `COMERCIO` | Comercio / Retail / Bodega | Cliente | `GRAVADO` | `RETAIL_POS` |
| `SERVICIOS` | Servicios Profesionales / Pymes | Cliente | `GRAVADO` | `SERVICES_BILLING` |
| `ALIMENTOS` | Alimentos, Restaurantes y Cafés | Comensal / Cliente | `GRAVADO` | `FOOD_ORDERS` |
| `SALUD` | Salud, Clínicas y Consultorios | Paciente | `GRAVADO` | `HEALTH_PATIENTS` |
| `EDUCACION` | Educación, Colegios y Academias | Alumno / Apoderado | `INAFECTO` | `EDUCATION_STUDENTS` |
| `CONSTRUCCION` | Construcción y Obras | Cliente / Obra | `GRAVADO` | `CONSTRUCTION_QUOTES` |
| `DEPORTE` | Deporte, Coliseos y Gimnasios | Socio / Cliente | `GRAVADO` | `SPORTS_BOOKINGS` |
| `SEGURIDAD` | Seguridad Privada y Vigilancia | Cliente / Contrato | `GRAVADO` | `SECURITY_CONTRACTS` |
| `TRANSPORTE` | Transporte, Carga y Encomiendas | Remitente / Cliente | `GRAVADO` | `TRANSPORT_DISPATCH` |
| `MANUFACTURA` | Manufactura, Textil y Talleres | Cliente / Pedido | `GRAVADO` | `MANUFACTURING_ORDERS` |

### 2. Endpoints de Catálogo Dinámico (`OnboardingController.cs`)
- Exponer `GET /api/v1/onboarding/industries` (público) que devuelva la lista activa desde `IndustryProfiles` (código, nombre, descripción, etiquetas, IGV por defecto y módulos que activa).
- Actualizar `POST /api/v1/onboarding/register-company` para aceptar opcionalmente `ciiuCode` y `ciiuDescription` y soportar cualquiera de los 10 `IndustryCode`.
- Actualizar `web-admin/src/app/(auth)/onboarding/page.tsx` para cargar la lista de rubros dinámicamente desde `GET /api/v1/onboarding/industries` (eliminando listas hardcodeadas) y mostrar el campo opcional de código CIIU Rev. 4.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln && dotnet test backend/QuotesSystem.sln` → 0 errores.
- `cd web-admin && npx tsc --noEmit && npm run lint && npm run build` → 0 errores.

---

## ETAPA 12 — Menú 100% Dinámico desde `bootstrap` + Vistas Operativas de los Nuevos Rubros

**Problema real que corrige:**
- Hoy `Sidebar.tsx` tiene `"Clientes"` fijo en texto y usa cajitas con letras (`IN`, `EM`, `CO`...) en lugar de íconos SVG limpios, y `rubro/page.tsx` solo reconoce 3 módulos (`obras`, `salud`, `educacion`).

**Qué SÍ hacer (en `web-admin/`):**
1. **Sidebar 100% guiado por `bootstrap` (`Sidebar.tsx`):**
   - Recibir `labels` y `companySlug` desde `PanelLayout` (provenientes de `tenant/bootstrap`).
   - Mostrar dinámicamente `labels.clientPlural` (`Pacientes`, `Alumnos`, `Socios`, `Comensales`, `Clientes`) en el menú lateral y `labels.verticalMenuTitle` en el ítem de herramientas del rubro.
   - Reemplazar las iniciales de texto (`.nav-mark` con `"IN"`, `"EM"`...) por **íconos SVG inline sobrios de trazo fino (`1.75px`)** sin agregar librerías externas, manteniendo la paleta oficial (`#f5f4f0`, `#fffefa`, `#21483d`).
2. **Ampliar el mapa de herramientas en `rubro/page.tsx` y crear vistas livianas conectadas al Core real** (sin inventar endpoints nuevos; reutilizando `products`, `clients`, `receipts/emit`, `payment-links` y `cashflow` existentes):
   - `rubro/comercio/page.tsx` (`RETAIL_POS`): selector rápido de productos del catálogo + carrito simple + botón "Emitir boleta rápida".
   - `rubro/alimentos/page.tsx` (`FOOD_ORDERS`): registro rápido de pedido (mesa/llevar/delivery) usando productos del catálogo + emisión directa.
   - `rubro/deporte/page.tsx` (`SPORTS_BOOKINGS`): listado de socios (`clients` con `CustomFieldsJson`) + cobro rápido de reserva/membresía o generación de link WhatsApp.
   - `rubro/seguridad/page.tsx` (`SECURITY_CONTRACTS`) y `rubro/transporte/page.tsx` (`TRANSPORT_DISPATCH`): emisión rápida de facturas de servicio/flete con campo de referencia de contrato/guía y opción de cobro o link de pago.
   - Mantener intactas las vistas ya existentes: `rubro/obras`, `rubro/salud` y `rubro/educacion`.
3. **Conservar todas las reglas de diseño de escritorio:** escalado fluido con `clamp()`, scroll interno en tablas con encabezados fijos y búsqueda inline multitérmino sin tildes con resaltado `.search-highlight`.

**Verificación obligatoria:**
- `cd web-admin && npx tsc --noEmit && npm run lint && npm run build` → 0 errores.

---

## ETAPA 13 — Limpieza de `.env.example`, Pruebas de No-Regresión y Cierre 2.0

**Qué SÍ hacer:**
1. **Completar documentación de variables vacías (sin secretos):**
   - En `backend/.env.example`: agregar las variables vacías faltantes que el backend ya lee (`SMTP_HOST=`, `SMTP_PORT=`, `SMTP_USER=`, `SMTP_PASSWORD=`, `SMTP_FROM=`, `SMTP_USE_SSL=true`, `PUBLIC_BASE_URL=`).
   - Crear `web-admin/.env.example` documentando `NEXT_PUBLIC_API_BASE_URL=http://localhost:5151/api/v1`.
2. **Pruebas nuevas en `Quotes.Tests`:**
   - Prueba de onboarding y `tenant/bootstrap` para los rubros nuevos (`COMERCIO`, `ALIMENTOS`, `DEPORTE`, `SEGURIDAD`, `TRANSPORTE`) comprobando que devuelven `slug`, `brandPrimaryHex`, `labels` dinámicos y módulos correctos.
   - Prueba de aislamiento multiempresa entre una empresa de `SALUD` y una de `DEPORTE` (ninguna accede a clientes, comprobantes ni archivos de la otra).
   - Prueba de `logout` revocando el refresh token y rechazando su reutilización.
3. **Compuerta final integral:**
   - Verificar que no haya migraciones EF Core pendientes.
   - Ejecutar todas las suites de compilación y pruebas.
   - Actualizar `ESTADO_EJECUCION.md` marcando las Etapas 10, 11, 12 y 13 como `[x]` con resumen de archivos y salidas reales.

**Verificación obligatoria:**
- `dotnet build backend/QuotesSystem.sln && dotnet test backend/QuotesSystem.sln` → 0 errores (todas las pruebas previas + nuevas en verde).
- `cd web-admin && npx tsc --noEmit && npm run lint && npm run build` → 0 errores.
- `cd frontend && npm test -- --watchAll=false` → 0 errores (28/28 en verde).

---

## PROMPT DE ARRANQUE PARA TU AGENTE DE IA

Copia y pega esto en tu agente cuando guardes este archivo en `docs/PLAN_MASTER_2_0.md`:

```text
Lee completo `docs/PLAN_MASTER_2_0.md` y `ESTADO_EJECUCION.md`. Ejecuta las Etapas 10, 11, 12 y 13 en orden secuencial sin detenerte entre etapas siempre que cada etapa termine con 0 errores. Respeta estrictamente la regla de CERO ROMPIMIENTO (las 92 pruebas actuales del backend y 28 del frontend deben seguir pasando en todo momento), no inventes nada fuera del alcance de cada etapa, lee los archivos reales antes de editarlos y actualiza `ESTADO_EJECUCION.md` al cerrar cada etapa. Empieza ahora con la ETAPA 10.
```
