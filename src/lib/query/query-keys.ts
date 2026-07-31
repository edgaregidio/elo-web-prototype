export const queryKeys = {
  health: {
    all: ["health"] as const,
    readiness: () => [...queryKeys.health.all, "readiness"] as const,
  },
  dashboard: {
    all: ["dashboard"] as const,
    summary: (from?: string, to?: string) =>
      [...queryKeys.dashboard.all, "summary", { from, to }] as const,
  },
} as const;
