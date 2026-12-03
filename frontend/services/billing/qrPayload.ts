import { getCurrencyDecimals } from '@/domain/currency';
import type { ClientDocumentType, DocumentType } from '@/domain/schemas/masters';

export function getStandardDocumentCode(type: DocumentType): string {
  switch (type) {
    case 'BOLETA':
      return '03';
    case 'FACTURA':
      return '01';
    case 'NOTA_CREDITO':
      return '07';
    case 'NOTA_VENTA':
      return 'NV';
    case 'RECIBO_ADELANTO':
      return 'RA';
  }
}

export function getClientDocumentTypeCode(type: ClientDocumentType): string {
  switch (type) {
    case 'DNI':
      return '1';
    case 'RUC':
      return '6';
    case 'CARNET_EXTRANJERIA':
      return '4';
    case 'PASAPORTE':
      return '7';
    case 'SIN_DOCUMENTO':
      return '0';
  }
}

export function buildQrPayload(params: {
  issuerTaxId: string;
  documentType: DocumentType;
  seriesCode: string;
  correlative: number;
  currencyIso: string;
  taxAmountMinor: number;
  totalAmountMinor: number;
  issuedAtUtc: string;
  clientDocType: ClientDocumentType;
  clientDocumentNumber?: string | null;
  hashCode: string;
}): string {
  const decimals = getCurrencyDecimals(params.currencyIso);
  const scale = decimals === 0 ? 1 : 10 ** decimals;
  const docCode = getStandardDocumentCode(params.documentType);
  const correlativePadded = String(params.correlative).padStart(8, '0');
  const taxStr = (params.taxAmountMinor / scale).toFixed(decimals);
  const totalStr = (params.totalAmountMinor / scale).toFixed(decimals);
  const dateStr = params.issuedAtUtc.slice(0, 10);
  const clientTypeCode = getClientDocumentTypeCode(params.clientDocType);
  const clientDoc = params.clientDocumentNumber?.trim() || '00000000';
  const hashShort = params.hashCode.length > 12 ? params.hashCode.slice(0, 12) : params.hashCode;

  return `${params.issuerTaxId}|${docCode}|${params.seriesCode}|${correlativePadded}|${taxStr}|${totalStr}|${dateStr}|${clientTypeCode}|${clientDoc}|${hashShort}`;
}
