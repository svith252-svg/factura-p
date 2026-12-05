using System.Globalization;
using System.Text;
using Quotes.Domain.Entities.Auth;

namespace Quotes.Application.Common;

internal static class CompanySlugResolver
{
    public static string Resolve(Company company)
    {
        if (!string.IsNullOrWhiteSpace(company.Slug))
        {
            return company.Slug;
        }

        var normalizedName = company.Name
            .Normalize(NormalizationForm.FormD)
            .ToLowerInvariant();
        var slug = new StringBuilder(normalizedName.Length);
        var pendingSeparator = false;
        foreach (var character in normalizedName)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(character) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            if (char.IsLetterOrDigit(character))
            {
                if (pendingSeparator && slug.Length > 0)
                {
                    slug.Append('-');
                }

                slug.Append(character);
                pendingSeparator = false;
            }
            else
            {
                pendingSeparator = true;
            }
        }

        if (slug.Length == 0)
        {
            slug.Append("empresa");
        }

        return $"{slug}-{company.Id.ToString("N")[..8]}";
    }
}
