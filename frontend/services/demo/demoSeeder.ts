import { and, eq } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { db } from '@/database/client';
import {
  cashCategories,
  cashMovements,
  clients,
  documentSeries,
  financialAccounts,
  quoteConditions,
  quoteDimensions,
  quoteItems,
  quotePaymentSchedules,
  quotes,
  receiptItems,
  receiptPayments,
  receipts,
  serviceTemplates,
  templateConditions,
  templateItems,
  templateVariables,
} from '@/database/schema';
import { amountToWords } from '@/services/billing/amountToWords';
import { calculateQuoteFinancials } from '@/services/calculator/financial';

export const DEMO_DISCREPANCY_NOTICE =
  'Total calculado real: S/ 13,407.00 — Diferencia de +S/ 200.00 respecto al total de referencia del documento (S/ 13,207.00) correspondiente al transporte.';

/**
 * Especificación pura del presupuesto demo (PRD.md 12.3):
 * Techo aligerado termoacústico con cielo raso de drywall (7.00 m x 6.70 m x 2.50 m).
 * Materiales totales S/ 6,432.00 + Mano de obra total S/ 6,775.00 = S/ 13,207.00;
 * más Transporte S/ 200.00 = S/ 13,407.00 exactos (diferencia +S/ 200.00).
 */
export function buildDemoRoofDrywallQuoteSpec() {
  const dimensions = [
    { key: 'ancho', label: 'Ancho', unit: 'm', isDerived: false, formula: null, value: 7.0 },
    { key: 'largo', label: 'Largo', unit: 'm', isDerived: false, formula: null, value: 6.7 },
    { key: 'altura', label: 'Altura', unit: 'm', isDerived: false, formula: null, value: 2.5 },
    { key: 'area_techo', label: 'Área de techo', unit: 'm2', isDerived: true, formula: 'ancho * largo', value: 46.9 },
    { key: 'area_drywall', label: 'Área drywall', unit: 'm2', isDerived: false, formula: null, value: 45.0 },
  ];

  const items = [
    {
      name: 'Materiales techo (estructura metálica y planchas termoacústicas UPVC)',
      conceptType: 'MATERIAL',
      unit: 'glb',
      formulaUsed: null,
      quantity: 1,
      catalogPurchasePriceMinor: 390_000,
      unitPriceMinor: 507_200, // S/ 5,072.00
    },
    {
      name: 'Mano de obra techo termoacústico',
      conceptType: 'MANO_DE_OBRA',
      unit: 'srv',
      formulaUsed: null,
      quantity: 1,
      catalogPurchasePriceMinor: 310_000,
      unitPriceMinor: 475_000, // S/ 4,750.00
    },
    {
      name: 'Materiales cielo raso drywall',
      conceptType: 'MATERIAL',
      unit: 'glb',
      formulaUsed: null,
      quantity: 1,
      catalogPurchasePriceMinor: 102_000,
      unitPriceMinor: 136_000, // S/ 1,360.00
    },
    {
      name: 'Mano de obra cielo raso drywall',
      conceptType: 'MANO_DE_OBRA',
      unit: 'srv',
      formulaUsed: null,
      quantity: 1,
      catalogPurchasePriceMinor: 140_000,
      unitPriceMinor: 202_500, // S/ 2,025.00
    },
    {
      name: 'Transporte de materiales a obra',
      conceptType: 'TRANSPORTE',
      unit: 'srv',
      formulaUsed: null,
      quantity: 1,
      catalogPurchasePriceMinor: 15_000,
      unitPriceMinor: 20_000, // S/ 200.00
    },
  ] as const;

  const financials = calculateQuoteFinancials({
    lines: items.map((it, idx) => ({
      id: `demo-line-${idx + 1}`,
      baseQuantity: it.quantity,
      applyWaste: false,
      wasteBps: 0,
      roundingMode: 'NONE',
      unitPriceMinor: it.unitPriceMinor,
      lineDiscountType: 'NONE',
      lineDiscountBps: 0,
      lineDiscountFixedMinor: 0,
      taxAffectation: 'GRAVADO',
      isIncluded: true,
      isEligibleForGlobalDiscount: true,
    })),
    globalDiscountType: 'NONE',
    globalDiscountBps: 0,
    globalDiscountFixedMinor: 0,
    taxMode: 'IMPUESTO_INCLUIDO',
    taxRateBps: 1800,
  });

  const materialsTotalMinor = items
    .filter((i) => i.conceptType === 'MATERIAL')
    .reduce((acc, i) => acc + i.unitPriceMinor * i.quantity, 0);
  const laborTotalMinor = items
    .filter((i) => i.conceptType === 'MANO_DE_OBRA')
    .reduce((acc, i) => acc + i.unitPriceMinor * i.quantity, 0);
  const transportTotalMinor = items
    .filter((i) => i.conceptType === 'TRANSPORTE')
    .reduce((acc, i) => acc + i.unitPriceMinor * i.quantity, 0);

  return {
    dimensions,
    items,
    financials,
    materialsTotalMinor, // 643200 (S/ 6,432.00)
    laborTotalMinor, // 677500 (S/ 6,775.00)
    transportDeltaMinor: transportTotalMinor, // 20000 (S/ 200.00)
    referenceTotalMinor: materialsTotalMinor + laborTotalMinor, // 1320700 (S/ 13,207.00)
    discrepancyNotice: DEMO_DISCREPANCY_NOTICE,
  };
}

