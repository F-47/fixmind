import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useMemo } from "react";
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

type SyncState =
  | "loading"
  | "local_only"
  | "up_to_date"
  | "unsynced_changes"
  | "syncing"
  | "needs_reauth"
  | "unavailable";

export function SyncSection({ syncMeta, refreshing, onRefresh }: Props) {
  const presentation = useMemo(() => describeSync(syncMeta, refreshing), [syncMeta, refreshing]);
  const needsPlan = syncMeta?.health.state === "unavailable" && !syncMeta.checkError;

  if (syncMeta?.health.state === "local_only") return <ConnectSync />;

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className={sectionTitle}>
            <presentation.icon
              className={cn("size-5", presentation.iconClass, refreshing && "animate-spin")}
            />
            {presentation.title}
          </h2>
          <p className="mt-1 max-w-[65ch] text-base leading-relaxed text-muted">
            {presentation.description}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {presentation.actionLabel && (
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              className={secondaryButton}
            >
              {refreshing ? "Syncing" : presentation.actionLabel}
            </button>
          )}
          {needsPlan && !refreshing && <ProPlanLink />}
        </div>
      </div>

      {syncMeta?.needsReauth && (
        <div className="mt-4">
          <CopyCommand command={LOGIN_COMMAND} />
        </div>
      )}

      <div className="mt-6 grid gap-x-8 gap-y-6 border-t border-line pt-6 sm:grid-cols-2">
        <DetailCard
          title="Status"
          lines={[
            `Current state: ${presentation.detailsLabel}`,
            `Last successful sync: ${formatDateTime(syncMeta?.lastSuccessfulSyncAt)}`,
            `Pending uploads on this device: ${syncMeta?.pendingPushCount ?? 0}`,
          ]}
        />
        <DetailCard
          title="This device"
          lines={[
            syncMeta?.email ? `Account: ${syncMeta.email}` : "Account: not connected",
            `Last push: ${formatDateTime(syncMeta?.lastPushedAt)}`,
            `Last pull: ${formatDateTime(syncMeta?.lastPulledAt)}`,
            syncMeta?.syncEnabled
              ? "Scope: all local lessons currently sync."
              : "Scope: local-only until sync is active.",
          ]}
        />
        <DetailCard
          title="Latest issue"
          lines={[syncMeta?.health.reason ?? "No recent sync errors were recorded on this device."]}
        />
        <DetailCard title="Next action" lines={nextActions(syncMeta, refreshing)} />
      </div>
    </section>
  );
}

function DetailCard({ title, lines }: { title: string; lines: string[] }) {
  return (
    <section>
      <h3 className="text-sm font-semibold tracking-tight text-ink">{title}</h3>
      <div className="mt-2 space-y-1 text-sm leading-relaxed text-muted">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </section>
  );
}

function describeSync(syncMeta: SyncMeta | null, refreshing: boolean) {
  const state: SyncState = resolveSyncState(syncMeta, refreshing);
  switch (state) {
    case "loading":
      return {
        state,
        title: "Checking this device",
        description: "Fixmind is loading the current sync state for this lesson store.",
        detailsLabel: "Checking status",
        actionLabel: undefined,
        icon: RefreshCw,
        iconClass: "text-muted",
      };
    case "syncing":
      return {
        state,
        title: "Sync in progress",
        description:
          "Fixmind is pushing local lesson changes first, then pulling the latest remote updates back into this dashboard.",
        detailsLabel: "Syncing now",
        actionLabel: "Sync now",
        icon: RefreshCw,
        iconClass: "text-accent",
      };
    case "needs_reauth":
      return {
        state,
        title: "Reconnect this device",
        description:
          "Your saved sync session expired. Lessons stay local, but this device cannot sync again until you sign in again. Run this in your terminal, then retry.",
        detailsLabel: "Needs re-login",
        actionLabel: "Retry status",
        icon: ShieldAlert,
        iconClass: "text-warn",
      };
    case "unsynced_changes":
      return {
        state,
        title: "Unsynced lesson changes",
        description: `This device has ${syncMeta?.pendingPushCount ?? 0} local lesson change(s) waiting to upload.`,
        detailsLabel: "Pending uploads",
        actionLabel: "Sync now",
        icon: AlertTriangle,
        iconClass: "text-accent",
      };
    case "up_to_date":
      return {
        state,
        title: "Up to date",
        description: "This device is connected and no local lesson changes are waiting to sync.",
        detailsLabel: "Healthy",
        actionLabel: "Sync now",
        icon: ShieldCheck,
        iconClass: "text-positive",
      };
    case "unavailable":
      if (!syncMeta?.checkError)
        return {
          state,
          title: "Signed in, without an active plan",
          description:
            "Sync needs an active Pro plan on this account. Your lessons stay safe on this device until then.",
          detailsLabel: "No active plan",
          actionLabel: "Retry status",
          icon: CloudOff,
          iconClass: "text-warn",
        };
      return {
        state,
        title: "Sync is unavailable",
        description:
          "Fixmind could not check your sync status. Your lessons stay safe on this device; try again in a moment.",
        detailsLabel: "Unavailable",
        actionLabel: "Retry status",
        icon: CloudOff,
        iconClass: "text-muted",
      };
    default:
      return {
        state,
        title: "Local-only mode",
        description: "Your lessons are saved on this device only until you connect encrypted sync.",
        detailsLabel: "Local only",
        actionLabel: undefined,
        icon: CheckCircle2,
        iconClass: "text-muted",
      };
  }
}

function resolveSyncState(syncMeta: SyncMeta | null, refreshing: boolean): SyncState {
  if (refreshing) return "syncing";
  if (!syncMeta) return "loading";
  return syncMeta.health.state;
}

function nextActions(syncMeta: SyncMeta | null, refreshing: boolean): string[] {
  if (refreshing)
    return [
      "Wait for the current sync cycle to finish. The dashboard is uploading local lessons, then checking for remote updates.",
    ];
  return [syncMeta?.health.nextAction ?? "Checking this device's sync status."];
}
