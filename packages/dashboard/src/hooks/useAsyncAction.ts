import { useState } from "react";

export function useAsyncAction() {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>): Promise<boolean> {
    if (running) return false;
    setRunning(true);
    setError("");
    try {
      await action();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      return false;
    } finally {
      setRunning(false);
    }
  }

  return { running, error, run, clearError: () => setError("") };
}
