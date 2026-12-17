import Image from "next/image";
import { cn } from "@/lib/cn";
import { GITHUB_URL, NPM_URL } from "./constants";

const PROJECT_LINKS = [
  { name: "github", label: "Fixmind on GitHub", href: GITHUB_URL },
  { name: "npm", label: "Fixmind on npm", href: NPM_URL },
];

export function ProjectLinks({
  placement,
  className,
}: {
  placement: "nav" | "footer";
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1", className)}>
      {PROJECT_LINKS.map(({ name, label, href }) => (
        <a
          key={name}
          href={href}
          target="_blank"
          rel="noreferrer"
          aria-label={label}
          title={label}
          data-umami-event={`${placement}_${name}`}
          className="flex h-8 w-8 items-center justify-center rounded-md opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100"
        >
          <Image src={`/logos/${name}.svg`} alt="" width={18} height={18} className="size-[18px]" />
        </a>
      ))}
    </div>
  );
}
