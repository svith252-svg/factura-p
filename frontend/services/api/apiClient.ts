import { uuidv7 } from 'uuidv7';
import { Platform } from 'react-native';

import { getSessionItem, removeSessionItem, setSessionItem } from '@/services/api/sessionStorage';
import type {
  AuthUser,
  IndustryCatalogItem,
  RegisterCompanyRequest,
  RegisterCompanyResponse,
  RucLookup,
} from '@/services/api/contracts';

const ACCESS_TOKEN_KEY = 'facturalo.accessToken';
const REFRESH_TOKEN_KEY = 'facturalo.refreshToken';
const USER_PROFILE_KEY = 'facturalo.userProfile';
const DEVICE_ID_KEY = 'facturalo.deviceId';

export type StoredUserProfile = AuthUser;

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

export async function getOrCreateDeviceId(): Promise<string> {
  const current = await getSessionItem(DEVICE_ID_KEY);
  if (current) return current;
  const created = uuidv7();
  await setSessionItem(DEVICE_ID_KEY, created);
  return created;
}

export async function loadStoredSession(): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
  user: StoredUserProfile | null;
}> {
  const [accessToken, refreshToken, userRaw] = await Promise.all([
    getSessionItem(ACCESS_TOKEN_KEY),
    getSessionItem(REFRESH_TOKEN_KEY),
    getSessionItem(USER_PROFILE_KEY),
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
  const writes = [
    setSessionItem(ACCESS_TOKEN_KEY, auth.accessToken),
    setSessionItem(USER_PROFILE_KEY, JSON.stringify(auth.user)),
  ];
  if (Platform.OS === 'web') {
    writes.push(removeSessionItem(REFRESH_TOKEN_KEY));
  } else {
    writes.push(setSessionItem(REFRESH_TOKEN_KEY, auth.refreshToken));
  }
  await Promise.all(writes);
}

export async function clearStoredSession(): Promise<void> {
  await Promise.all([
    removeSessionItem(ACCESS_TOKEN_KEY),
    removeSessionItem(REFRESH_TOKEN_KEY),
    removeSessionItem(USER_PROFILE_KEY),
  ]);
}

let refreshPromise: Promise<string | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setOnSessionExpired(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  headers?: Record<string, string>;
  skipAuth?: boolean;
  signal?: AbortSignal;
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

async function sendApiRequest(path: string, options: ApiRequestOptions): Promise<Response> {
  const { method = 'GET', body, formData, headers: requestHeaders, skipAuth = false, signal } = options;
  const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  const execute = async (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = { ...requestHeaders };
    const isMultipart = Boolean(formData) || (typeof FormData !== 'undefined' && body instanceof FormData);
    if (!isMultipart) {
      headers['Content-Type'] ??= 'application/json';
    }
    if (Platform.OS === 'web') {
      headers['X-FacturaP-Client'] = 'web';
    }
    if (!skipAuth && token) {
      headers.Authorization = `Bearer ${token}`;
    }

    return fetch(url, {
      method,
      headers,
      body: formData ?? (
        typeof FormData !== 'undefined' && body instanceof FormData
          ? body
          : body !== undefined
            ? JSON.stringify(body)
            : undefined
      ),
      signal,
      credentials: Platform.OS === 'web' ? 'include' : 'same-origin',
    });
  };

  let token = skipAuth ? null : await getSessionItem(ACCESS_TOKEN_KEY);
  let response = await execute(token);

  if (response.status === 401 && !skipAuth && !signal?.aborted) {
    const renewed = await refreshAccessToken();
    if (renewed) {
      response = await execute(renewed);
    }
  }
  return response;
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const refreshToken = await getSessionItem(REFRESH_TOKEN_KEY);
    if (!refreshToken && Platform.OS !== 'web') return null;

    const deviceId = await getOrCreateDeviceId();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (Platform.OS === 'web') {
      headers['X-FacturaP-Client'] = 'web';
    }
    const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ refreshToken: refreshToken ?? '', deviceId }),
      credentials: Platform.OS === 'web' ? 'include' : 'same-origin',
    });

    if (response.status === 204) {
      await clearStoredSession();
      sessionExpiredHandler?.();
      return null;
    }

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

export async function restoreStoredSession(): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
  user: StoredUserProfile | null;
}> {
  let session = await loadStoredSession();
  if (!session.accessToken && Platform.OS === 'web') {
    try {
      await refreshAccessToken();
    } catch (error) {
      console.warn('[Auth] No se pudo restaurar la sesión web desde la cookie.', error);
    }
    session = await loadStoredSession();
  }
  return session;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const response = await sendApiRequest(path, options);
  if (!response.ok) {
    throw await parseApiError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function apiRequestFile(path: string): Promise<{ blob: Blob; fileName: string }> {
  const response = await sendApiRequest(path, { headers: { Accept: '*/*' } });
  if (!response.ok) {
    throw await parseApiError(response);
  }

  const disposition = response.headers.get('content-disposition') ?? '';
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plainName = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  let fileName = plainName ?? 'descarga';
  if (encodedName) {
    try {
      fileName = decodeURIComponent(encodedName);
    } catch {
      fileName = encodedName;
    }
  }
  return { blob: await response.blob(), fileName };
}

export async function switchCompany(companyId: string): Promise<AuthResponseDto> {
  const auth = await apiRequest<AuthResponseDto>('/auth/switch-company', {
    method: 'POST',
    body: { companyId },
  });
  await saveStoredSession(auth);
  return auth;
}

export async function lookupRuc(ruc: string): Promise<RucLookup> {
  return apiRequest<RucLookup>(
    `/onboarding/lookup-ruc/${encodeURIComponent(ruc)}`,
    { method: 'POST', skipAuth: true },
  );
}

export async function lookupDni(dni: string): Promise<{ dni: string; name: string }> {
  return apiRequest<{ dni: string; name: string }>(
    `/onboarding/lookup-dni/${encodeURIComponent(dni)}`,
    { method: 'POST' },
  );
}

export async function getIndustryCatalog(): Promise<IndustryCatalogItem[]> {
  return apiRequest<IndustryCatalogItem[]>('/onboarding/industries', {
    skipAuth: true,
  });
}

export async function registerCompany(
  request: RegisterCompanyRequest,
): Promise<RegisterCompanyResponse> {
  return apiRequest<RegisterCompanyResponse>(
    '/onboarding/register-company',
    { method: 'POST', body: request, skipAuth: true },
  );
}
