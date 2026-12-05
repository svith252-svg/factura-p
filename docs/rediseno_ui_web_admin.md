# ESPECIFICACIÓN Y PROMPT DE REDISEÑO UI — `web-admin` (`factura-p`)

> **Cómo usar este archivo:** Guárdalo en `docs/REDISENO_UI_WEB_ADMIN.md` (después de que tu agente termine el Plan Master 2.0) y pégale el prompt de arranque del final. Este documento redefine únicamente la interfaz gráfica de `web-admin/` (modo oscuro por defecto + modo claro, shell con selector de empresa en el sidebar, checklist "Primeros pasos", submenús colapsables, skeletons y estados vacíos) **sin romper ningún endpoint, hook, tipo ni prueba existente**.

---

## REGLAS ESTRICTAS PARA EL AGENTE DE IA

1. **ALCANCE EXCLUSIVO EN `web-admin/`:**
   - **NO** modifiques ningún archivo de `backend/` ni de `frontend/` (app móvil).
   - **NO** cambies contratos API, URLs de backend ni lógica de negocio; conserva intactos todos los `apiRequest`, `contracts.ts`, `httpClient.ts`, `useTenantBootstrap.ts` y `useInlineTableFilter.ts`.
   - **NO** agregues librerías pesadas de UI ni dependencias innecesarias; usa CSS moderno + Tailwind ya instalado + íconos SVG inline de trazo fino (`strokeWidth="1.75"`).
2. **NO COPIAR MARCAS DE TERCEROS:**
   - Usa únicamente la marca del proyecto (**Factura-P** / nombre de la empresa activa desde `bootstrap`). Prohibido incluir enlaces a apps externas, videos inexistentes o secciones que no tengan respaldo real en tu backend (no inventes módulos de "Compras", "SIRE" ni "Planes/Facturación SaaS" si no existen endpoints reales).
3. **LEE ANTES DE EDITAR:**
   - Inspecciona primero `web-admin/src/app/globals.css`, `web-admin/src/components/shell/Sidebar.tsx`, `web-admin/src/app/(panel)/layout.tsx` y cada página que vayas a actualizar.
4. **COMPUERTA DE CERO ERRORES:**
   - Al terminar cada sub-etapa, ejecuta `cd web-admin && npx tsc --noEmit && npm run lint && npm run build`. No cierres ni avances si hay cualquier error o advertencia bloqueante.

---

## 1. SISTEMA DE DISEÑO (MODO OSCURO POR DEFECTO + MODO CLARO)

Implementar tokens CSS en `web-admin/src/app/globals.css` con soporte para `[data-theme="dark"]` (por defecto) y `[data-theme="light"]`, persistiendo la preferencia en `localStorage` (`facturap_theme`) con `try/catch`.

### Paleta de tokens obligatorios

| Token CSS | Modo Oscuro (Default) | Modo Claro | Uso |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0d1821` | `#f5f7fa` | Fondo principal del área de trabajo |
| `--bg-sidebar` | `#0a131b` | `#ffffff` | Barra lateral fija izquierda |
| `--bg-surface` | `#12212d` | `#ffffff` | Contenedores, tablas, tarjetas limpias |
| `--bg-surface-hover` | `#182b3a` | `#f1f5f9` | Hover de filas y botones secundarios |
| `--bg-input` | `#0f1d28` | `#ffffff` | Inputs, selects y buscadores inline |
| `--border-subtle` | `#1e3242` | `#e2e8f0` | Bordes hairline (1px) sin doble borde |
| `--text-primary` | `#ecf3f8` | `#0f172a` | Títulos, valores numéricos y texto principal |
| `--text-secondary` | `#8ba1b2` | `#475569` | Descripciones, subtítulos y headers de tabla |
| `--accent` | `#5cb8f5` | `#0f4c81` | Botón primario, foco y enlaces clave |
| `--accent-text` | `#071a26` | `#ffffff` | Texto sobre botón primario |
| `--accent-soft` | `#163e57` | `#e6f2fb` | Fondo del ítem activo en el sidebar |
| `--status-ok` | `#34d399` | `#15803d` | Estado SUNAT `Aceptado` |
| `--status-warn` | `#fbbf24` | `#b45309` | Estado SUNAT `Enviando` / alerta `.pfx` |
| `--status-err` | `#f87171` | `#b91c1c` | Estado SUNAT `Requiere revisión` |
| `--highlight-bg` | `#fde047` (texto `#0f172a`) | `#fef08a` (texto `#0f172a`) | Resaltado inline `.search-highlight` |

