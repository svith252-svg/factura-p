using System.Net;
using System.Net.Mail;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;

namespace Quotes.Infrastructure.Messaging;

public sealed class SmtpEmailSender : IEmailSender
{
    private readonly IConfiguration _configuration;

    public SmtpEmailSender(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        var host = _configuration["SMTP_HOST"];
        if (string.IsNullOrWhiteSpace(host))
        {
            throw new AppException(
                StatusCodes.Status503ServiceUnavailable,
                "SMTP_NOT_CONFIGURED",
                "Configura SMTP_HOST antes de enviar correos.");
        }

        var sender = _configuration["SMTP_FROM"];
        var portValue = _configuration["SMTP_PORT"];
        var useSslValue = _configuration["SMTP_USE_SSL"];
        var user = _configuration["SMTP_USER"];
        var password = _configuration["SMTP_PASSWORD"];

        if (string.IsNullOrWhiteSpace(sender)
            || !int.TryParse(portValue, out var port)
            || port is < 1 or > 65535
            || !bool.TryParse(useSslValue, out var useSsl)
            || (string.IsNullOrWhiteSpace(user) != string.IsNullOrWhiteSpace(password)))
        {
            throw new AppException(
                StatusCodes.Status503ServiceUnavailable,
                "SMTP_CONFIGURATION_INVALID",
                "La configuración SMTP está incompleta o no es válida.");
        }

        using var mail = new MailMessage(sender, message.Recipient)
        {
            Subject = message.Subject,
            Body = message.Body,
            SubjectEncoding = System.Text.Encoding.UTF8,
            BodyEncoding = System.Text.Encoding.UTF8,
            IsBodyHtml = false
        };

        foreach (var attachment in message.Attachments)
        {
            var content = new MemoryStream(attachment.Content, writable: false);
            mail.Attachments.Add(new Attachment(content, attachment.FileName, attachment.ContentType));
        }

        using var client = new SmtpClient(host, port)
        {
            EnableSsl = useSsl,
            Timeout = 30000
        };
        if (!string.IsNullOrWhiteSpace(user))
        {
            client.Credentials = new NetworkCredential(user, password);
        }

        await client.SendMailAsync(mail, cancellationToken);
    }
}
