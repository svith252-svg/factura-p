const inMemorySession = new Map<string, string>();
const legacyTokenKeys = [
  'facturalo.accessToken',
  'facturalo.refreshToken',
  'facturalo.userProfile',
];

if (typeof window !== 'undefined') {
  try {
    legacyTokenKeys.forEach((key) => window.localStorage.removeItem(key));
  } catch (error) {
    console.error('[Auth] No se pudieron eliminar tokens heredados de localStorage.', error);
    throw error;
  }
}

export async function getSessionItem(key: string): Promise<string | null> {
  return inMemorySession.get(key) ?? null;
}

export async function setSessionItem(key: string, value: string): Promise<void> {
  inMemorySession.set(key, value);
}

export async function removeSessionItem(key: string): Promise<void> {
  inMemorySession.delete(key);
}