### Ergonomía de escritorio (obligatoria)
- **Tipografía:** `Inter`, sans-serif limpia en toda la consola (retirar Georgia serif del panel operativo para una lectura más técnica y compacta).
- **Escalado proporcional fluido:** usar `clamp()` en tamaños de fuente, ancho del sidebar (`clamp(224px, 16vw, 256px)`), altura del topbar (`54px`) y padding de páginas (`clamp(16px, 1.8vw, 28px)`).
- **Scroll interno en tablas:** todas las tablas operativas viven dentro de `.table-scroll` con `overflow: auto`, `thead th` con `position: sticky; top: 0` y scrollbar delgada (`6px`), evitando scroll global desordenado.
- **Sin ruido visual:** sin tarjetas de colores saturados, sin bordes anidados redundantes y sin modales flotantes de búsqueda (mantener búsqueda inline multitérmino sin tildes con resaltado directo).

---

## 2. ESTRUCTURA DEL SHELL (`Sidebar` + `Topbar`)

### 2.1 Sidebar izquierdo (3 zonas fijas)
1. **Cabecera del Sidebar — Selector de Empresa:**
   - Reemplazar el logo estático por un **botón desplegable de empresa activa**: muestra inicial/logo en cuadro redondeado (`32x32`), nombre comercial en negrita (o `"Sin empresa"`), RUC debajo y flechas `↕`.
   - Al hacer clic, despliega la lista de empresas del usuario (`user.companies`) para cambiar con `switchCompany` + acceso directo `"+ Nueva empresa"` (`/onboarding`) y `"Ver todas"` (`/empresas`).
2. **Zona central (scroll interno discreto) — Menú agrupado con submenús colapsables:**
   - **Sin etiqueta superior (Operación inmediata):**
     - `Inicio` (`/e/[slug]/inicio`)
     - `Primeros pasos` (`/e/[slug]/primeros-pasos`) — visible con badge `X/4` mientras falten pasos por completar
     - `Emitir / POS` (`/e/[slug]/emitir`)
     - `Cajas y Cobros` (`/e/[slug]/caja`)
   - **Sección `VENTAS`:**
     - `Documentos` (desplegable con línea vertical guía a la izquierda):
       - *Boletas / Facturas* (`/e/[slug]/comprobantes`)
       - *Emisión masiva* (`/e/[slug]/comprobantes?tab=masiva`)
       - *Notas de crédito* (`/e/[slug]/comprobantes?tab=nc`)
       - *Resúmenes y bajas* (`/e/[slug]/comprobantes?tab=sunat`)
     - `{labels.verticalMenuTitle}` (ej. *Cotizaciones*, *Órdenes de Atención*, *Pensiones*, *POS Rápido* — ruta `/e/[slug]/rubro`, visible solo si hay módulo sectorial activo)
     - `{labels.clientPlural}` (dinámico desde `bootstrap`: *Clientes*, *Pacientes*, *Alumnos*, *Socios* — ruta `/e/[slug]/clientes`)
   - **Sección `CONFIGURACIÓN`:**
     - `Empresa y SUNAT` (`/e/[slug]/configuracion/sunat`)
     - `Series` (`/e/[slug]/configuracion/series`)
     - `Usuarios y roles` (`/e/[slug]/configuracion/usuarios`)
     - `Desarrolladores` (desplegable):
       - *API keys* (`/e/[slug]/configuracion/integraciones?tab=keys`)
       - *Webhooks* (`/e/[slug]/configuracion/integraciones?tab=webhooks`)
