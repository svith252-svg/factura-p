import { NextRequest, NextResponse } from "next/server";
import type {
  AuthSession,
  AuthUser,
  CompanyMembership,
} from "@/core/api/contracts";

const refreshCookieName = "factura_refresh";
const refreshCookiePath = "/api/auth";
const maxAuthResponseBytes = 65_536;

interface BackendAuthResponse extends AuthSession {
  refreshToken: string;
  refreshTokenExpiresAtUtc: string;
}

function getApiBaseUrl(): string {
  const configuredUrl = process.env.API_BASE_URL;
  if (!configuredUrl && process.env.NODE_ENV === "production") {
    throw new Error("API_BASE_URL is required in production.");
  }

  const url = new URL(configuredUrl ?? "http://localhost:5151/api/v1");
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    (process.env.NODE_ENV === "production" && url.protocol !== "https:")
  ) {
    throw new Error("API_BASE_URL must be an HTTP(S) URL without credentials.");
  }

  return url.toString().replace(/\/+$/, "");
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Pragma", "no-cache");
  return response;
}

function clearRefreshCookie(response: NextResponse): void {
  response.cookies.set(refreshCookieName, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: refreshCookiePath,
    maxAge: 0,
  });
}

function parseAuthResponse(value: unknown): BackendAuthResponse | null {
  if (!isRecord(value) || !isRecord(value.user)) return null;
  const auth = value;
  const userValue = value.user;
  if (!isRecord(userValue)) return null;
  const user = parseAuthUser(userValue);
  const accessTokenExpiresAtUtc =
    typeof auth.accessTokenExpiresAtUtc === "string"
      ? auth.accessTokenExpiresAtUtc
      : null;
  if (
    typeof auth.accessToken !== "string" ||
    !accessTokenExpiresAtUtc ||
    typeof auth.refreshToken !== "string" ||
    typeof auth.refreshTokenExpiresAtUtc !== "string" ||
    !user
  ) {
    return null;
  }

  const expiresAt = new Date(auth.refreshTokenExpiresAtUtc);
  const accessExpiresAt = new Date(accessTokenExpiresAtUtc);
  if (
    !Number.isFinite(expiresAt.getTime()) ||
    expiresAt <= new Date() ||
    !Number.isFinite(accessExpiresAt.getTime()) ||
    accessExpiresAt <= new Date()
  ) {
    return null;
  }

  return {
    accessToken: auth.accessToken,
    accessTokenExpiresAtUtc,
    refreshToken: auth.refreshToken,
    refreshTokenExpiresAtUtc: auth.refreshTokenExpiresAtUtc,
    user,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseAuthUser(value: Record<string, unknown>): AuthUser | null {
  if (
    typeof value.id !== "string" ||
    typeof value.companyId !== "string" ||
    typeof value.companyName !== "string" ||
    typeof value.email !== "string" ||
    typeof value.fullName !== "string" ||
    typeof value.role !== "string" ||
    typeof value.isSuperAdmin !== "boolean" ||
    !Array.isArray(value.companies)
  ) {
    return null;
  }

  const companies: CompanyMembership[] = [];
  for (const company of value.companies) {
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
      return null;
    }
    companies.push({
      companyId: company.companyId,
      companyName: company.companyName,
      slug: company.slug,
      ruc: company.ruc,
      industryCode: company.industryCode,
      role: company.role,
      isDefault: company.isDefault,
    });
  }

  return {
    id: value.id,
    companyId: value.companyId,
    companyName: value.companyName,
    email: value.email,
    fullName: value.fullName,
    role: value.role,
    isSuperAdmin: value.isSuperAdmin,
    companies,
  };
}

function hasSameOrigin(request: NextRequest): boolean {
  return request.headers.get("origin") === request.nextUrl.origin;
}

function forbiddenOrigin(): NextResponse {
  return noStore(
    NextResponse.json(
      { code: "INVALID_ORIGIN", message: "La solicitud no tiene un origen válido." },
      { status: 403 },
    ),
  );
}

function bearerToken(request: NextRequest): string | null {
  const match = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

function sessionResponse(auth: BackendAuthResponse): NextResponse {
  const response = noStore(
    NextResponse.json({
      accessToken: auth.accessToken,
      accessTokenExpiresAtUtc: auth.accessTokenExpiresAtUtc,
      user: auth.user,
    }),
  );
  const expiresAt = new Date(auth.refreshTokenExpiresAtUtc);
  response.cookies.set(refreshCookieName, auth.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: refreshCookiePath,
    expires: expiresAt,
    maxAge: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
  return response;
}

async function postToApi(
  endpoint: string,
  body: unknown,
  accessToken?: string,
): Promise<Response> {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  return fetch(`${getApiBaseUrl()}/${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxAuthResponseBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  try {
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function forwardError(response: Response): Promise<NextResponse> {
  const body = await readBoundedJson(response);
  const result = NextResponse.json(
    body ?? {
      code: "AUTH_UPSTREAM_ERROR",
      message: "No se pudo completar la solicitud de autenticación.",
    },
    { status: response.status },
  );
  return noStore(result);
}

async function readRequestBody(request: NextRequest): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function requestSession(
  endpoint: string,
  body: unknown,
  accessToken?: string,
): Promise<NextResponse> {
  try {
    const response = await postToApi(endpoint, body, accessToken);
    if (!response.ok) return forwardError(response);

    const auth = parseAuthResponse(await readBoundedJson(response));
    if (!auth) {
      return noStore(
        NextResponse.json(
          {
            code: "AUTH_RESPONSE_INVALID",
            message: "El servicio de autenticación devolvió una respuesta inválida.",
          },
          { status: 502 },
        ),
      );
    }

    return sessionResponse(auth);
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    return noStore(
      NextResponse.json(
        {
          code: timedOut ? "AUTH_UPSTREAM_TIMEOUT" : "AUTH_UPSTREAM_UNAVAILABLE",
          message: timedOut
            ? "El servicio de autenticación tardó demasiado."
            : "No se pudo conectar con el servicio de autenticación.",
        },
        { status: timedOut ? 504 : 502 },
      ),
    );
  }
}

export async function login(request: NextRequest): Promise<NextResponse> {
  if (!hasSameOrigin(request)) return forbiddenOrigin();
  const body = await readRequestBody(request);
  if (body === null) {
    return noStore(
      NextResponse.json(
        { code: "INVALID_REQUEST", message: "El cuerpo de la solicitud no es válido." },
        { status: 400 },
      ),
    );
  }
  return requestSession("auth/login", body);
}

export async function refresh(request: NextRequest): Promise<NextResponse> {
  if (!hasSameOrigin(request)) return forbiddenOrigin();
  const refreshToken = request.cookies.get(refreshCookieName)?.value;
  if (!refreshToken) {
    return noStore(
      NextResponse.json(
        { code: "SESSION_EXPIRED", message: "La sesión ha expirado." },
        { status: 401 },
      ),
    );
  }

  const response = await requestSession("auth/refresh", {
    refreshToken,
    deviceId: null,
  });
  if (response.status === 401) clearRefreshCookie(response);
  return response;
}

export async function switchCompany(
  request: NextRequest,
): Promise<NextResponse> {
  if (!hasSameOrigin(request)) return forbiddenOrigin();
  const body = await readRequestBody(request);
  const accessToken = bearerToken(request);
  if (body === null || !accessToken) {
    return noStore(
      NextResponse.json(
        {
          code: "INVALID_REQUEST",
          message: "La solicitud requiere una sesión y una empresa válida.",
        },
        { status: 400 },
      ),
    );
  }
  return requestSession("auth/switch-company", body, accessToken);
}

export async function logout(request: NextRequest): Promise<NextResponse> {
  if (!hasSameOrigin(request)) return forbiddenOrigin();
  let refreshToken = request.cookies.get(refreshCookieName)?.value;
  let accessToken = bearerToken(request);

  if (!refreshToken) {
    const response = noStore(NextResponse.json({ success: true }));
    clearRefreshCookie(response);
    return response;
  }

  try {
    let upstream: Response | null = accessToken
      ? await postToApi("auth/logout", { refreshToken }, accessToken)
      : null;

    // The browser may have lost its in-memory access token. Rotate via the
    // HttpOnly cookie to obtain an authenticated backend request, then revoke
    // that newly-issued refresh token before clearing the cookie.
    if (!upstream || upstream.status === 401) {
      const refreshed = await postToApi("auth/refresh", {
        refreshToken,
        deviceId: null,
      });
      if (refreshed.status === 401) {
        const response = new NextResponse(null, { status: 204 });
        clearRefreshCookie(response);
        return noStore(response);
      }
      if (!refreshed.ok) {
        const response = await forwardError(refreshed);
        clearRefreshCookie(response);
        return noStore(response);
      }

      const auth = parseAuthResponse(await readBoundedJson(refreshed));
      if (!auth) {
        const response = noStore(
          NextResponse.json(
            {
              code: "AUTH_RESPONSE_INVALID",
              message: "El servicio de autenticación devolvió una respuesta inválida.",
            },
            { status: 502 },
          ),
        );
        clearRefreshCookie(response);
        return response;
      }
      refreshToken = auth.refreshToken;
      accessToken = auth.accessToken;
      upstream = await postToApi("auth/logout", { refreshToken }, accessToken);
    }

    const response = upstream.status === 204
      ? new NextResponse(null, { status: 204 })
      : await forwardError(upstream);
    clearRefreshCookie(response);
    return noStore(response);
  } catch {
    const response = NextResponse.json(
      {
        code: "AUTH_UPSTREAM_UNAVAILABLE",
        message: "No se pudo confirmar el cierre de sesión en el servidor.",
      },
      { status: 502 },
    );
    clearRefreshCookie(response);
    return noStore(response);
  }
}
