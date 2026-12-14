"use client";

import type { Session } from "@supabase/supabase-js";
import {
  ArrowRight,
  BookOpen,
  CloudLightning,
  CreditCard,
  Globe,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
} from "lucide-react";
import Link from "next/link";
import { InfoPill } from "@/components/ui/InfoPill";
import { cn } from "@/lib/cn";
import { supabase } from "@/lib/supabase";
import {
  type Entitlement,
  isEntitlementActive,
  useEntitlementQuery,
  useLessonCountQuery,
} from "@/services/queries";
import { CommandCard } from "./CommandCard";
import { ManageSubscriptionLink } from "./ManageSubscriptionLink";

function capitalize(value: string): string {
  return value.length > 0 ? value[0].toUpperCase() + value.slice(1) : value;
}

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: boolean;
}

function StatCard({ icon, label, value, accent }: StatCardProps) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4 transition-colors",
        accent ? "border-accent/30 bg-accent/5" : "border-line bg-surface-2 hover:border-accent/20",
      )}
    >
      <div
        className={cn(
          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
          accent ? "border-accent/30 bg-accent/10 text-accent" : "border-line bg-bg/40 text-muted",
        )}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted">{label}</p>
        <p className="mt-1 break-all text-sm text-ink">{value}</p>
      </div>
    </div>
  );
}

function formatPeriodEnd(value: string | null | undefined): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  return new Date(time).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function BillingCard({
  active,
  pastDue,
  periodEnd,
}: {
  active: boolean;
  pastDue: boolean;
  periodEnd?: string | null;
}) {
  const paidThrough = formatPeriodEnd(periodEnd);
  return (
    <div className="mt-6 rounded-xl border border-line bg-bg/35 p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted">Billing</p>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        {active
          ? `${paidThrough ? `Paid through ${paidThrough}. ` : ""}You can cancel any time. Sync stays on until the end of the period you've paid for, and your local lessons are never affected.`
          : pastDue
            ? "Your last payment didn't go through. Update your payment method to turn sync back on, or cancel if you no longer need it."
            : "Your subscription has ended. You can still view past invoices and billing details."}
      </p>
      <div className="mt-3">
        <ManageSubscriptionLink />
      </div>
    </div>
  );
}

type PlanState = "loading" | "error" | "active" | "free" | "pastDue" | "inactive";

const PLAN_COPY: Record<
  PlanState,
  { pill: string; title: string; body: string; planLabel: string }
> = {
  loading: {
    pill: "Loading",
    title: "Checking your plan...",
    body: "Loading your subscription details.",
    planLabel: "Checking...",
  },
  error: {
    pill: "Unknown",
    title: "Couldn't check your plan",
    body: "We couldn't reach the account service. Refresh the page to try again. Your local lessons are unaffected.",
    planLabel: "Unknown",
  },
  active: {
    pill: "Active",
    title: "{plan} plan active",
    body: "Encrypted sync is enabled for this account.",
    planLabel: "{plan} plan",
  },
  free: {
    pill: "Free",
    title: "Free plan active",
    body: "You can use fixmind locally on this machine without a subscription.",
    planLabel: "Free local-only use",
  },
  pastDue: {
    pill: "Inactive",
    title: "Payment needs attention",
    body: "Sync is paused until your payment method is updated. Your local lessons are unaffected.",
    planLabel: "{plan} plan expired",
  },
  inactive: {
    pill: "Inactive",
    title: "No active paid plan",
    body: "Your previous plan is no longer active. This account still works locally. Upgrade again if you want sync.",
    planLabel: "{plan} plan expired",
  },
};

function planState(loading: boolean, failed: boolean, entitlement: Entitlement | null): PlanState {
  if (loading) return "loading";
  if (failed) return "error";
  if (entitlement === null) return "free";
  if (entitlement.status === "past_due") return "pastDue";
  return isEntitlementActive(entitlement) ? "active" : "inactive";
}