3. **Pie fijo del Sidebar — Perfil y Cerrar sesión:**
   - Avatar circular con inicial, nombre completo, correo en texto secundario, botón discreto de **Cerrar sesión** (`logout`) y texto pequeño `Factura-P Console`.

### 2.2 Topbar horizontal (`54px`)
- **Izquierda (en móvil/tablet):** botón hamburguesa para abrir el sidebar como drawer.
- **Derecha (acciones globales limpias en una sola línea):**
  - Pastilla `Primeros pasos X/4` (enlace a `/e/[slug]/primeros-pasos`, oculta al llegar a `4/4`).
  - Botón cuadrado acento `+` (acceso directo en 1 clic a `Emitir / POS`).
  - Pastilla de ambiente SUNAT (`Beta` en ámbar suave / `Producción` en esmeralda suave).
  - Enlace `Documentación API` (lleva a `/e/[slug]/configuracion/integraciones`).
  - Si `user.isSuperAdmin === true`: botón discreto `SuperAdmin` hacia `/admin/empresas`.
  - Botón de conmutador **Sol / Luna** (cambia entre tema oscuro y claro al instante).

---

## 3. PANTALLAS REDISEÑADAS (CONECTADAS A TUS ENDPOINTS REALES)

1. **Inicio (`/e/[slug]/inicio`):**
   - Saludo limpio: `Hola, {user.fullName}`.
   - Si falta completar SUNAT o la empresa está en Beta, mostrar una tarjeta horizontal compacta con flecha `→` hacia `Primeros pasos` o `Configuración SUNAT`.
   - Tira de 4 KPIs con borde hairline (sin fondos saturados): *Ventas del día*, *Cobros en caja*, *Aceptados SUNAT* y *Vigencia `.pfx`*.
   - Tabla de últimos comprobantes con scroll interno y encabezados fijos.
2. **Primeros pasos (`/e/[slug]/primeros-pasos`):**
   - Encabezado con contador `X / 4` y una sola tarjeta contenedora con 4 filas numeradas (`1` a `4`) separadas por líneas sutiles:
     1. **Registra tu empresa (RUC y rubro)** — completado si existe empresa activa.
     2. **Configura firma y conexión SUNAT (`.pfx` + SOL)** — botón `Ir →` a `configuracion/sunat`.
     3. **Verifica tus series y cuentas de cobro** — botón `Ir →` a `configuracion/series`.
     4. **Conecta tu sistema por API (Opcional)** — botón `Configurar →` a `configuracion/integraciones`.
   - La fila del siguiente paso pendiente lleva un resaltado suave `--accent-soft` y botón primario azul.
3. **Emitir / Punto de venta (`/e/[slug]/emitir`):**
   - Layout de 2 columnas en escritorio (`1.6fr 1fr`):
     - **Columna izquierda:** selector rápido de tipo (`Boleta` / `Factura` / `Nota Crédito`), búsqueda/autocompletado de cliente por DNI/RUC, buscador rápido del catálogo de productos/servicios en cuadrícula limpia para agregar con 1 clic.
     - **Columna derecha (Resumen fijo):** lista de ítems seleccionados con cantidad/precio editable, desglose Op. Gravada/Inafecta + IGV + Total, selector de medio de pago (*Yape/Plin*, *Efectivo*, *Transferencia*, *Crédito*) y botón primario **Emitir y cobrar**.
4. **Cajas y Cobros (`/e/[slug]/caja`):**
   - Encabezado con subtítulo de entorno (`Entorno: Beta / Producción`), botón de refrescar (`r`) y botón primario `+ Nuevo link / cobro`.
   - Tabs tipo píldora en cápsula oscura: `Turnos`, `Cuentas`, `Links WhatsApp`, `Por cobrar`.
   - Tabla sticky con columnas claras y buscador inline.
5. **Documentos / Comprobantes (`/e/[slug]/comprobantes`):**
   - Sub-tabs sincronizados con el submenú del sidebar (`Boletas / Facturas`, `Emisión masiva`, `Notas de crédito`, `Resúmenes y bajas`).
   - Buscador inline multitérmino sin tildes con resaltado `.search-highlight` + filtro por semáforo humano (`Aceptado`, `Enviando`, `Requiere revisión`).
   - En *Emisión masiva*: tabs `Historial` e `Importar` (conectado a `POST /api/v1/receipts/batch-import`).
