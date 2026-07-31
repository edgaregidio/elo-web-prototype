import { AlertTriangle, LoaderCircle, RefreshCw } from "lucide-react";
import { useHealth } from "../hooks/use-health";

export function SystemUnavailable() {
  const {
    status,
    isFetching,
    failureCount,
    checkNow,
  } = useHealth();

  // A primeira verificação é um estado neutro: ainda não existe evidência de
  // indisponibilidade para justificar uma faixa de alerta.
  if (status === "checking" || status === "online" || status === "degraded") {
    return null;
  }

  const isChecking = isFetching;

  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-3 bg-red-600 px-4 py-3 text-sm font-medium text-white shadow-lg"
    >
      {isChecking ? (
        <LoaderCircle
          aria-hidden="true"
          className="size-4 animate-spin"
        />
      ) : (
        <AlertTriangle aria-hidden="true" className="size-4" />
      )}

      <span>
        {isChecking
          ? "Verificando conexão com o servidor..."
          : "Não foi possível conectar ao servidor."}
      </span>

      {failureCount > 0 && (
        <span className="text-white/80">
          Tentativa {failureCount}
        </span>
      )}

      <button
        type="button"
        disabled={isFetching}
        onClick={() => {
          void checkNow();
        }}
        className="ml-2 inline-flex items-center gap-2 rounded-md bg-white/15 px-3 py-1.5 transition hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RefreshCw
          aria-hidden="true"
          className={isFetching ? "size-4 animate-spin" : "size-4"}
        />

        Tentar novamente
      </button>
    </div>
  );
}
