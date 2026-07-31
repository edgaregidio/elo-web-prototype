import React from "react"
import { render, screen, waitFor, act, renderHook } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import { setupServer } from "msw/node"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { reportApiUnavailable } from "../../lib/api/api-events"
import { QueryClientProvider, QueryClient } from "@tanstack/react-query"
import { HealthMonitor } from "./components/HealthMonitor"
import { SystemUnavailable } from "./components/SystemUnavailable"
import { useHealth } from "./hooks/use-health"
import * as getHealthModule from "./api/get-health"

const server = setupServer(
  http.get("*/health", () => {
    return HttpResponse.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      checks: { database: "ok" },
    })
  }),
)

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

function renderWithProviders(ui: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      {ui}
    </QueryClientProvider>,
  )
}

describe("Health Monitoring Integration", () => {
  it("não deve exibir aviso enquanto realiza a primeira verificação", async () => {
    server.use(
      http.get("*/health", async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 50))
        return HttpResponse.json({ status: "ok", checks: { database: "ok" } })
      }),
    )

    renderWithProviders(<SystemUnavailable />)

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })
  })

  it("não deve exibir a tela de indisponibilidade quando o backend estiver online e saudável", async () => {
    renderWithProviders(
      <>
        <HealthMonitor />
        <SystemUnavailable />
        <main>Conteúdo Principal da Aplicação</main>
      </>,
    )

    expect(
      await screen.findByText("Conteúdo Principal da Aplicação"),
    ).toBeInTheDocument()

    expect(
      screen.queryByText(/Servidor Indisponível/i),
    ).not.toBeInTheDocument()
  })

  it("deve re-verificar e exibir aviso quando o barramento de eventos notificar falha de rede/servidor", async () => {
    server.use(
      http.get("*/health", () => {
        return new HttpResponse(null, { status: 503 })
      }),
    )

    renderWithProviders(
      <>
        <HealthMonitor />
        <SystemUnavailable />
        <main>Conteúdo Principal da Aplicação</main>
      </>,
    )

    // Simula disparo de falha em uma requisição HTTP qualquer no app
    reportApiUnavailable()

    await waitFor(() => {
      expect(
        screen.getByText(/Verificando conexão com o servidor|Não foi possível conectar ao servidor/i),
      ).toBeInTheDocument()
    })
  })

  it("deve ocultar a tela de indisponibilidade e recuperar o status online após re-tentativa", async () => {
    const getHealthSpy = vi.spyOn(getHealthModule, "getHealth")

    // 1. Falha inicial
    getHealthSpy.mockRejectedValue(new Error("503 Service Unavailable"))

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    })

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(() => useHealth(), { wrapper })

    await waitFor(
      () => {
        expect(result.current.status).toBe("offline")
        expect(result.current.isAvailable).toBe(false)
      },
      { timeout: 3000 },
    )

    // 2. Restabelece chamada com sucesso
    getHealthSpy.mockResolvedValue({
      status: "ok",
      timestamp: new Date().toISOString(),
      checks: { database: "ok" },
    })

    await act(async () => {
      await result.current.checkNow()
    })

    await waitFor(() => {
      expect(result.current.status).toBe("online")
      expect(result.current.isAvailable).toBe(true)
    })

    getHealthSpy.mockRestore()
  })
})
