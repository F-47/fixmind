import { Trash2 } from "lucide-react";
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
        className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-danger"
        onClick={onRequest}
      >
        <Trash2 className="size-4" />
        Delete lesson
      </button>
      <ConfirmDeleteDialog open={confirming} onCancel={onCancel} onConfirm={onConfirm} />
    </>
  );
}
