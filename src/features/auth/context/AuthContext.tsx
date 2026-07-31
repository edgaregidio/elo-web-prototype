import React, { createContext, useCallback, useContext, useState } from "react";
import { loginApi } from "../api/auth-api";
import { clearTokens, getTokens, getUserFromToken, saveTokens } from "../storage/token-storage";
import type { LoginCredentials, User } from "../types/auth.types";

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoggingIn: boolean;
  loginError: string | null;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const tokens = getTokens();
    return tokens?.accessToken ? getUserFromToken(tokens.accessToken) : null;
  });

  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const login = useCallback(async (credentials: LoginCredentials) => {
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      const tokens = await loginApi(credentials);
      saveTokens(tokens);

      const parsedUser = getUserFromToken(tokens.accessToken);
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

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve ser utilizado dentro de um AuthProvider");
  }
  return context;
}
