import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const syncColumns = () => ({
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull(),
  version: integer('version').notNull().default(1),
  createdAtUtc: text('created_at_utc').notNull(),
  updatedAtUtc: text('updated_at_utc').notNull(),
  deletedAtUtc: text('deleted_at_utc'),
  syncStatus: text('sync_status').notNull().default('synced'),
});

export const businessProfiles = sqliteTable('business_profiles', {
  ...syncColumns(),
  tradeName: text('trade_name').notNull(),
  legalName: text('legal_name').notNull(),
  taxIdLabel: text('tax_id_label').notNull(),
  taxIdNumber: text('tax_id_number').notNull(),
  logoUrl: text('logo_url'),
  signatureUrl: text('signature_url'),
  phone: text('phone'),
  whatsApp: text('whats_app'),
  email: text('email'),
  address: text('address'),
  website: text('website'),
  managerName: text('manager_name'),
  managerTitle: text('manager_title'),
  bankInfoJson: text('bank_info_json'),
  brandPrimaryHex: text('brand_primary_hex').notNull().default('#1F4E79'),
  countryCode: text('country_code').notNull().default('PE'),
  currencyIso: text('currency_iso').notNull().default('PEN'),
  currencyDecimals: integer('currency_decimals').notNull().default(2),
  taxMode: text('tax_mode').notNull().default('IMPUESTO_ANADIDO'),
  taxRateBps: integer('tax_rate_bps').notNull().default(1800),
  boletaIdThresholdMinor: integer('boleta_id_threshold_minor').notNull().default(70000),
  pdfPreferencesJson: text('pdf_preferences_json'),
  ticketWidthMm: integer('ticket_width_mm').notNull().default(80),
});

