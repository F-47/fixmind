import { cn } from "@/components/shared/cn";
import { dangerButton, dialogPanel, secondaryButton } from "@/components/shared/controlStyles";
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
      className={cn(dialogPanel, "w-[min(420px,calc(100vw-32px))]")}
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
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={cancel}>
          Cancel
        </button>
        <button
          type="button"
          disabled={deletion.running}
          className={dangerButton}
          onClick={() => void deletion.run(onConfirm)}
        >
          {deletion.running ? "Deleting…" : "Delete"}
        </button>
      </div>
    </dialog>
  );
}
