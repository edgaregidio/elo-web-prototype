export interface LoginCredentials {
  login: string;
  password: string;
}

export interface RefreshTokenCredentials {
  refreshToken: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface JWTPayload {
  sub: string;
  tenant: string;
  establishmentId: string | null;
  permissions: string[];
  tokenVersion: number;
  iat: number;
  exp: number;
}

export interface User {
  id: string;
  tenant: string;
  establishmentId: string | null;
  permissions: string[];
}
