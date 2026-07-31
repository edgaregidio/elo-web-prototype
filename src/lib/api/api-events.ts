type ApiUnavailableListener = () => void;

const apiUnavailableListeners = new Set<ApiUnavailableListener>();

export function subscribeToApiUnavailable(
  listener: ApiUnavailableListener,
): () => void {
  apiUnavailableListeners.add(listener);

  return () => {
    apiUnavailableListeners.delete(listener);
  };
}

export function reportApiUnavailable(): void {
  for (const listener of apiUnavailableListeners) {
    listener();
  }
}
