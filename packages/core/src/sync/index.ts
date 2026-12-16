export { hasLessonShape as isSyncedLesson } from "../storage/index.js";
export {
  type AutoPushHandle,
  autoPullOnStart,
  autoPushAfterSave,
  scheduleAutoPush,
} from "./auto.js";
export {
  type Entitlement,
  InvalidCredentialsError,
  type KeyReplacement,
  PRICING_URL,
  type PulledSyncRow,
  type SyncBackend,
  type SyncRow,
  type SyncUserRecord,
} from "./backend.js";
export { createSyncEngine } from "./engine.js";
export type {
  GithubLoginResult,
  KeyChangeResult,
  LoginResult,
  SyncEngine,
  SyncStatus,
} from "./engine-types.js";
export {
  describeSyncError,
  type SyncHealth,
  type SyncHealthState,
  syncHealth,
} from "./health.js";
export type { SessionTokens } from "./session.js";
