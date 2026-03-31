export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  roles: readonly string[];
}

export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

export interface AuthConfig {
  /** Base URL for the auth service */
  baseUrl: string;
  /** OAuth client ID */
  clientId: string;
  /** Token refresh buffer in milliseconds before expiry */
  refreshBufferMs?: number;
}

export type AuthStatus =
  | "idle"
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "error";
