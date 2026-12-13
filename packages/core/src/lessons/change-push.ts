import type { LessonStore } from "../storage/index.js";

export type PushLessons = (store: LessonStore) => Promise<void>;

export interface PushOnFlush {
  onChange: () => void;
  flush: () => Promise<void>;
}

const pushNow: PushLessons = async (store) => {
  const { autoPushAfterSave } = await import("../sync/index.js");
  await autoPushAfterSave(store);
};

export function pushOnFlush(store: LessonStore, push: PushLessons = pushNow): PushOnFlush {
  let changed = false;
  return {
    onChange: () => {
      changed = true;
    },
    async flush() {
      if (!changed) return;
      changed = false;
      await push(store);
    },
  };
}

export function pushInBackground(store: LessonStore): () => void {
  return () => {
    import("../sync/index.js")
      .then(({ scheduleAutoPush }) => scheduleAutoPush(store))
      .catch((error: unknown) => {
        console.error(
          `fixmind: could not schedule auto-sync push: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  };
}
