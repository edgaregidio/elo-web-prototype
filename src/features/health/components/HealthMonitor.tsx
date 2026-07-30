import { useEffect, useRef } from "react";
import { subscribeToApiUnavailable } from "../../../lib/api/api-events";
import { useHealth } from "../hooks/use-health";

const IMMEDIATE_CHECK_COOLDOWN_MS = 2_000;

export function HealthMonitor() {
  const { checkNow } = useHealth();
  const lastImmediateCheckAtRef = useRef(0);

  useEffect(() => {
    return subscribeToApiUnavailable(() => {
      const now = Date.now();

      /*
       * Se dez requisições falharem simultaneamente, não queremos fazer
       * dez health checks.
       */
      if (
        now - lastImmediateCheckAtRef.current <
        IMMEDIATE_CHECK_COOLDOWN_MS
      ) {
        return;
      }

      lastImmediateCheckAtRef.current = now;

      void checkNow();
    });
  }, [checkNow]);

  return null;
}
