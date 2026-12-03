import type { ClientDocumentType, DocumentType } from '@/domain/schemas/masters';
import { isValidDni, isValidRuc } from '@/domain/validation/peruDocuments';

export class FiscalValidationError extends Error {
  readonly errorCode: string;

  constructor(errorCode: string, message: string) {
    super(message);
    this.errorCode = errorCode;
  }
}

export const CREDIT_NOTE_REASONS = [
  { code: '01', label: '01 - Anulación de la operación' },
  { code: '02', label: '02 - Anulación por error en el documento tributario' },
  { code: '03', label: '03 - Corrección por error en la descripción' },
  { code: '04', label: '04 - Descuento global' },
  { code: '05', label: '05 - Descuento por ítem' },
  { code: '06', label: '06 - Devolución total' },
  { code: '07', label: '07 - Devolución por ítem' },
  { code: '09', label: '09 - Disminución en el valor' },
] as const;

export function validateReceiptFiscalRules(params: {
  documentType: DocumentType;
  totalAmountMinor: number;
  boletaIdThresholdMinor: number;
  countryCode: string;
  clientDocumentType: ClientDocumentType;
  clientDocumentNumber?: string | null;
  clientName: string;
  quoteId?: string | null;
  quoteTotalFinalMinor?: number | null;
  previouslyInvoicedNetMinor?: number;
  allowOverInvoicingWithReason?: boolean;
  overInvoicingReason?: string | null;
}): void {
  const doc = params.clientDocumentNumber?.trim() ?? '';

  if (params.documentType === 'BOLETA') {
    if (params.totalAmountMinor >= params.boletaIdThresholdMinor) {
      if (params.clientDocumentType === 'SIN_DOCUMENTO' || doc.length === 0) {
        throw new FiscalValidationError(
          'CLIENT_DOCUMENT_REQUIRED_FOR_THRESHOLD',
          'El monto supera el umbral legal de boleta; debes ingresar el documento del cliente.'
        );
      }
      if (params.clientDocumentType === 'DNI' && !isValidDni(doc)) {
        throw new FiscalValidationError('INVALID_CLIENT_DOCUMENT', 'El DNI del cliente debe tener 8 dígitos.');
      }
      if (params.clientDocumentType === 'RUC' && !isValidRuc(doc)) {
        throw new FiscalValidationError('INVALID_TAX_ID_CHECKSUM', 'El RUC del cliente no supera el dígito verificador Módulo 11.');
      }
    }
  } else if (params.documentType === 'FACTURA') {
    if (params.clientDocumentType !== 'RUC' || (params.countryCode === 'PE' && !isValidRuc(doc))) {
      throw new FiscalValidationError(
        'INVALID_TAX_ID_CHECKSUM',
        'La Factura exige un RUC válido de 11 dígitos con dígito verificador correcto.'
      );
    }
  } else if (params.documentType === 'RECIBO_ADELANTO') {
    if (!params.quoteId) {
      throw new FiscalValidationError('QUOTE_REQUIRED_FOR_ADVANCE', 'El Recibo de Adelanto debe vincularse a un presupuesto.');
    }
  }

  if (params.quoteId && params.quoteTotalFinalMinor !== null && params.quoteTotalFinalMinor !== undefined && params.documentType !== 'NOTA_CREDITO') {
    const prev = params.previouslyInvoicedNetMinor ?? 0;
    if (prev + params.totalAmountMinor > params.quoteTotalFinalMinor) {
      if (!params.allowOverInvoicingWithReason || !params.overInvoicingReason?.trim()) {
        throw new FiscalValidationError(
          'QUOTE_OVER_INVOICING_FORBIDDEN',
          'El monto acumulado facturado supera el total del presupuesto.'
        );
      }
    }
  }
}
