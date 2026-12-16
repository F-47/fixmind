import { Archive, Download, Trash2 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/components/shared/cn";
import { dangerButton, dialogPanel, secondaryButton } from "@/components/shared/controlStyles";
import { panel, sectionTitle } from "@/components/shared/layoutStyles";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { useModalDialog } from "@/hooks/useModalDialog";
import { downloadExport } from "@/lib/api";

interface Props {
  totalLessons: number;
  resetAll(): Promise<void>;
}

export function BackupSection({ totalLessons, resetAll }: Props) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const resetDialogRef = useModalDialog(confirmingReset);
  const reset = useAsyncAction();
  const exporting = useAsyncAction();

  function closeReset() {
    reset.clearError();
    setConfirmingReset(false);
  }

  return (
    <section className={panel}>
      <h2 className={sectionTitle}>
        <Archive className="size-5 text-muted" />
        Backup and export
      </h2>
      <p className="mt-1 text-base leading-relaxed text-muted">
        Your lessons are stored locally. Export a copy any time.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={secondaryButton}
          disabled={exporting.running}
          onClick={() => void exporting.run(() => downloadExport("json"))}
        >
          <Download className="size-4" />
          Export JSON
        </button>
        <button
          type="button"
          className={secondaryButton}
          disabled={exporting.running}
          onClick={() => void exporting.run(() => downloadExport("md"))}
        >
          <Download className="size-4" />
          Export Markdown
        </button>
        <button
          type="button"
          className={cn(secondaryButton, "text-danger")}
          onClick={() => setConfirmingReset(true)}
        >
          <Trash2 className="size-4" />
          Delete all data
        </button>
        {exporting.error && (
          <p role="alert" className="text-sm text-danger">
            Export failed: {exporting.error}
          </p>
        )}
      </div>

      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the native dialog already supports keyboard dismissal */}
      <dialog
        ref={resetDialogRef}
        className={cn(dialogPanel, "w-[min(440px,calc(100vw-32px))]")}
        onClose={closeReset}
        onClick={(event) => {
          if (event.target === resetDialogRef.current) closeReset();
        }}
      >
        <h3 className="text-xl font-semibold tracking-tight">
          Delete all {totalLessons} {totalLessons === 1 ? "lesson" : "lessons"}?
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Export a backup first if you want to keep them. This permanently removes every lesson on
          all your synced devices and cannot be undone.
        </p>
        {reset.error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {reset.error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={closeReset}>
            Cancel
          </button>
          <button
            type="button"
            disabled={reset.running}
            className={dangerButton}
            onClick={async () => {
              if (await reset.run(resetAll)) setConfirmingReset(false);
            }}
          >
            {reset.running ? "Deleting…" : "Delete all"}
          </button>
        </div>
      </dialog>
    </section>
  );
}
