import type {
  AuthSession,
  IndustryCatalogItem,
  RegisterCompanyRequest,
  RegisterCompanyResponse,
  RucLookup,
} from "@/core/api/contracts";

const apiBaseUrl = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  (process.env.NODE_ENV === "development" ? "http://localhost:5151/api/v1" : "")
).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let accessToken: string | null = null;
let currentSession: AuthSession | null = null;
let refreshRequest: Promise<AuthSession | null> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toApiError(status: number, body: unknown): ApiError {
  if (!isRecord(body)) {
    return new ApiError(status, "REQUEST_FAILED", "No se pudo completar la solicitud.");
  }
  const code =
    typeof body.code === "string"
      ? body.code
      : typeof body.errorCode === "string"
        ? body.errorCode
        : "REQUEST_FAILED";
  const message =
    typeof body.message === "string"
      ? body.message
      : typeof body.detail === "string"
        ? body.detail
        : "No se pudo completar la solicitud.";
  return new ApiError(status, code, message);
}

async function readJson(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return null;
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

async function readSession(response: Response): Promise<AuthSession> {
  const body = await readJson(response);
  if (!response.ok) throw toApiError(response.status, body);
  if (
    !isRecord(body) ||
    typeof body.accessToken !== "string" ||
    typeof body.accessTokenExpiresAtUtc !== "string" ||
    !isRecord(body.user) ||
    typeof body.user.id !== "string" ||
    typeof body.user.companyId !== "string" ||
    typeof body.user.companyName !== "string" ||
    typeof body.user.email !== "string" ||
    typeof body.user.fullName !== "string" ||
    typeof body.user.role !== "string" ||
    typeof body.user.isSuperAdmin !== "boolean" ||
    !Array.isArray(body.user.companies)
  ) {
    throw new ApiError(
      502,
      "AUTH_RESPONSE_INVALID",
      "El servicio de autenticación devolvió una respuesta inválida.",
    );
  }

  const session: AuthSession = {
    accessToken: body.accessToken,
    accessTokenExpiresAtUtc: body.accessTokenExpiresAtUtc,
    user: {
      id: body.user.id,
      companyId: body.user.companyId,
      companyName: body.user.companyName,
      email: body.user.email,
      fullName: body.user.fullName,
      role: body.user.role,
      isSuperAdmin: body.user.isSuperAdmin,
      companies: body.user.companies.map((company: unknown) => {
        if (
          !isRecord(company) ||
          typeof company.companyId !== "string" ||
          typeof company.companyName !== "string" ||
          typeof company.slug !== "string" ||
          (typeof company.ruc !== "string" && company.ruc !== null) ||
          typeof company.industryCode !== "string" ||
          typeof company.role !== "string" ||
          typeof company.isDefault !== "boolean"
        ) {
          throw new ApiError(
            502,
            "AUTH_RESPONSE_INVALID",
            "El servicio de autenticación devolvió una lista de empresas inválida.",
          );
        }
        return {
          companyId: company.companyId,
          companyName: company.companyName,
          slug: company.slug,
          ruc: company.ruc,
          industryCode: company.industryCode,
          role: company.role,
          isDefault: company.isDefault,
        };
      }),
    },
  };
  accessToken = session.accessToken;
  currentSession = session;
  return session;
}

function apiUrl(path: string): string {
  if (!apiBaseUrl) {
    throw new ApiError(
      0,
      "API_BASE_URL_NOT_CONFIGURED",
      "Configura NEXT_PUBLIC_API_BASE_URL para conectar con el servicio.",
    );
  }
  const normalizedPath = path.replace(/^\/+/, "");
  if (!normalizedPath || normalizedPath.split("/").includes("..")) {
    throw new Error("API paths must be relative to the configured API base URL.");
  }
  return `${apiBaseUrl}/${normalizedPath}`;
}

async function requestSession(
  route: "login" | "refresh" | "switch-company",
  body?: unknown,
  token?: string,
): Promise<AuthSession> {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`/api/auth/${route}`, {
    method: "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
  });
  return readSession(response);
}

export async function login(email: string, password: string): Promise<AuthSession> {
  return requestSession("login", { email, password, companyId: null, deviceId: null });
}

