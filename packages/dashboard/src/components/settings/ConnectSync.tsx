import { ExternalLink, MonitorSmartphone } from "lucide-react";
import type { ReactNode } from "react";
import { CopyCommand } from "@/components/shared/CopyCommand";
import { primaryButton } from "@/components/shared/controlStyles";
import { panel, sectionTitle } from "@/components/shared/layoutStyles";

export const LOGIN_COMMAND = "npx fixmind login";
const PRICING_URL = "https://fixmind.dev/pricing";

export function ProPlanLink() {
  return (
    <a href={PRICING_URL} target="_blank" rel="noopener noreferrer" className={primaryButton}>
      See the Pro plan
      <ExternalLink className="size-4" />
    </a>
  );
}

export function ConnectSync() {
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className={sectionTitle}>
            <MonitorSmartphone className="size-5 text-muted" />
            Sync across your devices
          </h2>
          <p className="mt-1 max-w-[65ch] text-base leading-relaxed text-muted">
            Your lessons are saved on this device only, and that stays free. With Pro, they also
            sync to your other machines, encrypted before they leave this one.
          </p>
        </div>
        <ProPlanLink />
      </div>

      <ol className="mt-6 grid gap-6 border-t border-line pt-6">
        <Step number={1} title="Get Pro on fixmind.dev">
          Already have it? Go straight to step 2.
        </Step>
        <Step number={2} title="Sign in from your terminal with the same account">
          <div className="mt-2">
            <CopyCommand command={LOGIN_COMMAND} />
          </div>
        </Step>
        <Step number={3} title="Choose a sync passphrase">
          Use the same one on every machine and keep it somewhere safe, because Fixmind can't
          recover it. Then reload this page.
        </Step>
      </ol>
    </section>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2 text-base leading-relaxed">
      <span className="text-muted tabular-nums">{number}.</span>
      <div>
        <h3 className="font-medium">{title}</h3>
        <div className="max-w-[65ch] text-muted">{children}</div>
      </div>
    </li>
  );
}
