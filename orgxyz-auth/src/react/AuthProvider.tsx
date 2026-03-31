import { createContext, useContext, useMemo, useState } from "react";
import type { AuthConfig, AuthSession, AuthStatus } from "../core/types.ts";

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  config: AuthConfig;
  children: React.ReactNode;
}

export function AuthProvider({ config, children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>("idle");
  const [session, setSession] = useState<AuthSession | null>(null);

  const value = useMemo(
    (): AuthContextValue => ({
      status,
      session,
      login: async () => {
        setStatus("loading");
        // TODO: Implement actual auth flow against config.baseUrl
        void config;
        setStatus("authenticated");
      },
      logout: async () => {
        setSession(null);
        setStatus("unauthenticated");
      },
    }),
    [status, session, config],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (ctx === null) {
    throw new Error("useAuth must be used within an <AuthProvider>");
  }
  return ctx;
}
