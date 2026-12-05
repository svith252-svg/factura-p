namespace Quotes.Domain.Enums;

public enum UserRole
{
    Admin,
    Cotizador,
    Cajero,
    Lectura
}

public enum PlatformRole
{
    None,
    PlatformAdmin
}

public enum IndustryCode
{
    CONSTRUCCION,
    SALUD,
    EDUCACION,
    COMERCIO,
    SERVICIOS,
    ALIMENTOS,
    DEPORTE,
    SEGURIDAD,
    TRANSPORTE,
    MANUFACTURA
}

public enum CompanyStatus
{
    ACTIVA,
    SUSPENDIDA,
    PRUEBA
}

public enum SunatEnvironment
{
    BETA,
    PRODUCCION
}

public enum OutboxStatus
{
    PENDIENTE,
    PROCESANDO,
    COMPLETADO,
    FALLIDO
}

public enum PaymentLinkStatus
{
    PENDIENTE,
    PAGADO,
    EXPIRADO,
    CANCELADO
}

public enum WebhookDeliveryStatus
{
    PENDIENTE,
    PROCESANDO,
    ENTREGADO,
    FALLIDO
}

public enum TaxMode
{
    SIN_IMPUESTO,
    IMPUESTO_ANADIDO,
    IMPUESTO_INCLUIDO
}

public enum TaxAffectation
{
    GRAVADO,
    EXONERADO,
    INAFECTO
}

public enum DocumentType
{
    BOLETA,
    FACTURA,
    NOTA_VENTA,
    RECIBO_ADELANTO,
    NOTA_CREDITO,
    NOTA_DEBITO,
    GUIA_REMISION
}

public enum ClientDocumentType
{
    SIN_DOCUMENTO,
    DNI,
    RUC,
    CARNET_EXTRANJERIA,
    PASAPORTE
}

public enum ConceptType
{
    MATERIAL,
    MANO_DE_OBRA,
    TRANSPORTE,
    HERRAMIENTA,
    GASTO,
    OTRO
}

public enum InclusionRule
{
    OBLIGATORIO,
    OPCIONAL,
    INDEPENDIENTE,
    CONDICIONAL,
    DEPENDIENTE
}

public enum RoundingMode
{
    NONE,
    CEIL_INT,
    CEIL_STEP,
    FIXED_DECIMALS
}

public enum DiscountType
{
    NONE,
    PERCENT,
    FIXED
}

public enum QuoteStatus
{
    BORRADOR,
    EMITIDO,
    ENVIADO,
    ACEPTADO,
    RECHAZADO,
    VENCIDO,
    ANULADO
}

public enum PaymentScheduleStatus
{
    PENDIENTE,
    PARCIAL,
    PAGADO,
    VENCIDO
}

public enum FinancialAccountType
{
    EFECTIVO,
    BANCO,
    BILLETERA_DIGITAL,
    TARJETA_POS
}

public enum CashSessionStatus
{
    ABIERTA,
    EN_ARQUEO,
    CERRADA
}

public enum CashMovementType
{
    INGRESO,
    EGRESO,
    TRANSFERENCIA_SALIDA,
    TRANSFERENCIA_ENTRADA,
    AJUSTE_SOBRANTE,
    AJUSTE_FALTANTE
}

public enum CashMovementStatus
{
    CONFIRMADO,
    EXTORNADO
}

public enum PaymentMethod
{
    EFECTIVO,
    TRANSFERENCIA,
    YAPE_PLIN,
    TARJETA,
    DEPOSITO,
    OTRO
}

public enum PaymentCondition
{
    CONTADO,
    CREDITO
}

public enum ReceiptStatus
{
    BORRADOR,
    PENDIENTE_EMISION_OFICIAL,
    EMITIDO,
    ANULADO,
    ANULADO_POR_NC
}

public enum TaxStatus
{
    NO_APLICA,
    PENDIENTE_SYNC,
    EMITIDO_INTERNO,
    ENVIADO_FISCAL,
    ACEPTADO_FISCAL,
    RECHAZADO_FISCAL,
    PENDIENTE_ENVIO,
    ENVIANDO,
    OBSERVADO_FISCAL
}
