import { CloudOff, CloudUpload, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { ConnectSync, LOGIN_COMMAND, ProPlanLink } from "@/components/settings/ConnectSync";
import { CopyCommand } from "@/components/shared/CopyCommand";
import { cn } from "@/components/shared/cn";
import { secondaryButton } from "@/components/shared/controlStyles";
import { panel, sectionTitle } from "@/components/shared/layoutStyles";
import { formatDateTime } from "@/lib/format";
import type { SyncMeta } from "@/lib/types";

interface Props {
  syncMeta: SyncMeta | null;
  refreshing: boolean;
  onRefresh(): Promise<unknown>;
}

export function SyncSection({ syncMeta, refreshing, onRefresh }: Props) {
  if (syncMeta?.health.state === "local_only") return <ConnectSync />;

  const { icon: Icon, ...view } = describeSync(syncMeta, refreshing);
  const needsPlan = !refreshing && isMissingPlan(syncMeta);
  const problem = refreshing ? undefined : syncProblem(syncMeta);

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className={sectionTitle}>
            <Icon className={cn("size-5", view.iconClass, refreshing && "animate-spin")} />
            {view.title}
          </h2>
          <p className="mt-1 max-w-[65ch] text-base leading-relaxed text-muted">
            {view.description}
          </p>
          {problem && (
            <p className="mt-2 max-w-[65ch] text-base leading-relaxed text-warn">{problem}</p>
          )}
        </div>
        {syncMeta && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              className={secondaryButton}
            >
              {refreshing ? "Syncing" : view.action}
            </button>
            {needsPlan && <ProPlanLink />}
          </div>
        )}
      </div>

      {syncMeta?.needsReauth && !refreshing && (
        <div className="mt-4">
          <CopyCommand command={LOGIN_COMMAND} />
        </div>
      )}

      {syncMeta && (
        <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4 border-t border-line pt-5">
          {syncMeta.email && <Detail label="Account" value={syncMeta.email} />}
          <Detail label="Last synced" value={formatDateTime(syncMeta.lastSuccessfulSyncAt)} />
        </dl>
      )}
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-base break-words">{value}</dd>
    </div>
  );
}

function isMissingPlan(syncMeta: SyncMeta | null): boolean {
  return syncMeta?.health.state === "unavailable" && !syncMeta.checkError;
}

function syncProblem(syncMeta: SyncMeta | null): string | undefined {
  if (!syncMeta || syncMeta.needsReauth || isMissingPlan(syncMeta)) return undefined;
  return syncMeta.health.reason;
}

function describeSync(syncMeta: SyncMeta | null, refreshing: boolean) {
  if (refreshing)
    return {
      title: "Syncing",
      description: "Getting the latest lessons from your other devices, then uploading yours.",
      action: "Sync now",
      icon: RefreshCw,
      iconClass: "text-accent",
    };

  switch (syncMeta?.health.state) {
    case "up_to_date":
      return {
        title: "Sync is on",
        description: "Every lesson on this device is encrypted and uploaded.",
        action: "Sync now",
        icon: ShieldCheck,
        iconClass: "text-positive",
      };
    case "unsynced_changes":
      return {
        title: "Changes waiting to upload",
        description: pendingChanges(syncMeta.pendingPushCount),
        action: "Sync now",
        icon: CloudUpload,
        iconClass: "text-accent",
      };
    case "needs_reauth":
      return {
        title: "Sign in again to keep syncing",
        description:
          "Your sign-in expired. Your lessons are safe on this device. Run this in your terminal, then check again.",
        action: "Check again",
        icon: ShieldAlert,
        iconClass: "text-warn",
      };
    case "unavailable":
      return isMissingPlan(syncMeta)
        ? {
            title: "Sync needs an active plan",
            description:
              "You're signed in, but this account has no active Pro plan. Your lessons stay safe on this device.",
            action: "Check again",
            icon: CloudOff,
            iconClass: "text-warn",
          }
        : {
            title: "Can't check sync right now",
            description: "Your lessons are safe on this device. Try again in a moment.",
            action: "Check again",
            icon: CloudOff,
            iconClass: "text-muted",
          };
    default:
      return {
        title: "Checking sync",
        description: "Looking up this device's sync status.",
        action: "Check again",
        icon: RefreshCw,
        iconClass: "text-muted",
      };
  }
}

function pendingChanges(count: number): string {
  return count === 1
    ? "1 change on this device is not uploaded yet."
    : `${count} changes on this device are not uploaded yet.`;
}