/**
 * Siembra datos de demostración marcados con isDemo = true sin alterar datos reales del negocio.
 */
export async function seedDemoData(companyId: string, userId: string): Promise<{ quoteId: string }> {
  const existingQuotes = await db
    .select()
    .from(quotes)
    .where(and(eq(quotes.companyId, companyId), eq(quotes.isDemo, true)));
  if (existingQuotes[0]) {
    return { quoteId: existingQuotes[0].id };
  }

  const now = new Date().toISOString();
  const validUntil = new Date(Date.now() + 15 * 86400_000).toISOString();
  const spec = buildDemoRoofDrywallQuoteSpec();

  const clientId = uuidv7();
  const templateId = uuidv7();
  const quoteId = uuidv7();
  const cashAccountId = uuidv7();
  const bankAccountId = uuidv7();
  const walletAccountId = uuidv7();
  const receiptId = uuidv7();
  const movId = uuidv7();

  await db.transaction(async (tx) => {
    await tx.insert(clients).values({
      id: clientId,
      companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'synced',
      documentType: 'DNI',
      documentNumber: '44556677',
      name: 'Cliente Demo - Residencial Los Alamos',
      phone: '999111222',
      email: 'demo@cliente.pe',
      address: 'Av. Constructores 450, Lima',
      notes: 'Registro de demostración',
    });

    await tx.insert(serviceTemplates).values({
      id: templateId,
      companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'synced',
      name: 'Techo aligerado termoacústico con cielo raso de drywall',
      description: 'Plantilla paramétrica demo (7.00 m x 6.70 m x 2.50 m)',
      categoryName: 'Coberturas y Drywall',
      isActive: true,
      isDemo: true,
    });

    await tx.insert(templateVariables).values(
      spec.dimensions.map((d, idx) => ({
        id: uuidv7(),
        serviceTemplateId: templateId,
        key: d.key,
        label: d.label,
        unit: d.unit,
        isDerived: d.isDerived,
        formula: d.formula,
        defaultValue: d.value,
        minValue: 0.1,
        maxValue: 500,
        displayOrder: idx + 1,
      }))
    );

    await tx.insert(templateItems).values(
      spec.items.map((it, idx) => ({
        id: uuidv7(),
        serviceTemplateId: templateId,
        productId: null,
        name: it.name,
        conceptType: it.conceptType,
        inclusionRule: 'OBLIGATORIO',
        unit: it.unit,
        quantityFormula: it.formulaUsed,
        defaultQuantity: it.quantity,
        applyWaste: false,
        wasteBps: 0,
        roundingMode: 'NONE',
        commercialStep: null,
        roundingDecimals: null,
        defaultUnitPriceMinor: it.unitPriceMinor,
        taxAffectation: 'GRAVADO',
        isEligibleForGlobalDiscount: true,
        displayOrder: idx + 1,
      }))
    );

    await tx.insert(templateConditions).values({
      id: uuidv7(),
      serviceTemplateId: templateId,
      commercialConditionId: null,
      title: 'Plazo de ejecución demo',
      body: '7 días hábiles desde el abono del adelanto.',
      displayOrder: 1,
    });

    await tx.insert(quotes).values({
      id: quoteId,
      companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'synced',
      localCode: 'DEMO-COT-0001',
      quoteNumber: 'COT-2026-DEMO',
      clientId,
      templateId,
      projectName: 'Techo aligerado termoacústico + cielo raso drywall (Demo)',
      projectAddress: 'Av. Constructores 450, Lima',
      status: 'ACEPTADO',
      currencyIso: 'PEN',
      currencyDecimals: 2,
      taxMode: 'IMPUESTO_INCLUIDO',
      taxRateBps: 1800,
      subtotalMinor: spec.financials.eligibleSubtotalMinor,
      lineDiscountTotalMinor: spec.financials.lineDiscountTotalMinor,
      globalDiscountType: 'NONE',
      globalDiscountBps: 0,
      globalDiscountMinor: 0,
      additionalChargesMinor: spec.financials.nonEligibleChargesMinor,
      taxableBaseMinor: spec.financials.taxableBaseMinor,
      taxAmountMinor: spec.financials.taxAmountMinor,
      totalFinalMinor: spec.financials.totalFinalMinor,
      issuedAtUtc: now,
      validUntilUtc: validUntil,
      validityDays: 15,
      notes: spec.discrepancyNotice,
      snapshotJson: null,
      createdByUserId: userId,
      isDemo: true,
    });

    await tx.insert(quoteDimensions).values(
      spec.dimensions.map((d, idx) => ({
        id: uuidv7(),
        quoteId,
        key: d.key,
        label: d.label,
        unit: d.unit,
        isDerived: d.isDerived,
        isManualOverride: false,
        formula: d.formula,
        value: d.value,
        displayOrder: idx + 1,
      }))
    );

    await tx.insert(quoteItems).values(
      spec.items.map((it, idx) => {
        const line = spec.financials.lines[idx]!;
        return {
          id: uuidv7(),
          quoteId,
          templateItemId: null,
          productId: null,
          name: it.name,
          conceptType: it.conceptType,
          inclusionRule: 'OBLIGATORIO',
          unit: it.unit,
          formulaUsed: it.formulaUsed,
          baseQuantity: it.quantity,
          applyWaste: false,
          wasteBps: 0,
          quantityWithWaste: it.quantity,
          roundingMode: 'NONE',
          commercialStep: null,
          roundingDecimals: null,
          finalQuantity: line.finalQuantity,
          catalogPurchasePriceMinor: it.catalogPurchasePriceMinor,
          originalUnitPriceMinor: it.unitPriceMinor,
          appliedUnitPriceMinor: it.unitPriceMinor,
          lineDiscountType: 'NONE',
          lineDiscountBps: 0,
          lineDiscountMinor: 0,
          lineGrossMinor: line.lineGrossMinor,
          lineNetMinor: line.lineNetMinor,
          taxAffectation: 'GRAVADO',
          isIncluded: true,
          exclusionReason: null,
          isManual: false,
          isQuantityManual: false,
          isEligibleForGlobalDiscount: true,
          displayOrder: idx + 1,
        };
      })
    );

    await tx.insert(quoteConditions).values({
      id: uuidv7(),
      quoteId,
      title: 'Forma de pago demo',
      body: '50 por ciento al inicio y 50 por ciento contra entrega de obra.',
      displayOrder: 1,
    });

    const half = 670_350;
    await tx.insert(quotePaymentSchedules).values([
      {
        id: uuidv7(),
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        quoteId,
        installmentNumber: 1,
        title: 'Adelanto inicial (50 %)',
        percentageBps: 5000,
        dueAmountMinor: half,
        paidAmountMinor: half,
        dueDateUtc: now,
        status: 'PAGADO',
      },
      {
        id: uuidv7(),
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        quoteId,
        installmentNumber: 2,
        title: 'Saldo contra entrega (50 %)',
        percentageBps: 5000,
        dueAmountMinor: spec.financials.totalFinalMinor - half,
        paidAmountMinor: 0,
        dueDateUtc: validUntil,
        status: 'PENDIENTE',
      },
    ]);

    await tx.insert(financialAccounts).values([
      {
        id: cashAccountId,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        name: 'Caja Chica Obra (Demo)',
        accountType: 'EFECTIVO',
        bankOrProviderName: null,
        accountNumberOrAlias: null,
        currencyIso: 'PEN',
        initialBalanceMinor: 100_000,
        requiresCashSession: true,
        allowOverdraft: false,
        isActive: true,
        displayOrder: 90,
        isDemo: true,
      },
      {
        id: bankAccountId,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        name: 'Banco Principal (Demo)',
        accountType: 'BANCO',
        bankOrProviderName: 'BCP',
        accountNumberOrAlias: '191-DEMO-001',
        currencyIso: 'PEN',
        initialBalanceMinor: 0,
        requiresCashSession: false,
        allowOverdraft: true,
        isActive: true,
        displayOrder: 91,
        isDemo: true,
      },
      {
        id: walletAccountId,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        name: 'Billetera Digital (Demo)',
        accountType: 'BILLETERA_DIGITAL',
        bankOrProviderName: 'Yape / Plin',
        accountNumberOrAlias: '999111222',
        currencyIso: 'PEN',
        initialBalanceMinor: 0,
        requiresCashSession: false,
        allowOverdraft: false,
        isActive: true,
        displayOrder: 92,
        isDemo: true,
      },
    ]);

    const cats = await tx.select().from(cashCategories).where(eq(cashCategories.companyId, companyId));
    let incomeCatId = cats.find((c) => c.movementType === 'INGRESO')?.id;
    if (!incomeCatId) {
      incomeCatId = uuidv7();
      await tx.insert(cashCategories).values({
        id: incomeCatId,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        name: 'Cobro de obra',
        movementType: 'INGRESO',
        isProjectCost: false,
        isSystem: true,
        isActive: true,
      });
    }

    const sers = await tx.select().from(documentSeries).where(eq(documentSeries.companyId, companyId));
    const existingCodes = new Set(sers.map((s) => s.seriesCode));
    const baseSeriesDefs = [
      { documentType: 'BOLETA', seriesCode: 'B001', isDefault: true, isElectronic: true },
      { documentType: 'FACTURA', seriesCode: 'F001', isDefault: true, isElectronic: true },
      { documentType: 'NOTA_CREDITO', seriesCode: 'BC01', isDefault: true, isElectronic: true },
      { documentType: 'NOTA_CREDITO', seriesCode: 'FC01', isDefault: false, isElectronic: true },
      { documentType: 'NOTA_VENTA', seriesCode: 'NV01', isDefault: true, isElectronic: false },
      { documentType: 'RECIBO_ADELANTO', seriesCode: 'RA01', isDefault: true, isElectronic: false },
    ] as const;

    let boletaSeriesId = sers.find((s) => s.documentType === 'BOLETA')?.id ?? '';
    for (const def of baseSeriesDefs) {
      if (!existingCodes.has(def.seriesCode)) {
        const sid = uuidv7();
        if (def.documentType === 'BOLETA' && !boletaSeriesId) boletaSeriesId = sid;
        await tx.insert(documentSeries).values({
          id: sid,
          companyId,
          version: 1,
          createdAtUtc: now,
          updatedAtUtc: now,
          deletedAtUtc: null,
          syncStatus: 'synced',
          documentType: def.documentType,
          seriesCode: def.seriesCode,
          lastCorrelative: def.documentType === 'BOLETA' ? 1 : 0,
          isDefault: def.isDefault,
          isElectronic: def.isElectronic,
          isActive: true,
        });
      }
    }

    const receiptTax = Math.round((half * 1800) / 11800);
    await tx.insert(receipts).values({
      id: receiptId,
      companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'synced',
      documentSeriesId: boletaSeriesId,
      documentType: 'BOLETA',
      seriesCode: 'B001',
      correlative: 9001,
      fullNumber: 'B001-00009001',
      localReceiptCode: 'DEMO-BOL-0001',
      quoteId,
      clientId,
      clientDocumentType: 'DNI',
      clientDocumentNumber: '44556677',
      clientName: 'Cliente Demo - Residencial Los Alamos',
      clientAddress: 'Av. Constructores 450, Lima',
      issuedAtUtc: now,
      dueDateUtc: null,
      currencyIso: 'PEN',
      currencyDecimals: 2,
      taxMode: 'IMPUESTO_INCLUIDO',
      taxRateBps: 1800,
      taxableAmountMinor: half - receiptTax,
      exemptAmountMinor: 0,
      unaffectedAmountMinor: 0,
      discountTotalMinor: 0,
      taxAmountMinor: receiptTax,
      totalAmountMinor: half,
      amountInWords: amountToWords(half, 'PEN'),
      paymentCondition: 'CONTADO',
      status: 'EMITIDO',
      referenceReceiptId: null,
      creditNoteReasonCode: null,
      creditNoteReasonDescription: null,
      voidReason: null,
      voidedAtUtc: null,
      taxStatus: 'ACEPTADO_DEMO',
      hashCode: 'DEMO-HASH-9001',
      qrPayload: `20100070970|03|B001|00009001|${(receiptTax / 100).toFixed(2)}|${(half / 100).toFixed(2)}|${now.slice(0, 10)}|1|44556677|DEMO`,
      snapshotJson: null,
      issuedByUserId: userId,
      isDemo: true,
    });

    await tx.insert(receiptItems).values({
      id: uuidv7(),
      receiptId,
      productId: null,
      quoteItemId: null,
      lineOrder: 1,
      description: 'Adelanto 50 % Techo termoacústico + Drywall (Demo)',
      unit: 'srv',
      quantity: 1,
      unitPriceMinor: half,
      discountMinor: 0,
      taxAffectation: 'GRAVADO',
      taxAmountMinor: receiptTax,
      lineTotalMinor: half,
    });

    await tx.insert(receiptPayments).values({
      id: uuidv7(),
      receiptId,
      financialAccountId: bankAccountId,
      cashMovementId: movId,
      paymentMethod: 'TRANSFERENCIA',
      amountMinor: half,
      tenderedAmountMinor: half,
      changeAmountMinor: 0,
      referenceNumber: 'OP-DEMO-01',
      paidAtUtc: now,
    });

    await tx.insert(cashMovements).values({
      id: movId,
      companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'synced',
      financialAccountId: bankAccountId,
      cashSessionId: null,
      categoryId: incomeCatId,
      movementType: 'INGRESO',
      paymentMethod: 'TRANSFERENCIA',
      amountMinor: half,
      currencyIso: 'PEN',
      exchangeRate: null,
      appliedQuoteAmountMinor: half,
      occurredAtUtc: now,
      description: 'Adelanto demo B001-00009001',
      referenceNumber: 'OP-DEMO-01',
      quoteId,
      quotePaymentScheduleId: null,
      receiptId,
      clientId,
      supplierName: null,
      transferGroupId: null,
      reversalOfMovementId: null,
      reversalReason: null,
      status: 'CONFIRMADO',
      attachmentUrl: null,
      createdByUserId: userId,
      isDemo: true,
    });
  });

  return { quoteId };
}

