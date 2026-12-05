export interface CompanyMembership {
  companyId: string;
  companyName: string;
  slug: string;
  ruc: string | null;
  industryCode: string;
  role: string;
  isDefault: boolean;
}

export type PlatformRole = 'None' | 'PlatformAdmin';

export interface AuthUser {
  id: string;
  companyId: string;
  companyName: string;
  email: string;
  fullName: string;
  role: string;
  platformRole: PlatformRole;
  isSuperAdmin: boolean;
  companies: CompanyMembership[];
}

export interface AuthSession {
  accessToken: string;
  accessTokenExpiresAtUtc: string;
  user: AuthUser;
}

export interface TenantLabels extends Record<string, unknown> {
  clientSingular: string;
  clientPlural: string;
  itemSingular: string;
  primaryAction: string;
  verticalMenuTitle: string;
}

export interface TenantBootstrap {
  company: {
    id: string;
    companyId: string;
    name: string;
    slug: string;
    ruc: string;
    brandPrimaryHex: string;
    logoUrl: string | null;
    sunatEnvironment: string;
    industryCode: string;
    status: string;
  };
  userId: string;
  email: string;
  fullName: string;
  role: string;
  platformRole: PlatformRole;
  isSuperAdmin: boolean;
  availableCompaniesCount: number;
  enabledModules: string[];
  labels: TenantLabels;
  customFieldsSchema: Record<string, unknown>;
  defaults: {
    currencyIso: string;
    defaultTaxAffectation: string;
    taxMode: string;
    taxRateBps: number;
    boletaSeries: string;
    facturaSeries: string;
    sunatEnvironment: string;
  };
  alerts: Array<{
    id: string;
    alertType: string;
    severity: string;
    title: string;
    message: string;
    actionUrl: string | null;
    createdAtUtc: string;
  }>;
}

export interface RucLookup {
  ruc: string;
  legalName: string;
  address: string | null;
  ubigeo: string | null;
  department: string | null;
  province: string | null;
  district: string | null;
}

export interface RegisterCompanyRequest {
  companyName: string;
  tradeName: string;
  legalName: string;
  ruc: string;
  industryCode:
    | "CONSTRUCCION"
    | "SALUD"
    | "EDUCACION"
    | "COMERCIO"
    | "SERVICIOS"
    | "ALIMENTOS"
    | "DEPORTE"
    | "SEGURIDAD"
    | "TRANSPORTE"
    | "MANUFACTURA";
  ciiuCode?: string;
  ciiuDescription?: string;
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  address?: string;
}

export interface IndustryCatalogItem {
  code: RegisterCompanyRequest["industryCode"];
  name: string;
  description: string;
  labels: Record<string, unknown>;
  defaultTaxAffectation: string;
  modules: string[];
}

export interface RegisterCompanyResponse {
  companyId: string;
  companyName: string;
  userId: string;
}

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface ClientRecord {
  id: string;
  documentType: string;
  documentNumber: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  customFieldsJson: string | null;
  version: number;
}

export interface CompanyUserRecord {
  userId: string;
  email: string;
  fullName: string;
  role: "Admin" | "Cotizador" | "Cajero" | "Lectura";
  isActive: boolean;
  createdAtUtc: string;
}

export interface ProductRecord {
  id: string;
  code: string | null;
  name: string;
  unit: string;
  salePriceMinor: number;
  taxAffectation: "GRAVADO" | "EXONERADO" | "INAFECTO";
  isActive: boolean;
}

export interface ReceiptRecord {
  id: string;
  documentType: string;
  seriesCode: string;
  fullNumber: string | null;
  localReceiptCode: string;
  clientId: string | null;
  clientDocumentType: string;
  clientDocumentNumber: string | null;
  clientName: string;
  issuedAtUtc: string;
  currencyIso: string;
  totalAmountMinor: number;
  status: string;
  taxStatus: string;
  sunatHumanMessage: string | null;
  xmlUrl: string | null;
  cdrUrl: string | null;
  referenceReceiptId: string | null;
  creditNoteReasonCode: string | null;
  items: Array<{ id: string; description: string; quantity: number; lineTotalMinor: number }>;
  payments: Array<{ id: string; paymentMethod: string; amountMinor: number }>;
  version: number;
}

export interface FinancialAccountRecord {
  id: string;
  name: string;
  accountType: string;
  currencyIso: string;
  initialBalanceMinor: number;
  currentBalanceMinor: number;
  requiresCashSession: boolean;
  isActive: boolean;
}

export interface CashCategoryRecord {
  id: string;
  name: string;
  movementType: string;
  isActive: boolean;
}

export interface CashSessionRecord {
  id: string;
  financialAccountId: string;
  openingAmountMinor: number;
  expectedClosingAmountMinor: number;
  status: string;
  openedAtUtc: string;
}

export interface CashMovementRecord {
  id: string;
  financialAccountId: string;
  movementType: string;
  paymentMethod: string;
  amountMinor: number;
  currencyIso: string;
  description: string;
  occurredAtUtc: string;
  status: string;
}

