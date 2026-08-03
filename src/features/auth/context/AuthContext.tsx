import React, { useCallback, useEffect, useState } from "react";
import { loginApi, refreshTokenApi } from "../api/auth-api";
import { AUTH_SESSION_EXPIRED_EVENT } from "../../../lib/api/api-client";
import { clearTokens, getTokens, saveTokens, validateAuthTokens } from "../storage/token-storage";
import type { LoginCredentials, User } from "../types/auth.types";
import { AuthContext } from "./auth-context";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      const storedTokens = getTokens();
      if (!storedTokens) {
        if (active) setIsInitializing(false);
        return;
      }

      const storedUser = validateAuthTokens(storedTokens);
      if (storedUser) {
        if (active) {
          setUser(storedUser);
          setIsInitializing(false);
        }
        return;
      }

      try {
        const refreshedTokens = await refreshTokenApi({
          refreshToken: storedTokens.refreshToken,
        });
        const refreshedUser = validateAuthTokens(refreshedTokens);
        if (!refreshedUser) throw new Error("Resposta de autenticação inválida");

        saveTokens(refreshedTokens);
        if (active) setUser(refreshedUser);
      } catch {
        clearTokens();
        if (active) setUser(null);
      } finally {
        if (active) setIsInitializing(false);
      }
    }

    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const expireSession = () => setUser(null);
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession);
    return () => window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession);
  }, []);

  const login = useCallback(async (credentials: LoginCredentials) => {
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      const tokens = await loginApi(credentials);
      const parsedUser = validateAuthTokens(tokens);
      if (!parsedUser) throw new Error("Resposta de autenticação inválida");

      saveTokens(tokens);
      setUser(parsedUser);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Falha na autenticação. Verifique suas credenciais.";
      setLoginError(message);
      throw error;
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const logout = useCallback(() => {
    clearTokens();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isInitializing,
        isLoggingIn,
        loginError,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