6. **Alta de Empresa (`/onboarding`):**
   - Mantener el wizard limpio agregando en el Paso 1 la pregunta visual de 2 tarjetas seleccionables:
     - **Para vender en mi negocio** (emisión desde consola web/móvil + herramientas del rubro).
     - **Para conectar mi sistema** (intermediario API REST en JSON + Webhooks).
   - Campos en grilla ordenada: `RUC` (con botón consultar/autocompletar), `Razón social`, `Dirección`, `Departamento / Provincia / Distrito` en 3 columnas, `Ubigeo` (6 dígitos) y selector dinámico de Rubro (`GET /api/v1/onboarding/industries`).
   - Caja de aviso informativa en ámbar suave explicando que puede probar inmediatamente en SUNAT Beta y subir su `.pfx` después.
7. **Skeletons y Estados Vacíos (en todas las vistas):**
   - Crear componentes reutilizables `TableSkeleton.tsx` y `EmptyState.tsx` (borde punteado sutil `1px dashed var(--border-subtle)`, ícono centrado, mensaje claro y botón primario de acción).

---

## 4. ETAPAS DE EJECUCIÓN DEL REDISEÑO

| Sub-etapa | Qué implementar | Verificación obligatoria |
| :--- | :--- | :--- |
| **UI-1: Tokens, Tema Oscuro/Claro y Primitivos** | Actualizar `globals.css` con tokens dark/light, crear `ThemeToggle.tsx`, `TableSkeleton.tsx`, `EmptyState.tsx` e íconos SVG inline reutilizables. | `cd web-admin && npx tsc --noEmit && npm run build` |
| **UI-2: Nuevo Shell (`Sidebar` + `Topbar`) y `Primeros pasos`** | Rediseñar `Sidebar.tsx` (selector de empresa arriba, submenús colapsables `Documentos` y `Desarrolladores`, perfil + logout abajo), actualizar `Topbar` (`Primeros pasos X/4`, botón `+`, `Documentación API`, tema sol/luna) y crear `/e/[slug]/primeros-pasos/page.tsx`. | `cd web-admin && npx tsc --noEmit && npm run lint && npm run build` |
| **UI-3: Pantallas Operativas y Onboarding** | Aplicar el nuevo diseño a `inicio`, `emitir` (layout 2 columnas), `comprobantes` (sub-tabs + emisión masiva), `caja` (tabs píldora + cuentas/links/por cobrar), `clientes`, `onboarding` (2 tarjetas de uso + grilla RUC/Ubigeo) y layout `/admin/*`. | `cd web-admin && npx tsc --noEmit && npm run lint && npm run build` |

---

## PROMPT DE ARRANQUE PARA TU AGENTE DE IA

Copia y pega este prompt cuando el agente termine el Plan Master 2.0 y hayas guardado este archivo en `docs/REDISENO_UI_WEB_ADMIN.md`:

```text
Lee completo `docs/REDISENO_UI_WEB_ADMIN.md` y `ESTADO_EJECUCION.md`. Aplica el rediseño visual de `web-admin/` ejecutando las sub-etapas UI-1, UI-2 y UI-3 en orden secuencial sin detenerte entre ellas siempre que cada una cierre con 0 errores.

Reglas estrictas:
1. NO modifiques ningún archivo en `backend/` ni `frontend/`.
2. Conserva intactos todos los endpoints, hooks (`useTenantBootstrap`, `useInlineTableFilter`), llamadas en `httpClient.ts` y tipos en `contracts.ts`.
3. NO agregues módulos falsos ni enlaces a plataformas externas (usa solo la marca Factura-P y las funcionalidades reales del repo).
4. Ejecuta `cd web-admin && npx tsc --noEmit && npm run lint && npm run build` al cerrar cada sub-etapa hasta obtener 0 errores y registra el cierre de UI-1, UI-2 y UI-3 en `ESTADO_EJECUCION.md`.

Empieza ahora con UI-1.
```