export interface ReceivableRecord {
  scheduleId: string;
  quoteId: string;
  quoteCode: string;
  projectName: string;
  clientId: string;
  clientName: string;
  currencyIso: string;
  installmentNumber: number;
  title: string;
  dueAmountMinor: number;
  paidAmountMinor: number;
  balanceMinor: number;
  dueDateUtc: string;
  status: string;
}

export interface PaymentLinkRecord {
  id: string;
  code: string;
  clientName: string;
  documentType: string;
  amountMinor: number;
  currencyIso: string;
  provider: string;
  status: string;
  expiresAtUtc: string;
  emittedReceiptId: string | null;
  publicPath: string;
  createdAtUtc: string;
}

export interface PublicPaymentLinkRecord {
  companyName: string;
  documentType: string;
  amountMinor: number;
  currencyIso: string;
  provider: string;
  status: string;
  expiresAtUtc: string;
  checkoutUrl: string | null;
  accountName: string | null;
  accountProvider: string | null;
  accountAlias: string | null;
}

export interface QuoteRecord {
  id: string;
  localCode: string;
  quoteNumber: string | null;
  projectName: string;
  status: string;
  currencyIso: string;
  totalFinalMinor: number;
  updatedAtUtc: string;
}

export interface ServiceTemplateRecord {
  id: string;
  name: string;
  description: string | null;
  categoryName: string | null;
  isActive: boolean;
  items: unknown[];
}

export interface DashboardReport {
  generatedAtUtc: string;
  quotesByStatus: Array<{ status: string; count: number }>;
  accountBalancesByCurrency: Array<{ currencyIso: string; amountMinor: number }>;
  overdueReceivablesByCurrency: Array<{ currencyIso: string; amountMinor: number }>;
  pendingReceivablesByCurrency: Array<{ currencyIso: string; amountMinor: number }>;
  overdueInstallmentsCount: number;
  monthlySalesByCurrency: Array<{ currencyIso: string; amountMinor: number }>;
  monthlyReceiptsCount: number;
}

export interface SalesLedgerReport {
  fromUtc: string;
  toUtc: string;
  netSalesByCurrency: Array<{ currencyIso: string; amountMinor: number }>;
  rows: Array<{
    receiptId: string;
    number: string;
    documentType: string;
    issuedAtUtc: string;
    clientName: string;
    currencyIso: string;
    totalAmountMinor: number;
    status: string;
    taxStatus: string;
  }>;
}

export interface CashFlowReport {
  fromUtc: string;
  toUtc: string;
  realVsProjectedByCurrency: Array<{
    currencyIso: string;
    realInflowsMinor: number;
    realOutflowsMinor: number;
    realNetCashFlowMinor: number;
    projectedReceivablesMinor: number;
    overdueProjectedMinor: number;
  }>;
}

export interface FiscalConfigRecord {
  ruc: string;
  environment: "BETA" | "PRODUCCION";
  providerType: string;
  ubigeo: string | null;
  hasSolUser: boolean;
  hasSolPassword: boolean;
  hasCertificate: boolean;
  certificateSubject: string | null;
  certificateExpiresAtUtc: string | null;
  lastConnectionTestAtUtc: string | null;
  lastConnectionOk: boolean | null;
}

export interface DocumentSeriesRecord {
  id: string;
  documentType: string;
  seriesCode: string;
  lastCorrelative: number;
  isDefault: boolean;
  isElectronic: boolean;
  isActive: boolean;
  version: number;
}

export interface PlatformCompanyRecord {
  id: string;
  name: string;
  industryCode: string;
  planCode: string;
  status: string;
}

export interface PlatformCompanyPage {
  items: PlatformCompanyRecord[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface SunatQueueRecord {
  messageId: string;
  companyId: string;
  companyName: string;
  aggregateType: string;
  aggregateId: string;
  action: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAtUtc: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
}

export interface ExpiringCertificateRecord {
  companyId: string;
  companyName: string;
  ruc: string;
  expiresAtUtc: string;
  daysRemaining: number;
  environment: string;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  rateLimitPerMinute: number;
  lastUsedAtUtc: string | null;
  expiresAtUtc: string | null;
  isActive: boolean;
}

export interface CreateApiKeyResult {
  apiKey: ApiKeyRecord;
  secret: string;
}

export interface WebhookEndpointRecord {
  id: string;
  url: string;
  subscribedEvents: string[];
  isActive: boolean;
  createdAtUtc: string;
  lastDeliveryStatus: string | null;
  lastHttpStatusCode: number | null;
}

export interface CreateWebhookResult {
  endpoint: WebhookEndpointRecord;
  signingSecret: string;
}

export interface BatchImportResult {
  totalRows: number;
  enqueuedRows: number;
  failedRows: number;
  rows: Array<{
    rowNumber: number;
    status: "QUEUED" | "REJECTED";
    receiptId: string | null;
    receiptNumber: string | null;
    error: string | null;
  }>;
}
