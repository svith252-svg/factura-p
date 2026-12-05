import type { DocumentPickerAsset } from 'expo-document-picker';

type NativeFilePart = { uri: string; name: string; type: string };
type NativeFormData = FormData & {
  append(name: string, value: NativeFilePart): void;
};

export function appendUpload(form: FormData, asset: DocumentPickerAsset): void {
  (form as NativeFormData).append('file', {
    uri: asset.uri,
    name: asset.name || 'upload',
    type: asset.mimeType || 'application/octet-stream',
  });
}
