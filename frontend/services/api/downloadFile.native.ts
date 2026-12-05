import { File as ExpoFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function downloadFile(blob: Blob, fileName: string): Promise<void> {
  const safeFileName = fileName.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_') || 'descarga';
  const file = new ExpoFile(Paths.cache, safeFileName);
  await file.write(new Uint8Array(await blob.arrayBuffer()));
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('No hay una aplicación disponible para compartir o guardar el archivo.');
  }
  await Sharing.shareAsync(file.uri, { dialogTitle: `Guardar ${safeFileName}` });
}
