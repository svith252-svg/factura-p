import * as SecureStore from 'expo-secure-store';

export async function getSessionItem(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}

export async function setSessionItem(key: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(key, value);
}

export async function removeSessionItem(key: string): Promise<void> {
  await SecureStore.deleteItemAsync(key);
}
