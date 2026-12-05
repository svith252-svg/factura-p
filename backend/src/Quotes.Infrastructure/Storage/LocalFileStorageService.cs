using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Quotes.Application.Abstractions;
using Quotes.Domain.Common;

namespace Quotes.Infrastructure.Storage;

public sealed class LocalFileStorageService : IFileStorageService
{
    private static readonly HashSet<string> AllowedFolders = new(StringComparer.Ordinal)
    {
        "logos", "signatures", "vouchers", "fiscal"
    };

    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".xml", ".zip"
    };

    private readonly string _privateRoot;
    private readonly string _legacyUploadsRoot;

    public LocalFileStorageService(IWebHostEnvironment env, IConfiguration configuration)
    {
        var webRoot = string.IsNullOrWhiteSpace(env.WebRootPath)
            ? Path.Combine(env.ContentRootPath, "wwwroot")
            : env.WebRootPath;
        var configuredRoot = configuration["FileStorage:LocalRoot"];
        _privateRoot = Path.GetFullPath(string.IsNullOrWhiteSpace(configuredRoot)
            ? Path.Combine(env.ContentRootPath, "App_Data", "private-uploads")
            : configuredRoot);
        _legacyUploadsRoot = Path.GetFullPath(Path.Combine(webRoot, "uploads"));

        var fullWebRoot = Path.GetFullPath(webRoot).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        if (_privateRoot.Equals(fullWebRoot, StringComparison.OrdinalIgnoreCase)
            || _privateRoot.StartsWith(fullWebRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("El almacenamiento privado debe estar fuera de WebRootPath.");
        }
    }

    public async Task<string> SavePrivateAsync(
        Stream content,
        Guid companyId,
        string folder,
        string extension,
        CancellationToken cancellationToken)
    {
        var fileName = $"{EntityBase.NewId():N}{extension}";
        ValidatePathParts(companyId, folder, fileName);
        var fullDirectory = Path.Combine(_privateRoot, companyId.ToString("N"), folder);
        Directory.CreateDirectory(fullDirectory);

        var fullPath = GetFullPath(_privateRoot, companyId, folder, fileName);
        await using var file = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await content.CopyToAsync(file, cancellationToken);

        return fileName;
    }

    public Task<Stream?> OpenPrivateReadAsync(
        Guid companyId,
        string folder,
        string fileName,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        ValidatePathParts(companyId, folder, fileName);

        var privatePath = GetFullPath(_privateRoot, companyId, folder, fileName);
        var path = File.Exists(privatePath)
            ? privatePath
            : GetFullPath(_legacyUploadsRoot, companyId, folder, fileName);
        if (!File.Exists(path))
        {
            return Task.FromResult<Stream?>(null);
        }

        Stream stream = new FileStream(
            path,
            FileMode.Open,
            FileAccess.Read,
            FileShare.Read,
            81920,
            FileOptions.Asynchronous | FileOptions.SequentialScan);
        return Task.FromResult<Stream?>(stream);
    }

    private static void ValidatePathParts(Guid companyId, string folder, string fileName)
    {
        if (companyId == Guid.Empty || !AllowedFolders.Contains(folder))
        {
            throw new ArgumentException("La empresa o carpeta de almacenamiento no es valida.");
        }

        var extension = Path.GetExtension(fileName);
        var id = Path.GetFileNameWithoutExtension(fileName);
        if (!string.Equals(Path.GetFileName(fileName), fileName, StringComparison.Ordinal)
            || !AllowedExtensions.Contains(extension)
            || !Guid.TryParseExact(id, "N", out _))
        {
            throw new ArgumentException("El nombre de archivo no es valido.");
        }
    }

    private static string GetFullPath(string root, Guid companyId, string folder, string fileName)
    {
        var fullRoot = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var path = Path.GetFullPath(Path.Combine(fullRoot, companyId.ToString("N"), folder, fileName));
        if (!path.StartsWith(fullRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("La ruta solicitada esta fuera del almacenamiento.");
        }

        return path;
    }
}
