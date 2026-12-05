"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ApiError, apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type {
  ClientRecord,
  FinancialAccountRecord,
  PagedResult,
  PaymentLinkRecord,
  ProductRecord,
  ReceiptRecord,
  TenantBootstrap,
} from "@/core/api/contracts";
import {
  Field,
  formatMinor,
  PageHeader,
  PanelMessage,
  PanelSection,
} from "@/components/panel/PanelPrimitives";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";

type SectorPageConfig = {
  moduleCode: string;
  eyebrow: string;
  title: string;
  description: string;
  mode: "catalog" | "service";
  serviceDescription?: string;
  referenceLabel?: string;
  showOrderType?: boolean;
  showMembers?: boolean;
};

interface SectorData {
  bootstrap: TenantBootstrap;
  clients: ClientRecord[];
  accounts: FinancialAccountRecord[];
  products: ProductRecord[];
}

interface CartLine {
  productId: string | null;
  description: string;
  unit: string;
  quantity: number;
  unitPriceMinor: number;
  taxAffectation: ProductRecord["taxAffectation"];
}

function toMinor(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es");
}

function matchesSearch(values: Array<string | null | undefined>, query: string): boolean {
  const terms = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = normalizeSearch(values.filter(Boolean).join(" "));
  return terms.every((term) => haystack.includes(term));
}

function highlighted(value: string, query: string) {
  return matchesSearch([value], query) && query.trim()
    ? <mark className="search-highlight">{value}</mark>
    : value;
}

