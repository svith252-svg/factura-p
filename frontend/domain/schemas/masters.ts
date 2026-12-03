import { z } from 'zod';
import { CURRENCY_CATALOG } from '@/domain/currency';
import { isValidDni, isValidMobile, isValidRuc } from '@/domain/validation/peruDocuments';

export const USER_ROLES = ['Admin', 'Cotizador', 'Cajero', 'Lectura'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const CLIENT_DOCUMENT_TYPES = [
  'SIN_DOCUMENTO',
  'DNI',
  'RUC',
  'CARNET_EXTRANJERIA',
  'PASAPORTE',
] as const;
export type ClientDocumentType = (typeof CLIENT_DOCUMENT_TYPES)[number];

export const TAX_MODES = ['SIN_IMPUESTO', 'IMPUESTO_ANADIDO', 'IMPUESTO_INCLUIDO'] as const;
export type TaxMode = (typeof TAX_MODES)[number];

export const TAX_AFFECTATIONS = ['GRAVADO', 'EXONERADO', 'INAFECTO'] as const;
export type TaxAffectation = (typeof TAX_AFFECTATIONS)[number];

export const DOCUMENT_TYPES = ['BOLETA', 'FACTURA', 'NOTA_VENTA', 'RECIBO_ADELANTO', 'NOTA_CREDITO'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Ingresa tu correo.').email('El correo no tiene un formato válido.'),
  password: z.string().min(1, 'Ingresa tu contraseña.'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const clientSchema = z
  .object({
    documentType: z.enum(CLIENT_DOCUMENT_TYPES),
    documentNumber: z.string().trim().optional().nullable(),
    name: z.string().trim().min(1, 'El nombre del cliente es obligatorio.').max(200, 'Máximo 200 caracteres.'),
    phone: z.string().trim().optional().nullable(),
    email: z.string().trim().optional().nullable(),
    address: z.string().trim().max(300, 'Máximo 300 caracteres.').optional().nullable(),
    notes: z.string().trim().max(1000, 'Máximo 1000 caracteres.').optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const doc = data.documentNumber?.trim() ?? '';
    if (data.documentType === 'DNI' && !isValidDni(doc)) {
      ctx.addIssue({ code: 'custom', path: ['documentNumber'], message: 'El DNI debe tener 8 dígitos.' });
    } else if (data.documentType === 'RUC' && !isValidRuc(doc)) {
      ctx.addIssue({
        code: 'custom',
        path: ['documentNumber'],
        message: 'El RUC debe tener 11 dígitos y dígito verificador válido.',
      });
    } else if (
      (data.documentType === 'CARNET_EXTRANJERIA' || data.documentType === 'PASAPORTE') &&
      doc.length === 0
    ) {
      ctx.addIssue({ code: 'custom', path: ['documentNumber'], message: 'Ingresa el número de documento.' });
    }

    if (data.phone && data.phone.trim().length > 0 && !isValidMobile(data.phone)) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'El celular debe tener 9 dígitos e iniciar con 9.' });
    }

    if (data.email && data.email.trim().length > 0) {
      const emailCheck = z.string().email().safeParse(data.email.trim());
      if (!emailCheck.success) {
        ctx.addIssue({ code: 'custom', path: ['email'], message: 'El correo no tiene un formato válido.' });
      }
    }
  });

export type ClientFormValues = z.infer<typeof clientSchema>;

export const categorySchema = z.object({
  name: z.string().trim().min(1, 'El nombre de la categoría es obligatorio.').max(120),
  description: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean(),
});

export type CategoryFormValues = z.infer<typeof categorySchema>;

export const productSchema = z.object({
  categoryId: z.string().optional().nullable(),
  code: z.string().trim().max(50).optional().nullable(),
  name: z.string().trim().min(1, 'El nombre del producto es obligatorio.').max(200),
  description: z.string().trim().max(1000).optional().nullable(),
  unit: z.string().trim().min(1, 'La unidad es obligatoria.').max(20),
  purchasePriceMinor: z.number().int().min(0, 'El precio de compra no puede ser negativo.'),
  salePriceMinor: z.number().int().min(0, 'El precio de venta no puede ser negativo.'),
  taxAffectation: z.enum(TAX_AFFECTATIONS),
  defaultWasteBps: z.number().int().min(0).max(10000),
  commercialYield: z.number().positive('Debe ser mayor a cero.').optional().nullable(),
  commercialStep: z.number().positive('Debe ser mayor a cero.').optional().nullable(),
  isActive: z.boolean(),
});

export type ProductFormValues = z.infer<typeof productSchema>;

export const businessProfileSchema = z
  .object({
    tradeName: z.string().trim().min(1, 'El nombre comercial es obligatorio.').max(200),
    legalName: z.string().trim().min(1, 'La razón social es obligatoria.').max(200),
    taxIdLabel: z.string().trim().min(1, 'La etiqueta fiscal es obligatoria.').max(20),
    taxIdNumber: z.string().trim().min(1, 'El número fiscal es obligatorio.').max(20),
    logoUrl: z.string().optional().nullable(),
    signatureUrl: z.string().optional().nullable(),
    phone: z.string().trim().max(30).optional().nullable(),
    whatsApp: z.string().trim().max(30).optional().nullable(),
    email: z.string().trim().optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
    website: z.string().trim().max(200).optional().nullable(),
    managerName: z.string().trim().max(150).optional().nullable(),
    managerTitle: z.string().trim().max(150).optional().nullable(),
    brandPrimaryHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Usa un color hexadecimal #RRGGBB.'),
    countryCode: z.string().regex(/^[A-Z]{2}$/, 'Código de país de 2 letras mayúsculas.'),
    currencyIso: z.string().refine((val) => val in CURRENCY_CATALOG, 'Moneda no soportada.'),
    taxMode: z.enum(TAX_MODES),
    taxRateBps: z.number().int().min(0).max(10000),
    boletaIdThresholdMinor: z.number().int().min(0),
    ticketWidthMm: z.union([z.literal(58), z.literal(80)]),
  })
  .superRefine((data, ctx) => {
    if (data.countryCode === 'PE' && !isValidRuc(data.taxIdNumber)) {
      ctx.addIssue({ code: 'custom', path: ['taxIdNumber'], message: 'El RUC del negocio no es válido.' });
    }
    if (data.email && data.email.trim().length > 0 && !z.string().email().safeParse(data.email.trim()).success) {
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'El correo no tiene un formato válido.' });
    }
  });

export type BusinessProfileFormValues = z.infer<typeof businessProfileSchema>;

export const documentSeriesSchema = z.object({
  documentType: z.enum(DOCUMENT_TYPES),
  seriesCode: z.string().regex(/^[A-Z0-9]{4}$/, 'Debe tener 4 caracteres en mayúsculas o dígitos (ej. B001).'),
  isDefault: z.boolean(),
  isElectronic: z.boolean(),
  isActive: z.boolean(),
});

export type DocumentSeriesFormValues = z.infer<typeof documentSeriesSchema>;

export const commercialConditionSchema = z.object({
  title: z.string().trim().min(1, 'El título es obligatorio.').max(150),
  body: z.string().trim().min(1, 'El detalle de la condición es obligatorio.').max(4000),
  displayOrder: z.number().int().min(0),
  isDefault: z.boolean(),
  isActive: z.boolean(),
});

export type CommercialConditionFormValues = z.infer<typeof commercialConditionSchema>;
