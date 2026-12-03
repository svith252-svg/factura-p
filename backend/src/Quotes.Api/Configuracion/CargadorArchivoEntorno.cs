namespace Quotes.Api.Configuracion;

/// <summary>
/// Carga variables desde un archivo .env hacia el entorno del proceso antes de construir la aplicacion.
/// </summary>
public static class CargadorArchivoEntorno
{
    private const int NivelesMaximosBusqueda = 6;

    /// <summary>
    /// Busca el archivo .env desde el directorio actual o el directorio base y registra sus variables no vacias.
    /// </summary>
    public static void Cargar()
    {
        var rutaArchivo = BuscarArchivoEntorno(Directory.GetCurrentDirectory())
            ?? BuscarArchivoEntorno(AppContext.BaseDirectory);

        if (rutaArchivo is null)
        {
            return;
        }

        foreach (var lineaCruda in File.ReadAllLines(rutaArchivo))
        {
            var linea = lineaCruda.Trim();
            if (string.IsNullOrEmpty(linea) || linea.StartsWith('#'))
            {
                continue;
            }

            var indiceIgual = linea.IndexOf('=');
            if (indiceIgual <= 0)
            {
                continue;
            }

            var clave = linea[..indiceIgual].Trim();
            if (string.IsNullOrEmpty(clave))
            {
                continue;
            }

            // Respeta variables definidas previamente en el entorno del sistema operativo o en pruebas.
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable(clave)))
            {
                continue;
            }

            var valor = LimpiarComillas(linea[(indiceIgual + 1)..].Trim());
            if (string.IsNullOrWhiteSpace(valor))
            {
                continue;
            }

            Environment.SetEnvironmentVariable(clave, valor);
        }
    }

    private static string? BuscarArchivoEntorno(string directorioInicial)
    {
        var directorioActual = new DirectoryInfo(directorioInicial);
        for (var nivel = 0; nivel < NivelesMaximosBusqueda && directorioActual is not null; nivel++)
        {
            var candidato = Path.Combine(directorioActual.FullName, ".env");
            if (File.Exists(candidato))
            {
                return candidato;
            }

            directorioActual = directorioActual.Parent;
        }

        return null;
    }

    private static string LimpiarComillas(string valor)
    {
        if (valor.Length >= 2 &&
            ((valor.StartsWith('"') && valor.EndsWith('"')) ||
             (valor.StartsWith('\'') && valor.EndsWith('\''))))
        {
            return valor[1..^1];
        }

        return valor;
    }
}
