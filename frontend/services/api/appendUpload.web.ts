import type { DocumentPickerAsset } from 'expo-document-picker';

export function appendUpload(form: FormData, asset: DocumentPickerAsset): void {
  if (!asset.file) {
    throw new Error('El navegador no entregó el archivo seleccionado.');
  }
  form.append('file', asset.file, asset.name);
}
