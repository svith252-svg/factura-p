namespace Quotes.Domain.Common;

/// <summary>
/// Violacion de una regla de negocio del dominio. El codigo es estable para el cliente movil.
/// </summary>
public sealed class DomainException : Exception
{
    public string ErrorCode { get; }

    public DomainException(string errorCode, string message) : base(message)
    {
        ErrorCode = errorCode;
    }
}
