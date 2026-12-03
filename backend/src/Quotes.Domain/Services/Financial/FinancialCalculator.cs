using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Services.Financial;

public sealed record LineCalculationInput(
    Guid Id,
    decimal BaseQuantity,
    bool ApplyWaste,
    int WasteBps,
    RoundingMode RoundingMode,
    decimal? CommercialStep,
    int? RoundingDecimals,
    long UnitPriceMinor,
    DiscountType LineDiscountType,
    int LineDiscountBps,
    long LineDiscountFixedMinor,
    TaxAffectation TaxAffectation,
    bool IsIncluded,
    bool IsEligibleForGlobalDiscount);

public sealed record LineCalculationOutput(
    Guid Id,
    decimal BaseQuantity,
    decimal QuantityWithWaste,
    decimal WasteAdditionalQty,
    decimal FinalQuantity,
    long LineGrossMinor,
    long LineDiscountMinor,
    long LineNetMinor,
    TaxAffectation TaxAffectation,
    bool IsIncluded,
    bool IsEligibleForGlobalDiscount);

public sealed record QuoteCalculationInput(
    IReadOnlyList<LineCalculationInput> Lines,
    DiscountType GlobalDiscountType,
    int GlobalDiscountBps,
    long GlobalDiscountFixedMinor,
    TaxMode TaxMode,
    int TaxRateBps);

public sealed record QuoteCalculationOutput(
    IReadOnlyList<LineCalculationOutput> Lines,
    long EligibleSubtotalMinor,
    long NonEligibleChargesMinor,
    long LineDiscountTotalMinor,
    long GlobalDiscountMinor,
    long TaxableNetMinor,
    long ExemptNetMinor,
    long UnaffectedNetMinor,
    long TaxableBaseMinor,
    long TaxAmountMinor,
    long TotalFinalMinor);

/// <summary>
/// Motor financiero unico en unidades menores (long / BIGINT) con redondeo Half-Away-From-Zero.
/// Secuencia exacta de 8 pasos de la Seccion 5.3 de PRD.md.
/// </summary>
public static class FinancialCalculator
{
    public static QuoteCalculationOutput Calculate(QuoteCalculationInput input)
    {
        var lineOutputs = new List<LineCalculationOutput>(input.Lines.Count);
        long eligibleSubtotal = 0;
        long nonEligibleCharges = 0;
        long lineDiscountTotal = 0;

        var bucketsBeforeGlobal = new Dictionary<TaxAffectation, long>
        {
            [TaxAffectation.GRAVADO] = 0,
            [TaxAffectation.EXONERADO] = 0,
            [TaxAffectation.INAFECTO] = 0
        };
        var nonEligibleBuckets = new Dictionary<TaxAffectation, long>
        {
            [TaxAffectation.GRAVADO] = 0,
            [TaxAffectation.EXONERADO] = 0,
            [TaxAffectation.INAFECTO] = 0
        };

        foreach (var line in input.Lines)
        {
            if (line.BaseQuantity < 0m)
            {
                throw new DomainException("NEGATIVE_QUANTITY_FORBIDDEN", "La cantidad base no puede ser negativa.");
            }
            if (line.UnitPriceMinor < 0)
            {
                throw new DomainException("NEGATIVE_PRICE_FORBIDDEN", "El precio unitario no puede ser negativo.");
            }

            // 1-2. Cantidad base + Merma (4 decimales)
            var baseQty = RoundAway(line.BaseQuantity, 4);
            decimal qtyWithWaste = baseQty;
            decimal wasteAdditional = 0m;

            if (line.ApplyWaste && line.WasteBps > 0)
            {
                qtyWithWaste = RoundAway(baseQty * (1m + (line.WasteBps / 10000m)), 4);
                wasteAdditional = qtyWithWaste - baseQty;
            }

            // 3. Redondeo comercial
            var finalQty = ApplyCommercialRounding(qtyWithWaste, line.RoundingMode, line.CommercialStep, line.RoundingDecimals);

            // 4. Importe bruto de linea en entero menor
            var lineGrossMinor = RoundToLong(finalQty * line.UnitPriceMinor);

            // 5. Descuento por linea
            long lineDiscountMinor = line.LineDiscountType switch
            {
                DiscountType.NONE => 0,
                DiscountType.PERCENT => RoundToLong(lineGrossMinor * (line.LineDiscountBps / 10000m)),
                DiscountType.FIXED => line.LineDiscountFixedMinor,
                _ => 0
            };

            if (lineDiscountMinor < 0 || lineDiscountMinor > lineGrossMinor)
            {
                throw new DomainException("INVALID_LINE_DISCOUNT", "El descuento de linea no puede ser negativo ni superar el importe bruto.");
            }

            var lineNetMinor = lineGrossMinor - lineDiscountMinor;

            lineOutputs.Add(new LineCalculationOutput(
                line.Id,
                baseQty,
                qtyWithWaste,
                wasteAdditional,
                finalQty,
                lineGrossMinor,
                lineDiscountMinor,
                lineNetMinor,
                line.TaxAffectation,
                line.IsIncluded,
                line.IsEligibleForGlobalDiscount));

            if (!line.IsIncluded) continue;

            lineDiscountTotal += lineDiscountMinor;

            // 6. Subtotales elegibles vs gastos no elegibles (ej. TRANSPORTE)
            if (line.IsEligibleForGlobalDiscount)
            {
                eligibleSubtotal += lineNetMinor;
                bucketsBeforeGlobal[line.TaxAffectation] += lineNetMinor;
            }
            else
            {
                nonEligibleCharges += lineNetMinor;
                nonEligibleBuckets[line.TaxAffectation] += lineNetMinor;
            }
        }

        // 7. Descuento global sobre eligibleSubtotalMinor y prorrateo con ajuste +-1
        long globalDiscountMinor = input.GlobalDiscountType switch
        {
            DiscountType.NONE => 0,
            DiscountType.PERCENT => RoundToLong(eligibleSubtotal * (input.GlobalDiscountBps / 10000m)),
            DiscountType.FIXED => input.GlobalDiscountFixedMinor,
            _ => 0
        };

        if (globalDiscountMinor < 0 || globalDiscountMinor > eligibleSubtotal)
        {
            throw new DomainException("INVALID_GLOBAL_DISCOUNT", "El descuento global no puede ser negativo ni superar el subtotal elegible.");
        }

        var discountPerBucket = ProrateGlobalDiscount(globalDiscountMinor, eligibleSubtotal, bucketsBeforeGlobal);

        var taxableNet = (bucketsBeforeGlobal[TaxAffectation.GRAVADO] - discountPerBucket[TaxAffectation.GRAVADO])
                         + nonEligibleBuckets[TaxAffectation.GRAVADO];
        var exemptNet = (bucketsBeforeGlobal[TaxAffectation.EXONERADO] - discountPerBucket[TaxAffectation.EXONERADO])
                        + nonEligibleBuckets[TaxAffectation.EXONERADO];
        var unaffectedNet = (bucketsBeforeGlobal[TaxAffectation.INAFECTO] - discountPerBucket[TaxAffectation.INAFECTO])
                            + nonEligibleBuckets[TaxAffectation.INAFECTO];

        // 8. Calculo de impuestos
        long taxableBase;
        long taxAmount;
        long totalFinal;

        switch (input.TaxMode)
        {
            case TaxMode.SIN_IMPUESTO:
                taxableBase = taxableNet;
                taxAmount = 0;
                totalFinal = taxableNet + exemptNet + unaffectedNet;
                break;

            case TaxMode.IMPUESTO_ANADIDO:
                taxableBase = taxableNet;
                taxAmount = RoundToLong(taxableNet * (input.TaxRateBps / 10000m));
                totalFinal = taxableNet + exemptNet + unaffectedNet + taxAmount;
                break;

            case TaxMode.IMPUESTO_INCLUIDO:
                taxableBase = RoundToLong((decimal)taxableNet * 10000m / (10000m + input.TaxRateBps));
                taxAmount = taxableNet - taxableBase;
                totalFinal = taxableNet + exemptNet + unaffectedNet;
                break;

            default:
                throw new DomainException("INVALID_TAX_MODE", "Tratamiento fiscal no soportado.");
        }

        return new QuoteCalculationOutput(
            lineOutputs,
            eligibleSubtotal,
            nonEligibleCharges,
            lineDiscountTotal,
            globalDiscountMinor,
            taxableNet,
            exemptNet,
            unaffectedNet,
            taxableBase,
            taxAmount,
            totalFinal);
    }

