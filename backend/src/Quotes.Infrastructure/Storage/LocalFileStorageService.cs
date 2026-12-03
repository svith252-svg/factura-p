using Microsoft.AspNetCore.Hosting;
using Quotes.Application.Abstractions;
using Quotes.Domain.Common;

namespace Quotes.Infrastructure.Storage;

/// <summary>
/// Almacenamiento local en wwwroot/uploads/{companyId}/{folder}/{uuidv7}{ext} para entorno de desarrollo.
/// </summary>
public sealed class LocalFileStorageService : IFileStorageService
{
    private readonly IWebHostEnvironment _env;
    private readonly ICurrentUser _currentUser;

    public LocalFileStorageService(IWebHostEnvironment env, ICurrentUser currentUser)
    {
        _env = env;
        _currentUser = currentUser;
    }

    public async Task<string> SaveAsync(Stream content, string folder, string extension, CancellationToken cancellationToken)
    {
        var companyId = _currentUser.CompanyId ?? throw new InvalidOperationException("CompanyId requerido para guardar archivos.");
        var webRoot = string.IsNullOrWhiteSpace(_env.WebRootPath)
            ? Path.Combine(_env.ContentRootPath, "wwwroot")
            : _env.WebRootPath;

        var fileName = $"{EntityBase.NewId():N}{extension}";
        var relativeDirectory = Path.Combine("uploads", companyId.ToString("N"), folder);
        var fullDirectory = Path.Combine(webRoot, relativeDirectory);
        Directory.CreateDirectory(fullDirectory);

        var fullPath = Path.Combine(fullDirectory, fileName);
        await using var file = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await content.CopyToAsync(file, cancellationToken);

        return $"/uploads/{companyId:N}/{folder}/{fileName}";
    }
}
