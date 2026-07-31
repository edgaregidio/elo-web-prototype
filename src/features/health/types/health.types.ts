export type HealthCheckStatus = "ok" | "error";

export interface HealthResponse {
  status: HealthCheckStatus;
  timestamp?: string;
  uptime?: number;
  checks?: Record<string, HealthCheckStatus>;
}

export type ApplicationHealthStatus =
  | "checking"
  | "online"
  | "degraded"
  | "offline";
