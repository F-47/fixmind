import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { secondaryButton } from "@/components/shared/controlStyles";

export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="rounded-lg border border-line bg-page px-3 py-2 font-mono text-sm">
        {command}
      </code>
      <button type="button" className={secondaryButton} onClick={() => void copy()}>
        {copied ? <Check className="size-4 text-positive" /> : <Copy className="size-4" />}
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