export function SectorOperationsPage({ config }: { config: SectorPageConfig }) {
  const load = useCallback(async () => {
    const bootstrap = await apiRequest<TenantBootstrap>("tenant/bootstrap");
    if (!bootstrap.enabledModules.includes(config.moduleCode)) {
      return { bootstrap, clients: [], accounts: [], products: [] } satisfies SectorData;
    }

    const [clientsResult, accounts, productsResult] = await Promise.all([
      apiRequest<PagedResult<ClientRecord>>("clients?page=1&pageSize=200"),
      apiRequest<FinancialAccountRecord[]>("cashflow/accounts"),
      config.mode === "catalog"
        ? apiRequest<PagedResult<ProductRecord>>("products?page=1&pageSize=200")
        : Promise.resolve({ items: [] as ProductRecord[] }),
    ]);
    return {
      bootstrap,
      clients: clientsResult.items,
      accounts: accounts.filter((account) => account.isActive),
      products: productsResult.items.filter((product) => product.isActive),
    } satisfies SectorData;
  }, [config.mode, config.moduleCode]);
  const { data, error, isLoading, reload } = useApiData(load);

  const [selectedClientId, setSelectedClientId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualDocumentType, setManualDocumentType] = useState("SIN_DOCUMENTO");
  const [manualDocumentNumber, setManualDocumentNumber] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [clientSearch, setClientSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [serviceDescription, setServiceDescription] = useState(config.serviceDescription ?? "");
  const [servicePrice, setServicePrice] = useState("");
  const [reference, setReference] = useState("");
  const [orderType, setOrderType] = useState("MESA");
  const [accountId, setAccountId] = useState("");
  const [documentType, setDocumentType] = useState<"BOLETA" | "FACTURA">("BOLETA");
  const [paymentMethod, setPaymentMethod] = useState("EFECTIVO");
  const [paymentProvider, setPaymentProvider] = useState("CULQI");
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" | "warning" } | null>(null);
  const [issuedReceipt, setIssuedReceipt] = useState<ReceiptRecord | null>(null);
  const [createdLink, setCreatedLink] = useState<PaymentLinkRecord | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const idempotencyPayloadRef = useRef<string | null>(null);

  const selectedClient = data?.clients.find((client) => client.id === selectedClientId);
  const currencyIso = data?.bootstrap.defaults.currencyIso ?? "PEN";
  const taxMode = data?.bootstrap.defaults.taxMode ?? "IMPUESTO_ANADIDO";
  const taxRateBps = data?.bootstrap.defaults.taxRateBps ?? 0;
  const defaultTaxAffectation = data?.bootstrap.defaults.defaultTaxAffectation;
  const serviceTaxAffectation =
    defaultTaxAffectation === "EXONERADO" || defaultTaxAffectation === "INAFECTO"
      ? defaultTaxAffectation
      : "GRAVADO";
  const selectedAccount = data?.accounts.find(
    (account) => account.id === accountId && account.currencyIso === currencyIso,
  );
  const filteredProducts = (data?.products ?? []).filter((product) =>
    matchesSearch([product.code, product.name], productSearch),
  );
  const productColumns: DataTableColumn<ProductRecord>[] = [
    { key: "code", header: "Código", cell: (product) => product.code ?? "—" },
    { key: "name", header: "Producto", cell: (product) => highlighted(product.name, productSearch) },
    { key: "price", header: "Precio", cell: (product) => formatMinor(product.salePriceMinor, currencyIso) },
    {
      key: "add",
      header: "Acción",
      cell: (product) => (
        <button className="button button-small button-secondary" onClick={() => addProduct(product)} type="button">
          Agregar
        </button>
      ),
    },
  ];

  const saleItems = useMemo<CartLine[]>(() => {
    if (config.mode === "catalog") return cart;
    if (!serviceDescription.trim() || toMinor(servicePrice) <= 0) return [];
    const details = [
      serviceDescription.trim(),
      config.showOrderType ? `Pedido: ${orderType.toLocaleLowerCase("es")}` : "",
      reference.trim() ? `${config.referenceLabel ?? "Referencia"}: ${reference.trim()}` : "",
    ].filter(Boolean);
    return [{
      productId: null,
      description: details.join(" · "),
      unit: "NIU",
      quantity: 1,
      unitPriceMinor: toMinor(servicePrice),
      taxAffectation: serviceTaxAffectation,
    }];
  }, [
    cart,
    config.mode,
    config.referenceLabel,
    config.showOrderType,
    serviceTaxAffectation,
    orderType,
    reference,
    serviceDescription,
    servicePrice,
  ]);

  const totalMinor = useMemo(() => {
    const subtotal = saleItems.reduce(
      (sum, line) => sum + line.quantity * line.unitPriceMinor,
      0,
    );
    if (taxMode !== "IMPUESTO_ANADIDO") return subtotal;
    const taxable = saleItems.reduce(
      (sum, line) => line.taxAffectation === "GRAVADO"
        ? sum + line.quantity * line.unitPriceMinor
        : sum,
      0,
    );
    return subtotal + Math.round((taxable * taxRateBps) / 10000);
  }, [saleItems, taxMode, taxRateBps]);

  const clientColumns: DataTableColumn<ClientRecord>[] = [
    {
      key: "name",
      header: data?.bootstrap.labels.clientSingular ?? "Cliente",
      cell: (client) => highlighted(client.name, clientSearch),
    },
    {
      key: "document",
      header: "Documento",
      cell: (client) => `${client.documentType.replaceAll("_", " ")} ${client.documentNumber ?? "—"}`,
    },
    { key: "contact", header: "Contacto", cell: (client) => client.phone ?? client.email ?? "—" },
    { key: "fields", header: "Datos del rubro", cell: (client) => client.customFieldsJson ?? "—" },
    {
      key: "select",
      header: "Acción",
      cell: (client) => (
        <button
          className="button button-small button-secondary"
          onClick={() => setSelectedClientId(client.id)}
          type="button"
        >
          {selectedClientId === client.id ? "Seleccionado" : "Elegir"}
        </button>
      ),
    },
  ];

  function addProduct(product: ProductRecord) {
    setCart((current) => {
      const existing = current.find((line) => line.productId === product.id);
      if (existing) {
        return current.map((line) =>
          line.productId === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...current, {
        productId: product.id,
        description: product.name,
        unit: product.unit,
        quantity: 1,
        unitPriceMinor: product.salePriceMinor,
        taxAffectation: product.taxAffectation,
      }];
    });
  }

  function updateQuantity(productId: string | null, quantity: number) {
    setCart((current) => current.map((line) =>
      line.productId === productId ? { ...line, quantity: Math.max(1, quantity) } : line,
    ));
  }

  function getCustomer() {
    return {
      id: selectedClient?.id ?? null,
      documentType: selectedClient?.documentType ?? manualDocumentType,
      documentNumber: selectedClient?.documentNumber ?? (manualDocumentNumber.trim() || null),
      name: selectedClient?.name ?? (manualName.trim() || "Cliente final"),
      address: selectedClient?.address ?? null,
    };
  }

  async function emitReceipt() {
    if (!data || !selectedAccount || saleItems.length === 0) {
      setNotice({ text: "Selecciona una cuenta y agrega al menos un producto o servicio.", tone: "error" });
      return;
    }
    const customer = getCustomer();
    if (documentType === "FACTURA" && customer.documentType !== "RUC") {
      setNotice({ text: "Para emitir factura, selecciona o registra un cliente con RUC.", tone: "error" });
      return;
    }

    setBusy(true);
    setNotice(null);
    setIssuedReceipt(null);
    setCreatedLink(null);
    try {
      let cashSessionId: string | null = null;
      if (selectedAccount.requiresCashSession) {
        const session = await apiRequest<{ id: string } | null>(
          `cashflow/sessions/active?financialAccountId=${encodeURIComponent(selectedAccount.id)}`,
        );
        if (!session) throw new Error("Abre una sesión de caja en la cuenta elegida antes de cobrar.");
        cashSessionId = session.id;
      }

      const body = {
        documentSeriesId: null,
        documentType,
        localReceiptCode: null,
        quoteId: null,
        clientId: customer.id,
        clientDocumentType: customer.documentType,
        clientDocumentNumber: customer.documentNumber,
        clientName: customer.name,
        clientAddress: customer.address,
        issuedAtUtc: null,
        dueDateUtc: null,
        currencyIso,
        taxMode,
        taxRateBps,
        paymentCondition: "CONTADO",
        allowOverInvoicingWithReason: false,
        overInvoicingReason: null,
        isDemo: false,
        items: saleItems.map((line) => ({
          productId: line.productId,
          quoteItemId: null,
          description: line.description,
          unit: line.unit,
          quantity: line.quantity,
          unitPriceMinor: line.unitPriceMinor,
          discountType: "NONE",
          discountBps: 0,
          discountFixedMinor: 0,
          taxAffectation: line.taxAffectation,
        })),
        payments: [{
          financialAccountId: selectedAccount.id,
          cashSessionId,
          paymentMethod,
          amountMinor: totalMinor,
          tenderedAmountMinor: totalMinor,
          referenceNumber: null,
        }],
      };
      const requestBody = JSON.stringify(body);
      if (idempotencyKeyRef.current && idempotencyPayloadRef.current !== requestBody) {
        throw new Error("La emisión anterior puede haberse procesado. Reintenta sin cambiar los datos para confirmar su resultado.");
      }
      idempotencyKeyRef.current ??= crypto.randomUUID();
      idempotencyPayloadRef.current ??= requestBody;
      const receipt = await apiRequest<ReceiptRecord>("receipts/emit", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKeyRef.current },
        body: requestBody,
      });
      idempotencyKeyRef.current = null;
      idempotencyPayloadRef.current = null;
      setIssuedReceipt(receipt);
      setNotice({ text: `Comprobante ${receipt.fullNumber ?? receipt.localReceiptCode} emitido.`, tone: "success" });
      setCart([]);
      reload();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        idempotencyKeyRef.current = null;
        idempotencyPayloadRef.current = null;
      }
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo emitir el comprobante.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function createPaymentLink() {
    if (!data || !selectedClient || !selectedAccount || saleItems.length === 0) {
      setNotice({ text: "Selecciona un cliente guardado, una cuenta y agrega un concepto para crear el link.", tone: "error" });
      return;
    }
    if (!selectedClient.phone && !selectedClient.email) {
      setNotice({ text: "El cliente necesita teléfono o correo para recibir el comprobante del pago.", tone: "error" });
      return;
    }
    if (documentType === "FACTURA" && selectedClient.documentType !== "RUC") {
      setNotice({ text: "Para crear un link de factura, el cliente debe tener RUC.", tone: "error" });
      return;
    }
    if (!/^https:\/\/.+/i.test(checkoutUrl.trim())) {
      setNotice({ text: "Ingresa la URL HTTPS de checkout configurada por el operador.", tone: "error" });
      return;
    }

    setBusy(true);
    setNotice(null);
    setIssuedReceipt(null);
    try {
      const link = await apiRequest<PaymentLinkRecord>("payment-links", {
        method: "POST",
        body: JSON.stringify({
          clientId: selectedClient.id,
          financialAccountId: selectedAccount.id,
          documentType,
          series: null,
          currencyIso,
          provider: paymentProvider,
          checkoutUrl: checkoutUrl.trim(),
          expiresAtUtc: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          items: saleItems.map((line) => ({
            description: line.description,
            unitCode: line.unit,
            quantity: line.quantity,
            unitPrice: line.unitPriceMinor / 100,
            taxAffectation: line.taxAffectation,
          })),
        }),
      });
      setCreatedLink(link);
      setNotice({ text: "Link creado. Comparte el checkout externo con el cliente.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo crear el link de pago.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function sharePaymentLink() {
    if (!createdLink) return;
    const url = new URL(createdLink.publicPath, window.location.origin).toString();
    const text = `Hola, aquí tienes el link de pago de ${formatMinor(createdLink.amountMinor, createdLink.currencyIso)}: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  if (isLoading && !data) return <p className="loading-inline" aria-live="polite">Cargando herramientas del rubro…</p>;
  if (error && !data) return <PanelMessage tone="error">{error.message}</PanelMessage>;
  if (!data) return null;
  if (!data.bootstrap.enabledModules.includes(config.moduleCode)) {
    return <PanelMessage tone="warning">Esta herramienta no está habilitada para la empresa activa.</PanelMessage>;
  }

  const matchingClients = data.clients.filter((client) =>
    matchesSearch([client.name, client.documentNumber, client.phone, client.email, client.customFieldsJson], clientSearch),
  );

  return (
    <div className="page-stack">
      <PageHeader eyebrow={config.eyebrow} title={config.title} description={config.description} />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}

      {config.showMembers && (
        <PanelSection title={`Directorio de ${data.bootstrap.labels.clientPlural.toLocaleLowerCase("es")}`} description="Busca socios y revisa sus datos del rubro.">
          <Field label={`Buscar ${data.bootstrap.labels.clientPlural.toLocaleLowerCase("es")}`}>
            <input
              onChange={(event) => setClientSearch(event.target.value)}
              placeholder="Escribe nombre, documento o dato personalizado"
              type="search"
              value={clientSearch}
            />
          </Field>
          <DataTableSticky
            rows={matchingClients}
            columns={clientColumns}
            getRowKey={(client) => client.id}
            label={`Directorio de ${data.bootstrap.labels.clientPlural}`}
          />
        </PanelSection>
      )}

      {config.mode === "catalog" && (
        <PanelSection title="Catálogo y pedido" description="Agrega productos activos al pedido; las cantidades se pueden ajustar en el carrito.">
          <div className="form-grid">
            <Field label="Buscar productos">
              <input onChange={(event) => setProductSearch(event.target.value)} type="search" value={productSearch} />
            </Field>
            <p className="field-hint">Filtra el catálogo y agrega los productos que componen la venta.</p>
            {config.showOrderType && (
              <>
                <Field label="Modalidad del pedido">
                  <select value={orderType} onChange={(event) => setOrderType(event.target.value)}>
                    <option value="MESA">Mesa</option>
                    <option value="LLEVAR">Para llevar</option>
                    <option value="DELIVERY">Delivery</option>
                  </select>
                </Field>
                {orderType === "MESA" && (
                  <Field label="Mesa / referencia del pedido">
                    <input maxLength={100} onChange={(event) => setReference(event.target.value)} value={reference} />
                  </Field>
                )}
              </>
            )}
          </div>
          <DataTableSticky
            rows={filteredProducts}
            columns={productColumns}
            getRowKey={(product) => product.id}
            label="Productos activos del catálogo"
          />
          <DataTableSticky
            rows={cart}
            columns={[
              { key: "description", header: "Producto", cell: (line) => line.description },
              {
                key: "quantity",
                header: "Cantidad",
                cell: (line) => (
                  <input
                    aria-label={`Cantidad de ${line.description}`}
                    min="1"
                    onChange={(event) => updateQuantity(line.productId, Number(event.target.value))}
                    type="number"
                    value={line.quantity}
                  />
                ),
              },
              { key: "lineTotal", header: "Importe", cell: (line) => formatMinor(line.quantity * line.unitPriceMinor, currencyIso) },
              {
                key: "remove",
                header: "Acción",
                cell: (line) => (
                  <button className="button button-small button-secondary" onClick={() => setCart((items) => items.filter((item) => item.productId !== line.productId))} type="button">
                    Quitar
                  </button>
                ),
              },
            ]}
            getRowKey={(line) => line.productId ?? line.description}
            label="Carrito de productos"
          />
        </PanelSection>
      )}

      {config.mode === "service" && (
        <PanelSection title="Detalle del servicio" description="Registra el concepto y el importe para emitir o crear un link de cobro.">
          <div className="form-grid">
            <Field label={data.bootstrap.labels.itemSingular}>
              <input maxLength={300} onChange={(event) => setServiceDescription(event.target.value)} required value={serviceDescription} />
            </Field>
            <Field label={`Importe (${currencyIso})`}>
              <input inputMode="decimal" min="0.01" onChange={(event) => setServicePrice(event.target.value)} required step="0.01" type="number" value={servicePrice} />
            </Field>
            {config.referenceLabel && (
              <Field label={config.referenceLabel}>
                <input maxLength={120} onChange={(event) => setReference(event.target.value)} value={reference} />
              </Field>
            )}
          </div>
        </PanelSection>
      )}

      <PanelSection title="Cliente y cobro" description="Selecciona un cliente del directorio o completa sus datos para la emisión.">
        <div className="form-grid">
          <Field label={`${data.bootstrap.labels.clientSingular} guardado`}>
            <select onChange={(event) => setSelectedClientId(event.target.value)} value={selectedClientId}>
              <option value="">Ingresar datos manualmente</option>
              {data.clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name} · {client.documentNumber ?? "sin documento"}
                </option>
              ))}
            </select>
          </Field>
          {!selectedClient && (
            <>
              <Field label="Tipo de documento">
                <select onChange={(event) => setManualDocumentType(event.target.value)} value={manualDocumentType}>
                  {["SIN_DOCUMENTO", "DNI", "RUC", "CARNET_EXTRANJERIA", "PASAPORTE"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
                </select>
              </Field>
              {manualDocumentType !== "SIN_DOCUMENTO" && (
                <Field label="Número de documento">
                  <input maxLength={20} onChange={(event) => setManualDocumentNumber(event.target.value)} value={manualDocumentNumber} />
                </Field>
              )}
              <Field label="Nombre / razón social">
                <input maxLength={200} onChange={(event) => setManualName(event.target.value)} value={manualName} />
              </Field>
            </>
          )}
          <Field label="Tipo de comprobante">
            <select onChange={(event) => setDocumentType(event.target.value as "BOLETA" | "FACTURA")} value={documentType}>
              <option value="BOLETA">Boleta</option>
              <option value="FACTURA">Factura</option>
            </select>
          </Field>
          <Field label="Cuenta financiera">
            <select onChange={(event) => setAccountId(event.target.value)} value={accountId}>
              <option value="">Selecciona una cuenta</option>
              {data.accounts.filter((account) => account.currencyIso === currencyIso).map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}{account.requiresCashSession ? " · requiere caja abierta" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Medio de pago">
            <select onChange={(event) => setPaymentMethod(event.target.value)} value={paymentMethod}>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TRANSFERENCIA">Transferencia</option>
              <option value="YAPE_PLIN">Yape / Plin</option>
              <option value="TARJETA">Tarjeta</option>
              <option value="DEPOSITO">Depósito</option>
              <option value="OTRO">Otro</option>
            </select>
          </Field>
        </div>
        {selectedClient && (
          <p className="field-hint">
            {selectedClient.phone ?? selectedClient.email
              ? "Este cliente puede recibir enlaces y comprobantes."
              : "El cliente no tiene teléfono ni correo; no se podrá crear un link de cobro."}
          </p>
        )}
        <div className="sector-total">
          <span>Total estimado</span>
          <strong>{formatMinor(totalMinor, currencyIso)}</strong>
        </div>
        <div className="table-actions">
          <button className="button button-primary" disabled={busy || saleItems.length === 0 || !accountId} onClick={() => void emitReceipt()} type="button">
            {busy ? "Procesando…" : config.mode === "catalog" ? "Emitir boleta rápida" : "Emitir y cobrar"}
          </button>
          <Link className="button button-secondary" href={`/e/${encodeURIComponent(data.bootstrap.company.slug)}/caja`}>
            Abrir caja y cobros
          </Link>
        </div>
      </PanelSection>

      <PanelSection title="Link de pago externo" description="Usa una URL HTTPS de checkout configurada por el operador.">
        <div className="form-grid">
          <Field label="Pasarela">
            <select onChange={(event) => setPaymentProvider(event.target.value)} value={paymentProvider}>
              <option value="CULQI">Culqi</option>
              <option value="IZIPAY">Izipay</option>
              <option value="NIUBIZ">Niubiz</option>
            </select>
          </Field>
          <Field label="URL HTTPS de checkout">
            <input onChange={(event) => setCheckoutUrl(event.target.value)} placeholder="https://checkout..." type="url" value={checkoutUrl} />
          </Field>
        </div>
        <button className="button button-secondary" disabled={busy || !selectedClient || !accountId || saleItems.length === 0} onClick={() => void createPaymentLink()} type="button">
          Crear link de pago
        </button>
      </PanelSection>

      {issuedReceipt && (
        <PanelMessage tone="success">
          Comprobante {issuedReceipt.fullNumber ?? issuedReceipt.localReceiptCode} listo.{" "}
          <Link href={`/e/${encodeURIComponent(data.bootstrap.company.slug)}/comprobantes`}>Ver comprobantes</Link>
        </PanelMessage>
      )}
      {createdLink && (
        <PanelSection title="Link listo para compartir">
          <div className="table-actions">
            <Link className="text-link" href={createdLink.publicPath} rel="noreferrer" target="_blank">
              Abrir link de pago
            </Link>
            <button className="button button-secondary" onClick={sharePaymentLink} type="button">
              Compartir por WhatsApp
            </button>
          </div>
        </PanelSection>
      )}
    </div>
  );
}
