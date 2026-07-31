import { render, screen, waitFor, act } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { apiRequest } from "../../lib/api/api-client";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { clearTokens, getTokens } from "./storage/token-storage";

const MOCK_ACCESS_TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJpYXQiOjE3ODU0NDM2OTEsImV4cCI6OTk5OTk5OTk5OX0.signature";

const MOCK_REFRESH_TOKEN = "refresh-token-123";

const server = setupServer(
  http.post("*/auth/login", async ({ request }) => {
    const body = (await request.json()) as { login?: string };
    if (body.login === "invalid@example.com") {
      return new HttpResponse(null, { status: 401 });
    }

    return HttpResponse.json({
      accessToken: MOCK_ACCESS_TOKEN,
      refreshToken: MOCK_REFRESH_TOKEN,
    });
  }),

  http.post("*/auth/refresh", () => {
    return HttpResponse.json({
      accessToken: "new-access-token-456",
      refreshToken: "new-refresh-token-456",
    });
  }),

  http.get("*/protected-resource", ({ request }) => {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader || authHeader === "Bearer old-expired-token") {
      return new HttpResponse(null, { status: 401 });
    }

    return HttpResponse.json({ data: "secret data" });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterEach(() => {
  server.resetHandlers();
  clearTokens();
});
afterAll(() => server.close());

function TestAuthComponent() {
  const { user, isAuthenticated, login, logout, loginError } = useAuth();

  return (
    <div>
      <div data-testid="user-id">{user?.id ?? "none"}</div>
      <div data-testid="auth-status">{isAuthenticated ? "authenticated" : "guest"}</div>
      {loginError && <div data-testid="login-error">{loginError}</div>}
      <button
        type="button"
        onClick={() =>
          void login({ login: "gav.central@example.com", password: "s3cret" })
        }
      >
        Login Success
      </button>
      <button
        type="button"
        onClick={() =>
          login({ login: "invalid@example.com", password: "wrong" }).catch(() => {})
        }
      >
        Login Fail
      </button>
      <button type="button" onClick={logout}>
        Logout
      </button>
    </div>
  );
}

describe("Auth Integration", () => {
  it("deve realizar login com sucesso e armazenar tokens", async () => {
    render(
      <AuthProvider>
        <TestAuthComponent />
      </AuthProvider>,
    );

    expect(screen.getByTestId("auth-status")).toHaveTextContent("guest");

    await act(async () => {
      screen.getByText("Login Success").click();
    });

    await waitFor(() => {
      expect(screen.getByTestId("auth-status")).toHaveTextContent("authenticated");
      expect(screen.getByTestId("user-id")).toHaveTextContent("user-123");
    });

    const storedTokens = getTokens();
    expect(storedTokens?.accessToken).toBe(MOCK_ACCESS_TOKEN);
    expect(storedTokens?.refreshToken).toBe(MOCK_REFRESH_TOKEN);
  });

  it("deve exibir erro em caso de credenciais inválidas", async () => {
    render(
      <AuthProvider>
        <TestAuthComponent />
      </AuthProvider>,
    );

    await act(async () => {
      const loginFailBtn = screen.getByText("Login Fail");
      loginFailBtn.click();
    });

    await waitFor(() => {
      expect(screen.getByTestId("login-error")).toBeInTheDocument();
      expect(screen.getByTestId("auth-status")).toHaveTextContent("guest");
    });
  });

  it("deve renovar o token (refresh token) automaticamente ao receber HTTP 401 em rotas protegidas", async () => {
    // 1. Armazena token antigo/expirado
    localStorage.setItem("pagana_access_token", "old-expired-token");
    localStorage.setItem("pagana_refresh_token", MOCK_REFRESH_TOKEN);

    // 2. Faz uma chamada a um recurso protegido
    const result = await apiRequest<{ data: string }>("/protected-resource");

    // 3. A requisição deve ter recuperado e retornado com o novo token
    expect(result.data).toBe("secret data");

    const tokens = getTokens();
    expect(tokens?.accessToken).toBe("new-access-token-456");
    expect(tokens?.refreshToken).toBe("new-refresh-token-456");
  });
});
