import type { AuthTokens, JWTPayload, User } from "../types/auth.types";

const ACCESS_TOKEN_KEY = "pagana_access_token";
const REFRESH_TOKEN_KEY = "pagana_refresh_token";

export function getTokens(): AuthTokens | null {
  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);

  if (!accessToken || !refreshToken) {
    return null;
  }

  return { accessToken, refreshToken };
}

export function saveTokens(tokens: AuthTokens): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function parseJwt(token: string): JWTPayload | null {
  try {
    const base64Url = token.split(".")[1];
    if (!base64Url) return null;

    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      window
        .atob(base64)
        .split("")
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(""),
    );

    return JSON.parse(jsonPayload) as JWTPayload;
  } catch {
    return null;
  }
}

export function getUserFromToken(token: string): User | null {
  const payload = parseJwt(token);
  if (!payload) return null;

  return {
    id: payload.sub,
    tenant: payload.tenant,
    establishmentId: payload.establishmentId,
    permissions: payload.permissions ?? [],
  };
}

export function isTokenExpired(token: string): boolean {
  const payload = parseJwt(token);
  if (!payload || !payload.exp) return true;

  // exp em segundos -> converter para ms com margem de segurança de 10s
  return Date.now() >= payload.exp * 1000 - 10_000;
}