/**
 * Elimina limpia y exclusivamente registros marcados con isDemo = true.
 */
export async function clearDemoData(companyId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const demoQuotes = await tx
      .select({ id: quotes.id, clientId: quotes.clientId })
      .from(quotes)
      .where(and(eq(quotes.companyId, companyId), eq(quotes.isDemo, true)));
    const demoReceipts = await tx
      .select({ id: receipts.id })
      .from(receipts)
      .where(and(eq(receipts.companyId, companyId), eq(receipts.isDemo, true)));
    const demoTpls = await tx
      .select({ id: serviceTemplates.id })
      .from(serviceTemplates)
      .where(and(eq(serviceTemplates.companyId, companyId), eq(serviceTemplates.isDemo, true)));

    for (const r of demoReceipts) {
      await tx.delete(receiptPayments).where(eq(receiptPayments.receiptId, r.id));
      await tx.delete(receiptItems).where(eq(receiptItems.receiptId, r.id));
    }
    await tx.delete(receipts).where(and(eq(receipts.companyId, companyId), eq(receipts.isDemo, true)));
    await tx.delete(cashMovements).where(and(eq(cashMovements.companyId, companyId), eq(cashMovements.isDemo, true)));
    await tx.delete(financialAccounts).where(and(eq(financialAccounts.companyId, companyId), eq(financialAccounts.isDemo, true)));

    for (const q of demoQuotes) {
      await tx.delete(quotePaymentSchedules).where(eq(quotePaymentSchedules.quoteId, q.id));
      await tx.delete(quoteConditions).where(eq(quoteConditions.quoteId, q.id));
      await tx.delete(quoteItems).where(eq(quoteItems.quoteId, q.id));
      await tx.delete(quoteDimensions).where(eq(quoteDimensions.quoteId, q.id));
    }
    await tx.delete(quotes).where(and(eq(quotes.companyId, companyId), eq(quotes.isDemo, true)));

    for (const t of demoTpls) {
      await tx.delete(templateConditions).where(eq(templateConditions.serviceTemplateId, t.id));
      await tx.delete(templateItems).where(eq(templateItems.serviceTemplateId, t.id));
      await tx.delete(templateVariables).where(eq(templateVariables.serviceTemplateId, t.id));
    }
    await tx.delete(serviceTemplates).where(and(eq(serviceTemplates.companyId, companyId), eq(serviceTemplates.isDemo, true)));

    for (const q of demoQuotes) {
      await tx.delete(clients).where(eq(clients.id, q.clientId));
    }
  });
}
