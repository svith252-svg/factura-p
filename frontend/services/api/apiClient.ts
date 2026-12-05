import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { uuidv7 } from 'uuidv7';

import type { UserRole } from '@/domain/schemas/masters';

const ACCESS_TOKEN_KEY = 'facturalo.accessToken';
const REFRESH_TOKEN_KEY = 'facturalo.refreshToken';
const USER_PROFILE_KEY = 'facturalo.userProfile';
const DEVICE_ID_KEY = 'facturalo.deviceId';

export interface StoredUserProfile {
  id: string;
  companyId: string;
  companyName: string;
  email: string;
  fullName: string;
  role: UserRole;
  isSuperAdmin?: boolean;
  companies?: Array<{
    companyId: string;
    companyName: string;
    role: UserRole;
    isDefault: boolean;
  }>;
}

export interface AuthResponseDto {
  accessToken: string;
  accessTokenExpiresAtUtc: string;
  refreshToken: string;
  refreshTokenExpiresAtUtc: string;
  user: StoredUserProfile;
}

export class ApiError extends Error {
  readonly status: number;
  readonly errorCode: string;
  readonly errors?: Record<string, string[]>;

  constructor(status: number, errorCode: string, message: string, errors?: Record<string, string[]>) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
    this.errors = errors;
  }
}

export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured && configured.length > 0) {
    return configured.replace(/\/+$/, '');
  }
  return 'http://localhost:5151/api/v1';
}

async function getSecureItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function setSecureItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteSecureItem(key: string): Promise<void> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function getOrCreateDeviceId(): Promise<string> {
  const current = await getSecureItem(DEVICE_ID_KEY);
  if (current) return current;
  const created = uuidv7();
  await setSecureItem(DEVICE_ID_KEY, created);
  return created;
}

export async function loadStoredSession(): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
  user: StoredUserProfile | null;
}> {
  const [accessToken, refreshToken, userRaw] = await Promise.all([
    getSecureItem(ACCESS_TOKEN_KEY),
    getSecureItem(REFRESH_TOKEN_KEY),
    getSecureItem(USER_PROFILE_KEY),
  ]);

  let user: StoredUserProfile | null = null;
  if (userRaw) {
    try {
      user = JSON.parse(userRaw) as StoredUserProfile;
    } catch {
      user = null;
    }
  }
  return { accessToken, refreshToken, user };
}

export async function saveStoredSession(auth: AuthResponseDto): Promise<void> {
  await Promise.all([
    setSecureItem(ACCESS_TOKEN_KEY, auth.accessToken),
    setSecureItem(REFRESH_TOKEN_KEY, auth.refreshToken),
    setSecureItem(USER_PROFILE_KEY, JSON.stringify(auth.user)),
  ]);
}

export async function clearStoredSession(): Promise<void> {
  await Promise.all([
    deleteSecureItem(ACCESS_TOKEN_KEY),
    deleteSecureItem(REFRESH_TOKEN_KEY),
    deleteSecureItem(USER_PROFILE_KEY),
  ]);
}

let refreshPromise: Promise<string | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setOnSessionExpired(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

async function parseApiError(response: Response): Promise<ApiError> {
  let errorCode = `HTTP_${response.status}`;
  let message = 'No se pudo completar la solicitud con el servidor.';
  let errors: Record<string, string[]> | undefined;

  try {
    const body = (await response.json()) as {
      errorCode?: string;
      detail?: string;
      title?: string;
      errors?: Record<string, string[]>;
    };
    if (body.errorCode) errorCode = body.errorCode;
    if (body.detail) message = body.detail;
    else if (body.title) message = body.title;
    if (body.errors) errors = body.errors;
  } catch {
    // Respuesta sin cuerpo JSON valido.
  }

  return new ApiError(response.status, errorCode, message, errors);
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const refreshToken = await getSecureItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) return null;

    const deviceId = await getOrCreateDeviceId();
    const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken, deviceId }),
    });

    if (!response.ok) {
      await clearStoredSession();
      sessionExpiredHandler?.();
      return null;
    }

    const auth = (await response.json()) as AuthResponseDto;
    await saveStoredSession(auth);
    return auth.accessToken;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    formData?: FormData;
    skipAuth?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const { method = 'GET', body, formData, skipAuth = false, signal } = options;
  const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  const execute = async (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (!formData) {
      headers['Content-Type'] = 'application/json';
    }
    if (!skipAuth && token) {
      headers.Authorization = `Bearer ${token}`;
    }

    return fetch(url, {
      method,
      headers,
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal,
    });
  };

  let token = skipAuth ? null : await getSecureItem(ACCESS_TOKEN_KEY);
  let response = await execute(token);

  if (response.status === 401 && !skipAuth && !signal?.aborted) {
    const renewed = await refreshAccessToken();
    if (renewed) {
      response = await execute(renewed);
    }
  }

  if (!response.ok) {
    throw await parseApiError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