export async function refreshSession(): Promise<AuthSession | null> {
  if (refreshRequest) return refreshRequest;
  refreshRequest = requestSession("refresh")
    .catch((error: unknown) => {
      accessToken = null;
      currentSession = null;
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    })
    .finally(() => {
      refreshRequest = null;
    });
  return refreshRequest;
}

export async function getCurrentSession(): Promise<AuthSession | null> {
  if (currentSession) return currentSession;
  return refreshSession();
}

export async function switchCompany(companyId: string): Promise<AuthSession> {
  let session = await getCurrentSession();
  if (!session) {
    throw new ApiError(401, "SESSION_EXPIRED", "La sesión ha expirado.");
  }
  try {
    return await requestSession("switch-company", { companyId }, session.accessToken);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    session = await refreshSession();
    if (!session) {
      throw new ApiError(401, "SESSION_EXPIRED", "La sesión ha expirado.");
    }
    return requestSession("switch-company", { companyId }, session.accessToken);
  }
}

export async function logout(): Promise<void> {
  try {
    let token = accessToken;
    if (!token) {
      token = (await refreshSession())?.accessToken ?? null;
    }
    const response = await fetch("/api/auth/logout", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
    const body = await readJson(response);
    if (!response.ok) throw toApiError(response.status, body);
  } finally {
    accessToken = null;
    currentSession = null;
  }
}

async function readApiResponse<T>(response: Response): Promise<T> {
  const body = await readJson(response);
  if (!response.ok) throw toApiError(response.status, body);
  return body as T;
}

async function sendAuthenticated(path: string, init: RequestInit): Promise<Response> {
  let session = await getCurrentSession();
  if (!session) {
    throw new ApiError(401, "SESSION_EXPIRED", "La sesión ha expirado.");
  }

  const send = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetch(apiUrl(path), {
      ...init,
      headers,
      credentials: "omit",
      cache: "no-store",
    });
  };

  let response: Response;
  try {
    response = await send(session.accessToken);
  } catch {
    throw new ApiError(
      0,
      "API_UNAVAILABLE",
      "No se pudo conectar con el servicio. Verifica la conexión e inténtalo nuevamente.",
    );
  }

  if (response.status !== 401) return response;

  session = await refreshSession();
  if (!session) {
    throw new ApiError(401, "SESSION_EXPIRED", "La sesión ha expirado.");
  }
  try {
    response = await send(session.accessToken);
  } catch {
    throw new ApiError(
      0,
      "API_UNAVAILABLE",
      "No se pudo conectar con el servicio. Verifica la conexión e inténtalo nuevamente.",
    );
  }
  if (response.status === 401) {
    accessToken = null;
    currentSession = null;
    throw new ApiError(401, "SESSION_EXPIRED", "La sesión ha expirado.");
  }
  return response;
}

export async function apiRequestFile(
  path: string,
  init: RequestInit = {},
): Promise<{ blob: Blob; fileName: string }> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "*/*");
  const response = await sendAuthenticated(path, { ...init, headers });
  if (!response.ok) {
    throw toApiError(response.status, await readJson(response));
  }

  const disposition = response.headers.get("content-disposition") ?? "";
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plainName = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  const fileName = encodedName
    ? decodeURIComponent(encodedName)
    : plainName ?? "descarga";
  return { blob: await response.blob(), fileName };
}

export async function publicRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      headers,
      credentials: "omit",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      "API_UNAVAILABLE",
      "No se pudo conectar con el servicio. Verifica la conexión e inténtalo nuevamente.",
    );
  }
  return readApiResponse<T>(response);
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  return readApiResponse<T>(await sendAuthenticated(path, { ...init, headers }));
}

export async function lookupRuc(ruc: string): Promise<RucLookup> {
  return publicRequest<RucLookup>(
    `onboarding/lookup-ruc/${encodeURIComponent(ruc)}`,
    { method: "POST" },
  );
}

export async function getIndustryCatalog(): Promise<IndustryCatalogItem[]> {
  return publicRequest<IndustryCatalogItem[]>("onboarding/industries", {
    method: "GET",
  });
}

export async function registerCompany(
  request: RegisterCompanyRequest,
): Promise<RegisterCompanyResponse> {
  return publicRequest<RegisterCompanyResponse>("onboarding/register-company", {
    method: "POST",
    body: JSON.stringify(request),
  });
}