export function AccountStatus({ session }: { session: Session }) {
  const entitlementQuery = useEntitlementQuery(session.user.id);
  const lessonCountQuery = useLessonCountQuery(session.user.id);
  const entitlement = entitlementQuery.data ?? null;
  const lessonCount = lessonCountQuery.data;

  const email = session.user.email ?? "";
  const state = planState(entitlementQuery.isLoading, entitlementQuery.isError, entitlement);
  const planName = entitlement?.plan ? capitalize(entitlement.plan) : "Free";
  const copy = PLAN_COPY[state];
  const syncEnabled = state === "active";
  const lessonCountLabel = syncEnabled
    ? lessonCount === undefined
      ? "Loading lessons..."
      : `${lessonCount} synced lesson${lessonCount === 1 ? "" : "s"}`
    : "Lessons stay on this device.";

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-surface p-7">
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-0 h-40 w-[520px] -translate-x-1/2 rounded-full bg-accent/12 blur-3xl"
      />
      <div className="relative">
        <div className="flex items-start justify-between gap-4">
          <div>
            <InfoPill tone={syncEnabled ? "good" : "default"}>{copy.pill}</InfoPill>
            <h2 className="mt-4 font-display text-2xl font-semibold text-ink">
              {copy.title.replace("{plan}", planName)}
            </h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">{copy.body}</p>
          </div>
          <button
            type="button"
            onClick={() => void supabase?.auth.signOut()}
            className="flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink"
          >
            <LogOut size={14} />
            Sign out
          </button>
        </div>

        <div
          className={cn(
            "mt-6 grid gap-3",
            syncEnabled ? "sm:grid-cols-2 md:grid-cols-4" : "sm:grid-cols-2 md:grid-cols-3",
          )}
        >
          <StatCard icon={<Mail size={14} />} label="Signed in as" value={email} />
          <StatCard
            icon={<CreditCard size={14} />}
            label="Plan"
            value={copy.planLabel.replace("{plan}", planName)}
            accent={syncEnabled}
          />
          <StatCard
            icon={<BookOpen size={14} />}
            label={syncEnabled ? "Lessons" : "Local only"}
            value={lessonCountLabel}
          />
          {syncEnabled && (
            <StatCard
              icon={<CloudLightning size={14} />}
              label="Sync status"
              value="Encrypted sync is on."
              accent
            />
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <InfoPill tone="accent">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck size={10} />
              Local first
            </span>
          </InfoPill>
          <InfoPill>
            <span className="inline-flex items-center gap-1">
              <Globe size={10} />
              Sync optional
            </span>
          </InfoPill>
          <InfoPill>
            <span className="inline-flex items-center gap-1">
              <TerminalSquare size={10} />
              Encrypted sync
            </span>
          </InfoPill>
        </div>

        {(syncEnabled || state === "pastDue" || state === "inactive") && (
          <BillingCard
            active={syncEnabled}
            pastDue={state === "pastDue"}
            periodEnd={entitlement?.currentPeriodEnd}
          />
        )}

        <div className="mt-6 rounded-xl border border-line bg-bg/35 p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted">CLI access</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Use <code className="text-ink">npx fixmind setup</code> to register the MCP server on a
            new machine. The Login card below turns on encrypted sync when you want it.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <CommandCard
              label="Setup"
              command="npx fixmind setup"
              description="Register Claude Code, Cursor, and Codex without a global install."
            />
            <CommandCard
              label="Login"
              command="npx fixmind login"
              description="Turn on encrypted sync for this machine when you're ready."
            />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Install globally only if you want a persistent <code className="text-ink">fixmind</code>{" "}
            command on your PATH.
          </p>
        </div>

        {syncEnabled ? (
          <div className="mt-4 rounded-xl border border-line bg-bg/35 p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted">
              Best practice
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Sign in once on each device. After that, opening the dashboard usually refreshes
              lessons for you, and these commands cover the manual cases:
            </p>
            <div className="mt-3 grid gap-3">
              <CommandCard
                label="Push"
                command="npx fixmind sync push"
                description="Send local lessons from this device up to sync storage."
              />
              <CommandCard
                label="Status"
                command="npx fixmind sync status"
                description="Check whether this device is logged in and when it last synced."
              />
              <CommandCard
                label="Pull"
                command="npx fixmind sync pull"
                description="Fetch the latest lessons from sync storage."
              />
              <CommandCard
                label="Open"
                command="npx fixmind dashboard"
                description="Open the dashboard. It pulls the latest lessons when it starts, so it is the easiest refresh."
              />
            </div>
          </div>
        ) : state === "error" || state === "loading" ? null : (
          <div className="relative mt-6 overflow-hidden rounded-xl border border-accent/20 bg-gradient-to-br from-accent/10 via-surface/80 to-surface p-5">
            <div
              aria-hidden
              className="cta-shimmer pointer-events-none absolute inset-0 rounded-xl opacity-60"
            />
            <div className="relative flex items-start justify-between gap-4">
              <div>
                <InfoPill tone="accent">
                  <span className="inline-flex items-center gap-1">
                    <Sparkles size={10} />
                    Upgrade to Pro
                  </span>
                </InfoPill>
                <h3 className="mt-3 font-display text-xl font-semibold text-ink">
                  Keep your lessons in sync on every machine.
                </h3>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                  Fixmind stays local on this device for free. Pro adds encrypted sync, so the same
                  lessons follow you from laptop to desktop without extra setup.
                </p>
              </div>
              <div className="hidden rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-accent sm:block">
                Pro
              </div>
            </div>
            <div className="relative mt-4 grid gap-2 text-sm text-muted sm:grid-cols-3">
              <div className="rounded-lg border border-line bg-bg/35 px-3 py-2">Encrypted sync</div>
              <div className="rounded-lg border border-line bg-bg/35 px-3 py-2">
                Lessons on every device
              </div>
              <div className="rounded-lg border border-line bg-bg/35 px-3 py-2">
                One login, then keep working
              </div>
            </div>
            <div className="relative mt-4">
              <Link
                href="/pricing"
                className="inline-flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2 text-sm font-medium text-accent transition-colors hover:border-accent/50 hover:bg-accent/15"
              >
                View Pro pricing
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        )}

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link
            href="/docs/commands"
            className="group flex items-center justify-between rounded-xl border border-line bg-surface-2 px-4 py-3 transition-colors hover:border-accent/40 hover:bg-surface"
          >
            <div>
              <p className="text-sm font-medium text-ink">How sync works</p>
              <p className="text-sm text-muted">See the login and sync commands.</p>
            </div>
            <span className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent">
              &rarr;
            </span>
          </Link>
          <Link
            href="/docs"
            className="group flex items-center justify-between rounded-xl border border-line bg-surface-2 px-4 py-3 transition-colors hover:border-accent/40 hover:bg-surface"
          >
            <div>
              <p className="text-sm font-medium text-ink">Read docs</p>
              <p className="text-sm text-muted">CLI, dashboard, and setup.</p>
            </div>
            <span className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent">
              &rarr;
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
