import { ConfirmDeleteDialog } from "@/components/shared/ConfirmDeleteDialog";

export function LessonDeleteControl({
  confirming,
  onRequest,
  onCancel,
  onConfirm,
}: {
  confirming: boolean;
  onRequest(): void;
  onCancel(): void;
  onConfirm(): Promise<void>;
}) {
  return (
    <>
      <button
        type="button"
        className="cursor-pointer border-0 bg-transparent p-0 font-mono text-[11px] uppercase tracking-[.2em] text-muted hover:text-danger"
        onClick={onRequest}
      >
        Delete lesson
      </button>
      <ConfirmDeleteDialog open={confirming} onCancel={onCancel} onConfirm={onConfirm} />
    </>
  );
}
