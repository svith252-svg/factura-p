using System.Net;
using System.Net.Sockets;

namespace Quotes.Api.Services;

public static class PublicWebhookAddressConnector
{
    public static async ValueTask<Stream> ConnectAsync(
        SocketsHttpConnectionContext context,
        CancellationToken cancellationToken)
    {
        var addresses = await Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, cancellationToken);
        if (addresses.Length == 0 || addresses.Any(address => !IsPublicAddress(address)))
        {
            throw new HttpRequestException("El destino webhook resolvió a una dirección IP no pública.");
        }

        SocketException? lastSocketError = null;
        foreach (var address in addresses)
        {
            var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp)
            {
                NoDelay = true
            };
            try
            {
                await socket.ConnectAsync(new IPEndPoint(address, context.DnsEndPoint.Port), cancellationToken);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch (SocketException exception)
            {
                lastSocketError = exception;
                socket.Dispose();
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        }

        throw new HttpRequestException("No se pudo conectar con el destino webhook.", lastSocketError);
    }

    internal static bool IsPublicAddress(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        var bytes = address.GetAddressBytes();
        if (address.AddressFamily == AddressFamily.InterNetwork)
        {
            return !Matches(bytes, [0], 8) &&
                   !Matches(bytes, [10], 8) &&
                   !Matches(bytes, [100, 64], 10) &&
                   !Matches(bytes, [127], 8) &&
                   !Matches(bytes, [169, 254], 16) &&
                   !Matches(bytes, [172, 16], 12) &&
                   !Matches(bytes, [192, 0, 0], 24) &&
                   !Matches(bytes, [192, 0, 2], 24) &&
                   !Matches(bytes, [192, 88, 99], 24) &&
                   !Matches(bytes, [192, 168], 16) &&
                   !Matches(bytes, [198, 18], 15) &&
                   !Matches(bytes, [198, 51, 100], 24) &&
                   !Matches(bytes, [203, 0, 113], 24) &&
                   bytes[0] < 224;
        }

        if (address.AddressFamily != AddressFamily.InterNetworkV6 ||
            (bytes[0] & 0xE0) != 0x20)
        {
            return false;
        }

        return !(bytes[0] == 0x20 && bytes[1] == 0x01 && bytes[2] == 0x0D && bytes[3] == 0xB8) &&
               !(bytes[0] == 0x20 && bytes[1] == 0x01 && bytes[2] <= 0x01) &&
               !(bytes[0] == 0x20 && bytes[1] == 0x02);
    }

    private static bool Matches(byte[] address, byte[] network, int prefixLength)
    {
        var fullBytes = prefixLength / 8;
        var remainingBits = prefixLength % 8;
        for (var index = 0; index < fullBytes; index++)
        {
            if (address[index] != network[index])
            {
                return false;
            }
        }

        if (remainingBits == 0)
        {
            return true;
        }

        var mask = (byte)(0xFF << (8 - remainingBits));
        return (address[fullBytes] & mask) == (network[fullBytes] & mask);
    }
}