export const commercialConditions = sqliteTable(
  'commercial_conditions',
  {
    ...syncColumns(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    displayOrder: integer('display_order').notNull().default(0),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  },
  (table) => [index('idx_commercial_conditions_order').on(table.companyId, table.displayOrder)]
);

export const categories = sqliteTable(
  'categories',
  {
    ...syncColumns(),
    name: text('name').notNull(),
    description: text('description'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  },
  (table) => [index('idx_categories_name').on(table.companyId, table.name)]
);

export const products = sqliteTable(
  'products',
  {
    ...syncColumns(),
    categoryId: text('category_id'),
    code: text('code'),
    name: text('name').notNull(),
    description: text('description'),
    unit: text('unit').notNull(),
    purchasePriceMinor: integer('purchase_price_minor').notNull().default(0),
    salePriceMinor: integer('sale_price_minor').notNull().default(0),
    taxAffectation: text('tax_affectation').notNull().default('GRAVADO'),
    defaultWasteBps: integer('default_waste_bps').notNull().default(0),
    commercialYield: real('commercial_yield'),
    commercialStep: real('commercial_step'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  },
  (table) => [index('idx_products_name').on(table.companyId, table.name)]
);

export const clients = sqliteTable(
  'clients',
  {
    ...syncColumns(),
    documentType: text('document_type').notNull().default('SIN_DOCUMENTO'),
    documentNumber: text('document_number'),
    name: text('name').notNull(),
    phone: text('phone'),
    email: text('email'),
    address: text('address'),
    notes: text('notes'),
  },
  (table) => [index('idx_clients_name').on(table.companyId, table.name)]
);

export const documentSeries = sqliteTable(
  'document_series',
  {
    ...syncColumns(),
    documentType: text('document_type').notNull(),
    seriesCode: text('series_code').notNull(),
    lastCorrelative: integer('last_correlative').notNull().default(0),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    isElectronic: integer('is_electronic', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  },
  (table) => [
    uniqueIndex('ux_document_series_code').on(table.companyId, table.documentType, table.seriesCode),
  ]
);

export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    idempotencyKey: text('idempotency_key').primaryKey(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    operation: text('operation').notNull(),
    baseVersion: integer('base_version').notNull().default(0),
    payloadJson: text('payload_json').notNull(),
    status: text('status').notNull().default('PENDING'), // PENDING | DONE | CONFLICT | FAILED
    retryCount: integer('retry_count').notNull().default(0),
    nextRetryAtUtc: text('next_retry_at_utc'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAtUtc: text('created_at_utc').notNull(),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [index('idx_sync_outbox_status').on(table.status, table.nextRetryAtUtc, table.createdAtUtc)]
);

export const syncMediaQueue = sqliteTable(
  'sync_media_queue',
  {
    id: text('id').primaryKey(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    fieldName: text('field_name').notNull(),
    folder: text('folder').notNull(),
    localUri: text('local_uri').notNull(),
    remoteUrl: text('remote_url'),
    status: text('status').notNull().default('PENDING'), // PENDING | UPLOADED | FAILED
    retryCount: integer('retry_count').notNull().default(0),
    errorMessage: text('error_message'),
    createdAtUtc: text('created_at_utc').notNull(),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [index('idx_sync_media_status').on(table.status, table.createdAtUtc)]
);

export const syncState = sqliteTable('sync_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAtUtc: text('updated_at_utc').notNull(),
});

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAtUtc: text('updated_at_utc').notNull(),
});

// ======================== FASE 2: PLANTILLAS Y PRESUPUESTOS ========================

export const serviceTemplates = sqliteTable(
  'service_templates',
  {
    ...syncColumns(),
    name: text('name').notNull(),
    description: text('description'),
    categoryName: text('category_name'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [index('idx_service_templates_name').on(table.companyId, table.name)]
);

export const templateVariables = sqliteTable(
  'template_variables',
  {
    id: text('id').primaryKey(),
    serviceTemplateId: text('service_template_id').notNull(),
    key: text('key').notNull(),
    label: text('label').notNull(),
    unit: text('unit').notNull().default('m'),
    isDerived: integer('is_derived', { mode: 'boolean' }).notNull().default(false),
    formula: text('formula'),
    defaultValue: real('default_value').notNull().default(0),
    minValue: real('min_value'),
    maxValue: real('max_value'),
    displayOrder: integer('display_order').notNull().default(0),
  },
  (table) => [index('idx_template_variables_tpl').on(table.serviceTemplateId, table.displayOrder)]
);

export const templateItems = sqliteTable(
  'template_items',
  {
    id: text('id').primaryKey(),
    serviceTemplateId: text('service_template_id').notNull(),
    productId: text('product_id'),
    name: text('name').notNull(),
    conceptType: text('concept_type').notNull().default('MATERIAL'),
    inclusionRule: text('inclusion_rule').notNull().default('OBLIGATORIO'),
    unit: text('unit').notNull().default('und'),
    quantityFormula: text('quantity_formula'),
    defaultQuantity: real('default_quantity').notNull().default(1),
    applyWaste: integer('apply_waste', { mode: 'boolean' }).notNull().default(false),
    wasteBps: integer('waste_bps').notNull().default(0),
    roundingMode: text('rounding_mode').notNull().default('NONE'),
    commercialStep: real('commercial_step'),
    roundingDecimals: integer('rounding_decimals'),
    defaultUnitPriceMinor: integer('default_unit_price_minor').notNull().default(0),
    taxAffectation: text('tax_affectation').notNull().default('GRAVADO'),
    isEligibleForGlobalDiscount: integer('is_eligible_for_global_discount', { mode: 'boolean' }).notNull().default(true),
    displayOrder: integer('display_order').notNull().default(0),
  },
  (table) => [index('idx_template_items_tpl').on(table.serviceTemplateId, table.displayOrder)]
);

export const templateItemDependencies = sqliteTable(
  'template_item_dependencies',
  {
    id: text('id').primaryKey(),
    serviceTemplateId: text('service_template_id').notNull(),
    sourceItemId: text('source_item_id').notNull(),
    dependentItemId: text('dependent_item_id').notNull(),
    relationType: text('relation_type').notNull().default('OBLIGATORIA'),
    factorOrFormula: text('factor_or_formula'),
    isMandatory: integer('is_mandatory', { mode: 'boolean' }).notNull().default(true),
    updatePolicy: text('update_policy').notNull().default('AUTO_EXCLUDE'),
  },
  (table) => [index('idx_template_deps_tpl').on(table.serviceTemplateId)]
);

export const templateConditions = sqliteTable('template_conditions', {
  id: text('id').primaryKey(),
  serviceTemplateId: text('service_template_id').notNull(),
  commercialConditionId: text('commercial_condition_id'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  displayOrder: integer('display_order').notNull().default(0),
});

export const quotes = sqliteTable(
  'quotes',
  {
    ...syncColumns(),
    localCode: text('local_code').notNull(),
    quoteNumber: text('quote_number'),
    clientId: text('client_id').notNull(),
    templateId: text('template_id'),
    projectName: text('project_name').notNull(),
    projectAddress: text('project_address'),
    status: text('status').notNull().default('BORRADOR'),
    currencyIso: text('currency_iso').notNull().default('PEN'),
    currencyDecimals: integer('currency_decimals').notNull().default(2),
    taxMode: text('tax_mode').notNull().default('IMPUESTO_ANADIDO'),
    taxRateBps: integer('tax_rate_bps').notNull().default(1800),
    subtotalMinor: integer('subtotal_minor').notNull().default(0),
    lineDiscountTotalMinor: integer('line_discount_total_minor').notNull().default(0),
    globalDiscountType: text('global_discount_type').notNull().default('NONE'),
    globalDiscountBps: integer('global_discount_bps').notNull().default(0),
    globalDiscountMinor: integer('global_discount_minor').notNull().default(0),
    additionalChargesMinor: integer('additional_charges_minor').notNull().default(0),
    taxableBaseMinor: integer('taxable_base_minor').notNull().default(0),
    taxAmountMinor: integer('tax_amount_minor').notNull().default(0),
    totalFinalMinor: integer('total_final_minor').notNull().default(0),
    issuedAtUtc: text('issued_at_utc').notNull(),
    validUntilUtc: text('valid_until_utc').notNull(),
    validityDays: integer('validity_days').notNull().default(15),
    notes: text('notes'),
    snapshotJson: text('snapshot_json'),
    createdByUserId: text('created_by_user_id').notNull(),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [index('idx_quotes_company_status').on(table.companyId, table.status, table.updatedAtUtc)]
);

export const quoteDimensions = sqliteTable(
  'quote_dimensions',
  {
    id: text('id').primaryKey(),
    quoteId: text('quote_id').notNull(),
    key: text('key').notNull(),
    label: text('label').notNull(),
    unit: text('unit').notNull().default('m'),
    isDerived: integer('is_derived', { mode: 'boolean' }).notNull().default(false),
    isManualOverride: integer('is_manual_override', { mode: 'boolean' }).notNull().default(false),
    formula: text('formula'),
    value: real('value').notNull().default(0),
    displayOrder: integer('display_order').notNull().default(0),
  },
  (table) => [index('idx_quote_dimensions_quote').on(table.quoteId, table.displayOrder)]
);

export const quoteItems = sqliteTable(
  'quote_items',
  {
    id: text('id').primaryKey(),
    quoteId: text('quote_id').notNull(),
    templateItemId: text('template_item_id'),
    productId: text('product_id'),
    name: text('name').notNull(),
    conceptType: text('concept_type').notNull().default('MATERIAL'),
    inclusionRule: text('inclusion_rule').notNull().default('OBLIGATORIO'),
    unit: text('unit').notNull().default('und'),
    formulaUsed: text('formula_used'),
    baseQuantity: real('base_quantity').notNull().default(0),
    applyWaste: integer('apply_waste', { mode: 'boolean' }).notNull().default(false),
    wasteBps: integer('waste_bps').notNull().default(0),
    quantityWithWaste: real('quantity_with_waste').notNull().default(0),
    roundingMode: text('rounding_mode').notNull().default('NONE'),
    commercialStep: real('commercial_step'),
    roundingDecimals: integer('rounding_decimals'),
    finalQuantity: real('final_quantity').notNull().default(0),
    catalogPurchasePriceMinor: integer('catalog_purchase_price_minor').notNull().default(0),
    originalUnitPriceMinor: integer('original_unit_price_minor').notNull().default(0),
    appliedUnitPriceMinor: integer('applied_unit_price_minor').notNull().default(0),
    lineDiscountType: text('line_discount_type').notNull().default('NONE'),
    lineDiscountBps: integer('line_discount_bps').notNull().default(0),
    lineDiscountMinor: integer('line_discount_minor').notNull().default(0),
    lineGrossMinor: integer('line_gross_minor').notNull().default(0),
    lineNetMinor: integer('line_net_minor').notNull().default(0),
    taxAffectation: text('tax_affectation').notNull().default('GRAVADO'),
    isIncluded: integer('is_included', { mode: 'boolean' }).notNull().default(true),
    exclusionReason: text('exclusion_reason'),
    isManual: integer('is_manual', { mode: 'boolean' }).notNull().default(false),
    isQuantityManual: integer('is_quantity_manual', { mode: 'boolean' }).notNull().default(false),
    isEligibleForGlobalDiscount: integer('is_eligible_for_global_discount', { mode: 'boolean' }).notNull().default(true),
    displayOrder: integer('display_order').notNull().default(0),
  },
  (table) => [index('idx_quote_items_quote').on(table.quoteId, table.displayOrder)]
);

export const quoteConditions = sqliteTable('quote_conditions', {
  id: text('id').primaryKey(),
  quoteId: text('quote_id').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  displayOrder: integer('display_order').notNull().default(0),
});

export const quotePaymentSchedules = sqliteTable(
  'quote_payment_schedules',
  {
    ...syncColumns(),
    quoteId: text('quote_id').notNull(),
    installmentNumber: integer('installment_number').notNull(),
    title: text('title').notNull(),
    percentageBps: integer('percentage_bps').notNull().default(0),
    dueAmountMinor: integer('due_amount_minor').notNull().default(0),
    paidAmountMinor: integer('paid_amount_minor').notNull().default(0),
    dueDateUtc: text('due_date_utc').notNull(),
    status: text('status').notNull().default('PENDIENTE'),
  },
  (table) => [index('idx_quote_schedules_quote').on(table.quoteId, table.installmentNumber)]
);

// ======================== FASE 3: FLUJO DE CAJA Y BOLETAS ========================

export const financialAccounts = sqliteTable(
  'financial_accounts',
  {
    ...syncColumns(),
    name: text('name').notNull(),
    accountType: text('account_type').notNull().default('EFECTIVO'),
    bankOrProviderName: text('bank_or_provider_name'),
    accountNumberOrAlias: text('account_number_or_alias'),
    currencyIso: text('currency_iso').notNull().default('PEN'),
    initialBalanceMinor: integer('initial_balance_minor').notNull().default(0),
    requiresCashSession: integer('requires_cash_session', { mode: 'boolean' }).notNull().default(true),
    allowOverdraft: integer('allow_overdraft', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    displayOrder: integer('display_order').notNull().default(0),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [index('idx_financial_accounts_order').on(table.companyId, table.displayOrder)]
);

export const cashCategories = sqliteTable(
  'cash_categories',
  {
    ...syncColumns(),
    name: text('name').notNull(),
    movementType: text('movement_type').notNull().default('INGRESO'),
    isProjectCost: integer('is_project_cost', { mode: 'boolean' }).notNull().default(false),
    isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  },
  (table) => [index('idx_cash_categories_type').on(table.companyId, table.movementType)]
);

export const cashSessions = sqliteTable(
  'cash_sessions',
  {
    ...syncColumns(),
    financialAccountId: text('financial_account_id').notNull(),
    openedByUserId: text('opened_by_user_id').notNull(),
    closedByUserId: text('closed_by_user_id'),
    openedAtUtc: text('opened_at_utc').notNull(),
    closedAtUtc: text('closed_at_utc'),
    openingAmountMinor: integer('opening_amount_minor').notNull().default(0),
    openingVarianceMinor: integer('opening_variance_minor').notNull().default(0),
    openingDenominationsJson: text('opening_denominations_json'),
    expectedClosingAmountMinor: integer('expected_closing_amount_minor').notNull().default(0),
    declaredClosingAmountMinor: integer('declared_closing_amount_minor'),
    discrepancyMinor: integer('discrepancy_minor'),
    closingDenominationsJson: text('closing_denominations_json'),
    status: text('status').notNull().default('ABIERTA'),
    openingNotes: text('opening_notes'),
    closingNotes: text('closing_notes'),
  },
  (table) => [index('idx_cash_sessions_account').on(table.financialAccountId, table.status)]
);

export const cashMovements = sqliteTable(
  'cash_movements',
  {
    ...syncColumns(),
    financialAccountId: text('financial_account_id').notNull(),
    cashSessionId: text('cash_session_id'),
    categoryId: text('category_id').notNull(),
    movementType: text('movement_type').notNull(),
    paymentMethod: text('payment_method').notNull().default('EFECTIVO'),
    amountMinor: integer('amount_minor').notNull(),
    currencyIso: text('currency_iso').notNull().default('PEN'),
    exchangeRate: real('exchange_rate'),
    appliedQuoteAmountMinor: integer('applied_quote_amount_minor'),
    occurredAtUtc: text('occurred_at_utc').notNull(),
    description: text('description').notNull(),
    referenceNumber: text('reference_number'),
    quoteId: text('quote_id'),
    quotePaymentScheduleId: text('quote_payment_schedule_id'),
    receiptId: text('receipt_id'),
    clientId: text('client_id'),
    supplierName: text('supplier_name'),
    transferGroupId: text('transfer_group_id'),
    reversalOfMovementId: text('reversal_of_movement_id'),
    reversalReason: text('reversal_reason'),
    status: text('status').notNull().default('CONFIRMADO'),
    attachmentUrl: text('attachment_url'),
    createdByUserId: text('created_by_user_id').notNull(),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('idx_cash_movements_date').on(table.companyId, table.occurredAtUtc),
    index('idx_cash_movements_quote').on(table.quoteId, table.movementType, table.status),
  ]
);

export const receipts = sqliteTable(
  'receipts',
  {
    ...syncColumns(),
    documentSeriesId: text('document_series_id').notNull(),
    documentType: text('document_type').notNull(),
    seriesCode: text('series_code').notNull(),
    correlative: integer('correlative'),
    fullNumber: text('full_number'),
    localReceiptCode: text('local_receipt_code').notNull(),
    quoteId: text('quote_id'),
    clientId: text('client_id'),
    clientDocumentType: text('client_document_type').notNull().default('SIN_DOCUMENTO'),
    clientDocumentNumber: text('client_document_number'),
    clientName: text('client_name').notNull(),
    clientAddress: text('client_address'),
    issuedAtUtc: text('issued_at_utc').notNull(),
    dueDateUtc: text('due_date_utc'),
    currencyIso: text('currency_iso').notNull().default('PEN'),
    currencyDecimals: integer('currency_decimals').notNull().default(2),
    taxMode: text('tax_mode').notNull().default('IMPUESTO_ANADIDO'),
    taxRateBps: integer('tax_rate_bps').notNull().default(1800),
    taxableAmountMinor: integer('taxable_amount_minor').notNull().default(0),
    exemptAmountMinor: integer('exempt_amount_minor').notNull().default(0),
    unaffectedAmountMinor: integer('unaffected_amount_minor').notNull().default(0),
    discountTotalMinor: integer('discount_total_minor').notNull().default(0),
    taxAmountMinor: integer('tax_amount_minor').notNull().default(0),
    totalAmountMinor: integer('total_amount_minor').notNull().default(0),
    amountInWords: text('amount_in_words').notNull(),
    paymentCondition: text('payment_condition').notNull().default('CONTADO'),
    status: text('status').notNull().default('PENDIENTE_EMISION_OFICIAL'),
    referenceReceiptId: text('reference_receipt_id'),
    creditNoteReasonCode: text('credit_note_reason_code'),
    creditNoteReasonDescription: text('credit_note_reason_description'),
    voidReason: text('void_reason'),
    voidedAtUtc: text('voided_at_utc'),
    taxStatus: text('tax_status').notNull().default('PENDIENTE_SYNC'),
    hashCode: text('hash_code'),
    qrPayload: text('qr_payload'),
    snapshotJson: text('snapshot_json'),
    issuedByUserId: text('issued_by_user_id').notNull(),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [index('idx_receipts_company_date').on(table.companyId, table.issuedAtUtc)]
);

export const receiptItems = sqliteTable('receipt_items', {
  id: text('id').primaryKey(),
  receiptId: text('receipt_id').notNull(),
  productId: text('product_id'),
  quoteItemId: text('quote_item_id'),
  lineOrder: integer('line_order').notNull(),
  description: text('description').notNull(),
  unit: text('unit').notNull().default('und'),
  quantity: real('quantity').notNull(),
  unitPriceMinor: integer('unit_price_minor').notNull(),
  discountMinor: integer('discount_minor').notNull().default(0),
  taxAffectation: text('tax_affectation').notNull().default('GRAVADO'),
  taxAmountMinor: integer('tax_amount_minor').notNull().default(0),
  lineTotalMinor: integer('line_total_minor').notNull(),
});

export const receiptPayments = sqliteTable('receipt_payments', {
  id: text('id').primaryKey(),
  receiptId: text('receipt_id').notNull(),
  financialAccountId: text('financial_account_id').notNull(),
  cashMovementId: text('cash_movement_id'),
  paymentMethod: text('payment_method').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  tenderedAmountMinor: integer('tendered_amount_minor').notNull().default(0),
  changeAmountMinor: integer('change_amount_minor').notNull().default(0),
  referenceNumber: text('reference_number'),
  paidAtUtc: text('paid_at_utc').notNull(),
});
