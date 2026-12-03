using FluentAssertions;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.DagValidator;
using Quotes.Domain.Services.Financial;
using Quotes.Domain.Services.FormulaEngine;

namespace Quotes.Tests.Unit;

public sealed class Phase2DomainTests
{
    [Fact]
    public void Ast_CeilStep_DebeRedondearAlSiguienteMultiploDeSeis()
    {
        var result = AstFormulaEvaluator.Evaluate("CEIL_STEP(46.90 * 1.10, 6)", new Dictionary<string, decimal>());
        result.Should().Be(54m);
    }

    [Fact]
    public void Ast_IfPerezoso_NoDebeEvaluarDivisionPorCeroEnRamaNoElegida()
    {
        var vars = new Dictionary<string, decimal> { ["ancho"] = 4m, ["largo"] = 6m };
        var result = AstFormulaEvaluator.Evaluate("IF(ancho > 5, ancho * largo / 0, 10)", vars);
        result.Should().Be(10m);
    }

    [Fact]
    public void Ast_DivisionPorCeroEIdentificadorDesconocido_DebenLanzarErroresExactos()
    {
        var vars = new Dictionary<string, decimal> { ["ancho"] = 4m };
        Action divZero = () => AstFormulaEvaluator.Evaluate("ancho / 0", vars);
        divZero.Should().Throw<DomainException>().Where(e => e.ErrorCode == "DIVISION_BY_ZERO");

        Action evalExpr = () => AstFormulaEvaluator.Evaluate("eval + 1", vars);
        evalExpr.Should().Throw<DomainException>().Where(e => e.ErrorCode == "UNKNOWN_IDENTIFIER");

        Action processExpr = () => AstFormulaEvaluator.Evaluate("process * 2", vars);
        processExpr.Should().Throw<DomainException>().Where(e => e.ErrorCode == "UNKNOWN_IDENTIFIER");
    }

    [Fact]
    public void Dag_CicloTresNodos_DebeDetectarCicloConNombresExactos()
    {
        var a = Guid.NewGuid();
        var b = Guid.NewGuid();
        var c = Guid.NewGuid();

        Action act = () => DagCycleDetector.SortTopologically(
            [new DagNode(a, "A", 1), new DagNode(b, "B", 2), new DagNode(c, "C", 3)],
            [new DagEdge(a, b), new DagEdge(b, c), new DagEdge(c, a)]);

        act.Should().Throw<DomainException>()
            .Where(e => e.ErrorCode == "CIRCULAR_DEPENDENCY_DETECTED"
                        && e.Message.Contains("A") && e.Message.Contains("B") && e.Message.Contains("C"));
    }

    [Fact]
    public void Dag_SeleccionParcialConCantidadManual_DebeProtegerManualYAvisarRecalculo()
    {
        var puertasId = Guid.NewGuid();
        var bisagrasId = Guid.NewGuid();
        var cerraduraId = Guid.NewGuid();

        var items = new List<CascadeItemState>
        {
            new() { Id = puertasId, Name = "Puertas", DisplayOrder = 1, Formula = "num_puertas", BaseQuantity = 2m, IsIncluded = true },
            new() { Id = bisagrasId, Name = "Bisagras", DisplayOrder = 2, BaseQuantity = 6m, IsIncluded = true },
            new() { Id = cerraduraId, Name = "Cerradura", DisplayOrder = 3, BaseQuantity = 3m, IsIncluded = true, IsQuantityManual = true }
        };

        var edges = new List<CascadeEdge>
        {
            new(puertasId, bisagrasId, "OBLIGATORIA", "origen_cantidad * 3", "AUTO_EXCLUDE"),
            new(puertasId, cerraduraId, "OBLIGATORIA", "origen_cantidad * 1", "AUTO_EXCLUDE")
        };

        var result = DagCycleDetector.EvaluateCascade(items, edges, new Dictionary<string, decimal> { ["num_puertas"] = 1m });

        var bisagras = result.Single(x => x.Id == bisagrasId);
        var cerradura = result.Single(x => x.Id == cerraduraId);

        bisagras.BaseQuantity.Should().Be(3m);
        bisagras.HasPendingRecalcWarning.Should().BeFalse();

        cerradura.BaseQuantity.Should().Be(3m);
        cerradura.HasPendingRecalcWarning.Should().BeTrue();
        cerradura.SuggestedQuantity.Should().Be(1m);
    }

    [Fact]
    public void Finanzas_DescuentoGlobalYTransporteNoElegibleConIgvAnadido_DebeCalcularExacto()
    {
        var calc = FinancialCalculator.Calculate(new QuoteCalculationInput(
            [
                new LineCalculationInput(Guid.NewGuid(), 1m, false, 0, RoundingMode.NONE, null, null, 100_000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, true),
                new LineCalculationInput(Guid.NewGuid(), 1m, false, 0, RoundingMode.NONE, null, null, 20_000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, false)
            ],
            DiscountType.PERCENT,
            1000, // 10%
            0,
            TaxMode.IMPUESTO_ANADIDO,
            1800));

        calc.GlobalDiscountMinor.Should().Be(10_000);
        calc.TaxableBaseMinor.Should().Be(110_000);
        calc.TaxAmountMinor.Should().Be(19_800);
        calc.TotalFinalMinor.Should().Be(129_800);
    }

    [Fact]
    public void Finanzas_ImpuestoIncluido18PorCiento_DebeDesglosarBaseYIgv()
    {
        var calc = FinancialCalculator.Calculate(new QuoteCalculationInput(
            [
                new LineCalculationInput(Guid.NewGuid(), 1m, false, 0, RoundingMode.NONE, null, null, 118_000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, true)
            ],
            DiscountType.NONE,
            0,
            0,
            TaxMode.IMPUESTO_INCLUIDO,
            1800));

        calc.TaxableBaseMinor.Should().Be(100_000);
        calc.TaxAmountMinor.Should().Be(18_000);
        calc.TotalFinalMinor.Should().Be(118_000);
    }

    [Fact]
    public void Finanzas_MonedaSinDecimalesClp_DebeMantenerEnterosExactos()
    {
        var calc = FinancialCalculator.Calculate(new QuoteCalculationInput(
            [
                new LineCalculationInput(Guid.NewGuid(), 1m, false, 0, RoundingMode.NONE, null, null, 45_000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, true)
            ],
            DiscountType.NONE,
            0,
            0,
            TaxMode.SIN_IMPUESTO,
            0));

        calc.TotalFinalMinor.Should().Be(45_000);
    }
}
