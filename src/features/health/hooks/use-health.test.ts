import { describe, expect, it } from "vitest"
import {
  getApplicationHealthStatus,
  getHealthRefetchInterval,
} from "./use-health"
import type { Query } from "@tanstack/react-query"
import type { HealthResponse } from "../types/health.types"

describe("getApplicationHealthStatus", () => {
  it("deve retornar 'checking' quando a consulta estiver pendente (loading)", () => {
    const status = getApplicationHealthStatus({
      isPending: true,
      isError: false,
    })
    expect(status).toBe("checking")
  })

  it("deve retornar 'offline' quando a consulta falhar com erro HTTP/Rede", () => {
    const status = getApplicationHealthStatus({
      isPending: false,
      isError: true,
    })
    expect(status).toBe("offline")
  })

  it("deve retornar 'degraded' se o status geral da API for diferente de 'ok'", () => {
    const status = getApplicationHealthStatus({
      isPending: false,
      isError: false,
      data: {
        status: "error",
        timestamp: "2026-07-30T15:00:00Z",
        checks: {},
      },
    })
    expect(status).toBe("degraded")
  })

  it("deve retornar 'degraded' se alguma dependência interna (ex: database ou redis) falhar", () => {
    const status = getApplicationHealthStatus({
      isPending: false,
      isError: false,
      data: {
        status: "ok",
        timestamp: "2026-07-30T15:00:00Z",
        checks: {
          database: "ok",
          redis: "error",
        },
      },
    })
    expect(status).toBe("degraded")
  })

  it("deve retornar 'online' se o status geral for 'ok' e todas as dependências estiverem ok", () => {
    const status = getApplicationHealthStatus({
      isPending: false,
      isError: false,
      data: {
        status: "ok",
        timestamp: "2026-07-30T15:00:00Z",
        checks: {
          database: "ok",
          redis: "ok",
        },
      },
    })
    expect(status).toBe("online")
  })
})

describe("getHealthRefetchInterval", () => {
  it("deve retornar false se a consulta estiver pausada (sem rede)", () => {
    const mockQuery = {
      state: {
        fetchStatus: "paused",
        status: "success",
      },
    } as Query<HealthResponse, Error>

    expect(getHealthRefetchInterval(mockQuery)).toBe(false)
  })

  it("deve retornar intervalo reduzido (30s) em caso de erro para re-tentativas mais frequentes", () => {
    const mockQuery = {
      state: {
        fetchStatus: "idle",
        status: "error",
      },
    } as Query<HealthResponse, Error>

    expect(getHealthRefetchInterval(mockQuery)).toBe(30_000)
  })

  it("deve retornar intervalo normal (45s) quando a aplicação estiver saudável", () => {
    const mockQuery = {
      state: {
        fetchStatus: "idle",
        status: "success",
      },
    } as Query<HealthResponse, Error>

    expect(getHealthRefetchInterval(mockQuery)).toBe(45_000)
  })
})