    private static decimal ApplyCommercialRounding(decimal qty, RoundingMode mode, decimal? step, int? decimals)
    {
        return mode switch
        {
            RoundingMode.NONE => qty,
            RoundingMode.CEIL_INT => Math.Ceiling(qty),
            RoundingMode.CEIL_STEP => step is > 0m
                ? Math.Ceiling(qty / step.Value) * step.Value
                : throw new DomainException("INVALID_COMMERCIAL_STEP", "El paso comercial debe ser mayor a cero."),
            RoundingMode.FIXED_DECIMALS => RoundAway(qty, Math.Clamp(decimals ?? 2, 0, 4)),
            _ => qty
        };
    }

    private static Dictionary<TaxAffectation, long> ProrateGlobalDiscount(
        long globalDiscountMinor,
        long eligibleSubtotal,
        IReadOnlyDictionary<TaxAffectation, long> buckets)
    {
        var result = new Dictionary<TaxAffectation, long>
        {
            [TaxAffectation.GRAVADO] = 0,
            [TaxAffectation.EXONERADO] = 0,
            [TaxAffectation.INAFECTO] = 0
        };

        if (globalDiscountMinor == 0 || eligibleSubtotal == 0) return result;

        long assigned = 0;
        TaxAffectation? largestBucket = null;
        long largestAmount = -1;

        foreach (var (aff, amount) in buckets)
        {
            if (amount <= 0) continue;
            var share = RoundToLong((decimal)globalDiscountMinor * amount / eligibleSubtotal);
            result[aff] = share;
            assigned += share;

            if (amount > largestAmount)
            {
                largestAmount = amount;
                largestBucket = aff;
            }
        }

        var remainder = globalDiscountMinor - assigned;
        if (remainder != 0 && largestBucket.HasValue)
        {
            result[largestBucket.Value] += remainder;
        }

        return result;
    }

    private static decimal RoundAway(decimal value, int decimals) =>
        Math.Round(value, decimals, MidpointRounding.AwayFromZero);

    private static long RoundToLong(decimal value) =>
        (long)Math.Round(value, 0, MidpointRounding.AwayFromZero);
}
