import { ExternalLink } from "lucide-react";
import { BILLING_PORTAL_URL } from "@/lib/billing";
import { cn } from "@/lib/cn";

export function ManageSubscriptionLink({ className }: { className?: string }) {
  return (
    <a
      href={BILLING_PORTAL_URL}
      target="_blank"
      rel="noopener noreferrer"
      data-umami-event="billing_portal_click"
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg border border-line px-4 py-2 text-sm text-ink transition-colors hover:border-accent/60 hover:text-accent",
        className,
      )}
    >
      Manage or cancel subscription
      <ExternalLink size={13} />
    </a>
  );
}
