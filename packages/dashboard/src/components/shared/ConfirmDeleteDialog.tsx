import { useAsyncAction } from "@/hooks/useAsyncAction";
import { useModalDialog } from "@/hooks/useModalDialog";

interface Props {
  open: boolean;
  onCancel(): void;
  onConfirm(): Promise<void>;
}

export function ConfirmDeleteDialog({ open, onCancel, onConfirm }: Props) {
  const dialogRef = useModalDialog(open);
  const deletion = useAsyncAction();

  function cancel() {
    deletion.clearError();
    onCancel();
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the native dialog already supports keyboard dismissal
    <dialog
      ref={dialogRef}
      className="fixed top-1/2 left-1/2 z-50 w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 border border-line bg-page p-6 text-ink shadow-[0_40px_100px_-30px_rgba(0,0,0,0.7)]"
      onClose={cancel}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === dialogRef.current) cancel();
      }}
    >
      <p className="text-base leading-relaxed">Delete this lesson? This can&rsquo;t be undone.</p>
      {deletion.error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {deletion.error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-5 font-mono text-[11px] uppercase tracking-[.2em]">
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-muted hover:text-ink"
          onClick={cancel}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={deletion.running}
          className="cursor-pointer border-0 bg-transparent p-0 font-bold text-danger hover:underline disabled:cursor-wait disabled:opacity-60"
          onClick={() => void deletion.run(onConfirm)}
        >
          {deletion.running ? "Deleting…" : "Delete"}
        </button>
      </div>
    </dialog>
  );
}
