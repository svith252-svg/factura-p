using Quotes.Application.Abstractions;
using Quotes.Application.Common;

namespace Quotes.Application.Features.Media;

public sealed record MediaUploadResponse(string Url, string ContentType, long SizeBytes);
public sealed record StoredMediaFile(Stream Content, string ContentType);

/// <summary>
/// Valida extension, tamano y firma binaria real (magic bytes) antes de delegar al almacenamiento.
/// </summary>
public sealed class MediaUploadService
{
    public const long MaxFileSizeBytes = 5 * 1024 * 1024;
    private static readonly HashSet<string> AllowedFolders = new(StringComparer.Ordinal) { "logos", "signatures", "vouchers" };
    private static readonly Dictionary<string, string> ExtensionToMime = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
        [".webp"] = "image/webp"
    };

    private readonly IFileStorageService _storage;

    public MediaUploadService(IFileStorageService storage)
    {
        _storage = storage;
    }

    public async Task<MediaUploadResponse> UploadAsync(
        Guid companyId,
        Stream fileStream,
        string originalFileName,
        long length,
        string folder,
        CancellationToken ct)
    {
        var cleanFolder = (folder ?? string.Empty).Trim().ToLowerInvariant();
        if (!AllowedFolders.Contains(cleanFolder))
        {
            throw AppException.BadRequest("INVALID_MEDIA_FOLDER", "La carpeta de destino no es valida (usa logos, signatures o vouchers).");
        }

        if (companyId == Guid.Empty)
        {
            throw AppException.Unauthorized("COMPANY_REQUIRED", "No se pudo identificar la empresa activa.");
        }

        if (length <= 0 || length > MaxFileSizeBytes)
        {
            throw AppException.BadRequest("INVALID_FILE_SIZE", "El archivo debe pesar entre 1 byte y 5 MB.");
        }

        var extension = Path.GetExtension(originalFileName ?? string.Empty).ToLowerInvariant();
        if (!ExtensionToMime.TryGetValue(extension, out var mimeType))
        {
            throw AppException.BadRequest("INVALID_FILE_EXTENSION", "Solo se permiten imagenes JPG, PNG o WebP.");
        }

        await using var buffer = new MemoryStream();
        await fileStream.CopyToAsync(buffer, ct);
        if (buffer.Length == 0 || buffer.Length > MaxFileSizeBytes)
        {
            throw AppException.BadRequest("INVALID_FILE_SIZE", "El archivo debe pesar entre 1 byte y 5 MB.");
        }

        var bytes = buffer.GetBuffer();
        if (!MatchesMagicBytes(extension, bytes, (int)buffer.Length))
        {
            throw AppException.BadRequest("INVALID_FILE_CONTENT", "El contenido real del archivo no coincide con la extension de imagen declarada.");
        }

        buffer.Position = 0;
        var fileName = await _storage.SavePrivateAsync(buffer, companyId, cleanFolder, extension, ct);
        var url = $"/uploads/{companyId:D}/{cleanFolder}/{fileName}";
        return new MediaUploadResponse(url, mimeType, buffer.Length);
    }

    public async Task<StoredMediaFile?> OpenPrivateAsync(
        Guid companyId,
        string folder,
        string fileName,
        CancellationToken ct)
    {
        if (companyId == Guid.Empty)
        {
            throw AppException.BadRequest("INVALID_COMPANY_ID", "La empresa solicitada no es valida.");
        }

        var cleanFolder = (folder ?? string.Empty).Trim().ToLowerInvariant();
        if (!AllowedFolders.Contains(cleanFolder))
        {
            throw AppException.BadRequest("INVALID_MEDIA_FOLDER", "La carpeta solicitada no es valida.");
        }

        var safeFileName = fileName ?? string.Empty;
        var extension = Path.GetExtension(safeFileName).ToLowerInvariant();
        if (!ExtensionToMime.TryGetValue(extension, out var mimeType)
            || !string.Equals(Path.GetFileName(safeFileName), safeFileName, StringComparison.Ordinal)
            || !Guid.TryParseExact(Path.GetFileNameWithoutExtension(safeFileName), "N", out var fileId)
            || !string.Equals(safeFileName, $"{fileId:N}{extension}", StringComparison.OrdinalIgnoreCase))
        {
            throw AppException.BadRequest("INVALID_MEDIA_FILE", "El archivo solicitado no es valido.");
        }

        var stream = await _storage.OpenPrivateReadAsync(companyId, cleanFolder, safeFileName, ct);
        return stream is null ? null : new StoredMediaFile(stream, mimeType);
    }

    private static bool MatchesMagicBytes(string extension, byte[] data, int length)
    {
        if (extension is ".jpg" or ".jpeg")
        {
            return length >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF;
        }

        if (extension == ".png")
        {
            return length >= 8
                   && data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47
                   && data[4] == 0x0D && data[5] == 0x0A && data[6] == 0x1A && data[7] == 0x0A;
        }

        if (extension == ".webp")
        {
            return length >= 12
                   && data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F'
                   && data[8] == 'W' && data[9] == 'E' && data[10] == 'B' && data[11] == 'P';
        }

        return false;
    }
}
