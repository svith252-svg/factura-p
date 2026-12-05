"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type {
  CashCategoryRecord,
  CashMovementRecord,
  CashSessionRecord,
  ClientRecord,
  FinancialAccountRecord,
  PaymentLinkRecord,
  PagedResult,
  ReceivableRecord,
  TenantBootstrap,
} from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { Field, MetricCard, PageHeader, PanelMessage, PanelSection, formatDate, formatMinor } from "@/components/panel/PanelPrimitives";

interface CashData {
  accounts: FinancialAccountRecord[];
  categories: CashCategoryRecord[];
  sessions: Array<CashSessionRecord | null>;
  movements: CashMovementRecord[];
  receivables: ReceivableRecord[];
  clients: ClientRecord[];
  paymentLinks: PaymentLinkRecord[];
  bootstrap: TenantBootstrap;
}

export default function CashPage() {
  const load = useCallback(async () => {
    const [accounts, categories, movements, receivables, clients, paymentLinks, bootstrap] = await Promise.all([
      apiRequest<FinancialAccountRecord[]>("cashflow/accounts"),
      apiRequest<CashCategoryRecord[]>("cashflow/categories"),
      apiRequest<PagedResult<CashMovementRecord>>("cashflow/movements?page=1&pageSize=50"),
      apiRequest<ReceivableRecord[]>("cashflow/receivables"),
      apiRequest<PagedResult<ClientRecord>>("clients?page=1&pageSize=200"),
      apiRequest<PagedResult<PaymentLinkRecord>>("payment-links?page=1&pageSize=50"),
      apiRequest<TenantBootstrap>("tenant/bootstrap"),
    ]);
    const activeAccounts = accounts.filter((account) => account.isActive);
    const sessions = await Promise.all(
      activeAccounts.map((account) =>
        apiRequest<CashSessionRecord | null>(
          `cashflow/sessions/active?financialAccountId=${encodeURIComponent(account.id)}`,
        ),
      ),
    );
    return {
      accounts: activeAccounts,
      categories: categories.filter((category) => category.isActive),
      sessions,
      movements: movements.items,
      receivables,
      clients: clients.items,
      paymentLinks: paymentLinks.items,
      bootstrap,
    } satisfies CashData;
  }, []);
  const { data, error, isLoading, reload } = useApiData(load);
  const [accountId, setAccountId] = useState("");
  const [openingAmount, setOpeningAmount] = useState("");
  const [closingAmount, setClosingAmount] = useState("");
  const [movementType, setMovementType] = useState<"INGRESO" | "EGRESO">("INGRESO");
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("EFECTIVO");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [collectAccountId, setCollectAccountId] = useState("");
  const [collectAmount, setCollectAmount] = useState("");
  const [collectMethod, setCollectMethod] = useState("EFECTIVO");
  const [selectedReceivable, setSelectedReceivable] = useState("");
  const [paymentClientId, setPaymentClientId] = useState("");
  const [paymentAccountId, setPaymentAccountId] = useState("");
  const [paymentProvider, setPaymentProvider] = useState("CULQI");
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [paymentDescription, setPaymentDescription] = useState("");
  const [paymentPrice, setPaymentPrice] = useState("");
  const [createdPaymentLink, setCreatedPaymentLink] = useState<PaymentLinkRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" } | null>(null);

  const selectedAccount = data?.accounts.find((account) => account.id === accountId);
  const selectedCollectAccount = data?.accounts.find((account) => account.id === collectAccountId);
  const accountSession = data?.accounts.reduce<CashSessionRecord | null>(
    (found, account, index) => account.id === accountId ? data.sessions[index] : found,
    null,
  );
  const collectSession = data?.accounts.reduce<CashSessionRecord | null>(
    (found, account, index) => account.id === collectAccountId ? data.sessions[index] : found,
    null,
  );
  const selectedReceivableRow = data?.receivables.find((item) => item.scheduleId === selectedReceivable);
  const availableCategories = data?.categories.filter((category) => category.movementType === movementType) ?? [];
  const receivableAccounts = data?.accounts.filter((account) =>
    account.isActive && (!selectedReceivableRow || account.currencyIso === selectedReceivableRow.currencyIso),
  ) ?? [];
  const paymentAccounts = data?.accounts.filter((account) =>
    account.isActive &&
    account.currencyIso === data.bootstrap.defaults.currencyIso &&
    (paymentProvider !== "MANUAL_YAPE" || account.accountType === "BILLETERA_DIGITAL"),
  ) ?? [];

  async function createPaymentLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || !paymentClientId || !paymentAccountId) return;
    setBusy(true);
    setNotice(null);
    setCreatedPaymentLink(null);
    try {
      const created = await apiRequest<PaymentLinkRecord>("payment-links", {
        method: "POST",
        body: JSON.stringify({
          clientId: paymentClientId,
          financialAccountId: paymentAccountId,
          documentType: "BOLETA",
          series: null,
          currencyIso: data.bootstrap.defaults.currencyIso,
          provider: paymentProvider,
          checkoutUrl: paymentProvider === "MANUAL_YAPE" ? null : checkoutUrl.trim(),
          expiresAtUtc: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          items: [{
            description: paymentDescription.trim(),
            unitCode: "NIU",
            quantity: 1,
            unitPrice: Number(paymentPrice),
            taxAffectation: data.bootstrap.defaults.defaultTaxAffectation,
          }],
        }),
      });
      setCreatedPaymentLink(created);
      setNotice({ text: "Link creado. Comparte el enlace; la pasarela procesa el checkout externo.", tone: "success" });
      setPaymentDescription("");
      setPaymentPrice("");
      setCheckoutUrl("");
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo crear el link de cobro.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function sharePaymentLink(link: PaymentLinkRecord) {
    const publicUrl = new URL(link.publicPath, window.location.origin).toString();
    const text = `Hola, aquí tienes el link de pago de ${formatMinor(link.amountMinor, link.currencyIso)}: ${publicUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  const paymentLinkColumns: DataTableColumn<PaymentLinkRecord>[] = [
    { key: "client", header: "Cliente", cell: (item) => item.clientName },
    { key: "provider", header: "Proveedor", cell: (item) => item.provider.replaceAll("_", " ") },
    { key: "amount", header: "Importe", cell: (item) => formatMinor(item.amountMinor, item.currencyIso) },
    { key: "status", header: "Estado", cell: (item) => item.status.replaceAll("_", " ") },
    { key: "expires", header: "Vence", cell: (item) => formatDate(item.expiresAtUtc) },
    {
      key: "share",
      header: "Compartir",
      cell: (item) => (
        <div className="table-actions">
          <Link className="button button-small button-secondary" href={item.publicPath} target="_blank">Abrir</Link>
          <button className="button button-small button-secondary" onClick={() => sharePaymentLink(item)} type="button">WhatsApp</button>
        </div>
      ),
    },
  ];

  async function mutate(
    path: string,
    method: "POST",
    body: unknown,
    successText: string,
  ): Promise<boolean> {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(path, { method, body: JSON.stringify(body) });
      setNotice({ text: successText, tone: "success" });
      reload();
      return true;
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo completar la operación.", tone: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function openSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount) return;
    const succeeded = await mutate("cashflow/sessions/open", "POST", {
      financialAccountId: selectedAccount.id,
      openingAmountMinor: Math.round(Number(openingAmount) * 100),
      openingDenominationsJson: null,
      openingNotes: null,
      confirmOpeningVariance: false,
    }, "Sesión de caja abierta.");
    if (succeeded) setOpeningAmount("");
  }

  async function closeSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountSession) return;
    const succeeded = await mutate(`cashflow/sessions/${accountSession.id}/close`, "POST", {
      declaredClosingAmountMinor: Math.round(Number(closingAmount) * 100),
      closingDenominationsJson: null,
      closingNotes: null,
    }, "Sesión de caja cerrada.");
    if (succeeded) setClosingAmount("");
  }

  async function createMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount) return;
    const succeeded = await mutate("cashflow/movements", "POST", {
      financialAccountId: selectedAccount.id,
      cashSessionId: accountSession?.id ?? null,
      categoryId,
      movementType,
      paymentMethod,
      amountMinor: Math.round(Number(amount) * 100),
      exchangeRate: null,
      appliedQuoteAmountMinor: null,
      occurredAtUtc: new Date().toISOString(),
      description,
      referenceNumber: null,
      quoteId: null,
      quotePaymentScheduleId: null,
      clientId: null,
      supplierName: null,
      attachmentUrl: null,
      isDemo: false,
    }, "Movimiento de caja registrado.");
    if (succeeded) {
      setAmount("");
      setDescription("");
    }
  }

  async function collectReceivable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedReceivableRow || !selectedCollectAccount) return;
    let cashSessionId: string | null = null;
    if (selectedCollectAccount.requiresCashSession) {
      try {
        const activeSession = await apiRequest<CashSessionRecord | null>(
          `cashflow/sessions/active?financialAccountId=${encodeURIComponent(selectedCollectAccount.id)}`,
        );
        if (!activeSession) {
          setNotice({ text: "Abre una sesión de caja en la cuenta seleccionada antes de aplicar el cobro.", tone: "error" });
          return;
        }
        cashSessionId = activeSession.id;
      } catch (cause) {
        setNotice({ text: cause instanceof Error ? cause.message : "No se pudo consultar la sesión de caja.", tone: "error" });
        return;
      }
    }
    const succeeded = await mutate(`cashflow/quotes/${selectedReceivableRow.quoteId}/collect`, "POST", {
      financialAccountId: collectAccountId,
      cashSessionId,
      scheduleId: selectedReceivableRow.scheduleId,
      paymentMethod: collectMethod,
      amountMinor: Math.round(Number(collectAmount) * 100),
      exchangeRate: null,
      referenceNumber: null,
      notes: null,
    }, "Cobro aplicado a la cuenta por cobrar.");
    if (succeeded) setCollectAmount("");
  }

  const movementColumns: DataTableColumn<CashMovementRecord>[] = [
    { key: "date", header: "Fecha", cell: (item) => formatDate(item.occurredAtUtc) },
    { key: "description", header: "Descripción", cell: (item) => item.description },
    { key: "type", header: "Tipo", cell: (item) => item.movementType.replaceAll("_", " ") },
    { key: "account", header: "Cuenta", cell: (item) => data?.accounts.find((account) => account.id === item.financialAccountId)?.name ?? "—" },
    { key: "amount", header: "Importe", cell: (item) => formatMinor(item.amountMinor, item.currencyIso) },
  ];
  const receivableColumns: DataTableColumn<ReceivableRecord>[] = [
    { key: "client", header: "Cliente / presupuesto", cell: (item) => <><strong>{item.clientName}</strong><small className="table-subtext">{item.quoteCode} · {item.projectName}</small></> },
    { key: "installment", header: "Cuota", cell: (item) => `${item.installmentNumber} · ${item.title}` },
    { key: "due", header: "Vence", cell: (item) => formatDate(item.dueDateUtc) },
    { key: "balance", header: "Saldo", cell: (item) => formatMinor(item.balanceMinor, item.currencyIso) },
    { key: "status", header: "Estado", cell: (item) => item.status.replaceAll("_", " ") },
    {
      key: "collect",
      header: "Acción",
      cell: (item) => <button className="button button-small button-secondary" onClick={() => { setSelectedReceivable(item.scheduleId); setCollectAmount((item.balanceMinor / 100).toFixed(2)); }} type="button">Cobrar</button>,
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Tesorería" title="Caja y cobros" description="Controla turnos, ingresos/egresos y saldos pendientes de presupuestos." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}
      {isLoading && !data && <p className="loading-inline">Cargando caja…</p>}
      {data && (
        <>
          <div className="metric-grid">
            {data.accounts.map((account) => (
              <MetricCard key={account.id} label={account.name} value={formatMinor(account.currentBalanceMinor, account.currencyIso)} detail={accountSession?.financialAccountId === account.id ? "Sesión abierta" : account.requiresCashSession ? "Requiere apertura de turno" : account.currencyIso} />
            ))}
          </div>
          <PanelSection title="Sesión de caja">
            <div className="form-grid">
              <Field label="Cuenta">
                <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                  <option value="">Selecciona una cuenta</option>
                  {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyIso}</option>)}
                </select>
              </Field>
              {selectedAccount && !accountSession && selectedAccount.requiresCashSession && (
                <form className="inline-form" onSubmit={(event) => void openSession(event)}>
                  <Field label="Monto de apertura"><input type="number" min="0" step="0.01" required value={openingAmount} onChange={(event) => setOpeningAmount(event.target.value)} /></Field>
                  <button className="button button-primary button-fit" disabled={busy} type="submit">Abrir caja</button>
                </form>
              )}
              {accountSession && (
                <form className="inline-form" onSubmit={(event) => void closeSession(event)}>
                  <p className="field-hint">Abierta {formatDate(accountSession.openedAtUtc)} · esperado {formatMinor(accountSession.expectedClosingAmountMinor, selectedAccount?.currencyIso)}</p>
                  <Field label="Efectivo declarado al cierre"><input type="number" min="0" step="0.01" required value={closingAmount} onChange={(event) => setClosingAmount(event.target.value)} /></Field>
                  <button className="button button-secondary" disabled={busy} type="submit">Cerrar sesión</button>
                </form>
              )}
              {selectedAccount && !selectedAccount.requiresCashSession && <p className="field-hint">Esta cuenta no requiere apertura de turno.</p>}
            </div>
          </PanelSection>
          <PanelSection title="Registrar ingreso o egreso">
            <form className="panel-form" onSubmit={(event) => void createMovement(event)}>
              <div className="form-grid">
                <Field label="Cuenta">
                  <select required value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                    <option value="">Selecciona una cuenta</option>
                    {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyIso}</option>)}
                  </select>
                </Field>
                <Field label="Tipo">
                  <select value={movementType} onChange={(event) => { setMovementType(event.target.value as "INGRESO" | "EGRESO"); setCategoryId(""); }}>
                    <option value="INGRESO">Ingreso</option><option value="EGRESO">Egreso</option>
                  </select>
                </Field>
                <Field label="Categoría">
                  <select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                    <option value="">Selecciona una categoría</option>
                    {availableCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </Field>
                <Field label="Medio de pago">
                  <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                    {["EFECTIVO", "TRANSFERENCIA", "YAPE_PLIN", "TARJETA", "DEPOSITO", "OTRO"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
                  </select>
                </Field>
                <Field label="Importe"><input type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
                <Field label="Descripción"><input required value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} /></Field>
              </div>
              {selectedAccount?.requiresCashSession && !accountSession && <PanelMessage tone="warning">Abre una sesión de caja en esta cuenta antes de registrar un movimiento.</PanelMessage>}
              <button className="button button-primary button-fit" disabled={busy || !selectedAccount || (selectedAccount.requiresCashSession && !accountSession)} type="submit">Registrar movimiento</button>
            </form>
          </PanelSection>
          <PanelSection title="Cuentas por cobrar" description="Cuotas pendientes de pago asociadas a presupuestos aceptados.">
            <DataTableSticky rows={data.receivables} columns={receivableColumns} getRowKey={(item) => item.scheduleId} label="Cuentas por cobrar" />
          </PanelSection>
          {selectedReceivableRow && (
            <PanelSection title={`Registrar cobro · ${selectedReceivableRow.clientName}`}>
              <form className="panel-form form-grid" onSubmit={(event) => void collectReceivable(event)}>
                <Field label="Cuenta">
                  <select required value={collectAccountId} onChange={(event) => setCollectAccountId(event.target.value)}>
                    <option value="">Selecciona una cuenta</option>
                    {receivableAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyIso}</option>)}
                  </select>
                </Field>
                {selectedCollectAccount?.requiresCashSession && !collectSession && (
                  <PanelMessage tone="warning">Esta cuenta requiere una sesión abierta. Ábrela en la sección de sesión de caja antes de aplicar el cobro.</PanelMessage>
                )}
                <Field label="Importe"><input type="number" min="0.01" max={(selectedReceivableRow.balanceMinor / 100).toFixed(2)} step="0.01" required value={collectAmount} onChange={(event) => setCollectAmount(event.target.value)} /></Field>
                <Field label="Medio de pago">
                  <select value={collectMethod} onChange={(event) => setCollectMethod(event.target.value)}>
                    {["EFECTIVO", "TRANSFERENCIA", "YAPE_PLIN", "TARJETA", "DEPOSITO", "OTRO"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
                  </select>
                </Field>
                <button className="button button-primary button-fit" disabled={busy || !collectAccountId || Boolean(selectedCollectAccount?.requiresCashSession && !collectSession)} type="submit">Aplicar cobro</button>
              </form>
            </PanelSection>
          )}
          <PanelSection title="Links de cobro" description="Crea enlaces de checkout externo o comparte instrucciones de Yape/Plin. No se realizan cargos desde Factura-P.">
            <form className="panel-form" onSubmit={(event) => void createPaymentLink(event)}>
              <div className="form-grid">
                <Field label="Cliente">
                  <select required value={paymentClientId} onChange={(event) => setPaymentClientId(event.target.value)}>
                    <option value="">Selecciona un cliente</option>
                    {data.clients.map((client) => <option key={client.id} value={client.id}>{client.name} · {client.documentType}</option>)}
                  </select>
                </Field>
                <Field label="Proveedor de pago">
                  <select value={paymentProvider} onChange={(event) => { setPaymentProvider(event.target.value); setPaymentAccountId(""); setCheckoutUrl(""); }}>
                    <option value="CULQI">Culqi · checkout externo</option>
                    <option value="IZIPAY">Izipay · checkout externo</option>
                    <option value="NIUBIZ">Niubiz · checkout externo</option>
                    <option value="MANUAL_YAPE">Yape / Plin · confirmación manual</option>
                  </select>
                </Field>
                <Field label="Cuenta receptora">
                  <select required value={paymentAccountId} onChange={(event) => setPaymentAccountId(event.target.value)}>
                    <option value="">Selecciona una cuenta</option>
                    {paymentAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyIso}</option>)}
                  </select>
                </Field>
                {paymentProvider !== "MANUAL_YAPE" && (
                  <Field label="URL de checkout HTTPS" hint="Pega la URL creada en el portal de tu pasarela; no se invoca su API.">
                    <input type="url" required pattern="https://.+" value={checkoutUrl} onChange={(event) => setCheckoutUrl(event.target.value)} />
                  </Field>
                )}
                <Field label="Descripción">
                  <input required maxLength={500} value={paymentDescription} onChange={(event) => setPaymentDescription(event.target.value)} />
                </Field>
                <Field label={`Precio unitario (${data.bootstrap.defaults.currencyIso})`}>
                  <input type="number" min="0.01" step="0.01" required value={paymentPrice} onChange={(event) => setPaymentPrice(event.target.value)} />
                </Field>
              </div>
              <p className="field-hint">Boleta con afectación {data.bootstrap.defaults.defaultTaxAffectation}; vigencia de 7 días.</p>
              <button className="button button-primary button-fit" disabled={busy || paymentAccounts.length === 0} type="submit">{busy ? "Creando…" : "Crear link"}</button>
            </form>
            {createdPaymentLink && (
              <PanelMessage tone="success">
                Link listo: <Link href={createdPaymentLink.publicPath} target="_blank">{createdPaymentLink.publicPath}</Link>
                {" · "}
                <button className="button button-small button-secondary" onClick={() => sharePaymentLink(createdPaymentLink)} type="button">Compartir por WhatsApp</button>
              </PanelMessage>
            )}
            {paymentProvider === "MANUAL_YAPE" && paymentAccounts.length === 0 && (
              <PanelMessage tone="warning">Configura una cuenta activa de tipo Billetera digital antes de crear links de Yape/Plin.</PanelMessage>
            )}
            <DataTableSticky rows={data.paymentLinks} columns={paymentLinkColumns} getRowKey={(item) => item.id} label="Links de cobro" />
          </PanelSection>
          <PanelSection title="Movimientos recientes">
            <DataTableSticky rows={data.movements} columns={movementColumns} getRowKey={(item) => item.id} label="Movimientos de caja" />
          </PanelSection>
        </>
      )}
    </div>
  );
}
