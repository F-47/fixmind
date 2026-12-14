import { useEffect, useRef } from "react";

export function useModalDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) {
      if (!ref.current?.open) ref.current?.showModal();
    } else {
      ref.current?.close();
    }
  }, [open]);
  return ref;
}
