using FluentAssertions;
using Quotes.Domain.Services.Validation;

namespace Quotes.Tests.Unit;

public sealed class PeruDocumentValidatorTests
{
    [Theory]
    [InlineData("45678912", true)]
    [InlineData("00000000", true)]
    [InlineData("1234567", false)]
    [InlineData("123456789", false)]
    [InlineData("4567891A", false)]
    [InlineData(null, false)]
    public void IsValidDni_DebeValidarOchoDigitos(string? dni, bool esperado)
    {
        PeruDocumentValidator.IsValidDni(dni).Should().Be(esperado);
    }

    [Theory]
    [InlineData("20601234565", true)]
    [InlineData("20100070970", true)]  // RUC real SUNAT
    [InlineData("10456789124", true)]
    [InlineData("20100070971", false)] // digito verificador alterado
    [InlineData("30100070970", false)] // prefijo invalido
    [InlineData("2010007097", false)]  // longitud invalida
    [InlineData(null, false)]
    public void IsValidRuc_DebeValidarModulo11YPrefijos(string? ruc, bool esperado)
    {
        PeruDocumentValidator.IsValidRuc(ruc).Should().Be(esperado);
    }

    [Theory]
    [InlineData("987654321", true)]
    [InlineData("+51 987 654 321", true)]
    [InlineData("51987654321", true)]
    [InlineData("887654321", false)]
    [InlineData("98765432", false)]
    [InlineData(null, false)]
    public void IsValidMobile_DebeValidarNueveDigitosIniciandoEnNueve(string? celular, bool esperado)
    {
        PeruDocumentValidator.IsValidMobile(celular).Should().Be(esperado);
    }
}
