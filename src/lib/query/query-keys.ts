export const queryKeys = {
  health: {
    all: ["health"] as const,
    readiness: () => [...queryKeys.health.all, "readiness"] as const,
  },
} as const;
