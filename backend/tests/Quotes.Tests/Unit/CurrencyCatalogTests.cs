using FluentAssertions;
using Quotes.Domain.Services.Validation;

namespace Quotes.Tests.Unit;

public sealed class CurrencyCatalogTests
{
    [Theory]
    [InlineData("PEN", 2)]
    [InlineData("USD", 2)]
    [InlineData("CLP", 0)]
    [InlineData("COP", 0)]
    public void GetDecimals_DebeRetornarDecimalesExactos(string iso, int decimales)
    {
        CurrencyCatalog.IsSupported(iso).Should().BeTrue();
        CurrencyCatalog.GetDecimals(iso).Should().Be(decimales);
    }

    [Fact]
    public void IsSupported_MonedaDesconocida_DebeRetornarFalse()
    {
        CurrencyCatalog.IsSupported("XYZ").Should().BeFalse();
    }
}
