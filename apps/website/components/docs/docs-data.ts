import cliReferenceRaw from "@docs/cli-reference.md?raw";
import faqRaw from "@docs/faq.md?raw";
import lessonSchemaRaw from "@docs/lesson-schema.md?raw";
import mcpClientsRaw from "@docs/mcp-clients.md?raw";
import mcpIntegrationRaw from "@docs/mcp-integration.md?raw";
import quickstartRaw from "@docs/quickstart.md?raw";
import syncSetupRaw from "@docs/sync-setup.md?raw";

export type DocEntry = {
  id: string;
  title: string;
  content: string;
  summary: string;
  keywords: string[];
};

export type DocSection = {
  id: string;
  title: string;
  searchText: string;
  preview: string;
};

export type DocOutlineItem = {
  id: string;
  title: string;
  level: number;
};

export type SearchDoc = DocEntry & {
  searchText: string;
  sections: DocSection[];
};

const BASE_DOCS: DocEntry[] = [
  {
    id: "quickstart",
    title: "Quickstart",
    summary: "Install, set up, and see what happens on your first fix.",
    keywords: ["setup", "install", "onboarding"],
    content: quickstartRaw,
  },
  {
    id: "mcp-integration",
    title: "MCP Integration",
    summary: "Connect Claude Code, Cursor, Codex, and other MCP clients.",
    keywords: ["mcp", "server", "memory", "save_lesson"],
    content: mcpIntegrationRaw,
  },
  {
    id: "sync-setup",
    title: "Sync Setup",
    summary: "How Pro and Team users sign in and use sync.",
    keywords: [
      "sync",
      "login",
      "passphrase",
      "push",
      "pull",
      "forgot",
      "change-passphrase",
      "reset",
    ],
    content: syncSetupRaw,
  },
  {
    id: "mcp-clients",
    title: "MCP Clients",
    summary: "Manual setup notes for supported and other MCP clients.",
    keywords: ["claude", "codex", "cursor", "vscode", "opencode", "pi"],
    content: mcpClientsRaw,
  },
  {
    id: "commands",
    title: "Commands",
    summary: "Every command and flag: setup, capture, browse, review, edit, and export.",
    keywords: ["cli", "flags", "setup", "review", "sync", "dashboard"],
    content: cliReferenceRaw,
  },
  {
    id: "lesson-schema",
    title: "Lesson Schema",
    summary: "Lesson contents, quality gates, spaced repetition, and local storage.",
    keywords: ["schema", "quality gate", "review", "supersede"],
    content: lessonSchemaRaw,
  },
  {
    id: "faq",
    title: "FAQ & Troubleshooting",
    summary: "Troubleshoot saving, backups, resets, and client-specific scope quirks.",
    keywords: ["help", "backup", "reset", "unavailable", "sync"],
    content: faqRaw,
  },
];

export const DOCS: SearchDoc[] = BASE_DOCS.map((doc) => ({
  ...doc,
  searchText: buildSearchText(doc),
  sections: buildDocSections(doc),
}));

export const DOC_FILENAME_TO_ID: Record<string, string> = {
  "quickstart.md": "quickstart",
  "sync-setup.md": "sync-setup",
  "mcp-integration.md": "mcp-integration",
  "mcp-clients.md": "mcp-clients",
  "cli-reference.md": "commands",
  "lesson-schema.md": "lesson-schema",
  "faq.md": "faq",
};

export function resolveDocLink(href: string): { docId: string; hash: string } | null {
  const match = /([^/]+\.md)(#.*)?$/i.exec(href);
  if (!match) return null;
  const docId = DOC_FILENAME_TO_ID[match[1].toLowerCase()];
  if (!docId) return null;
  return { docId, hash: match[2] ?? "" };
}

export function extractDocOutline(content: string): DocOutlineItem[] {
  const outline: DocOutlineItem[] = [];

  for (const line of content.split(/\r?\n/)) {
    const match = /^(##)\s+(.+)$/.exec(line);
    if (!match) continue;

    const title = match[2].trim();
    outline.push({
      id: outlineSlugify(title),
      title,
      level: match[1].length,
    });
  }

  return outline;
}

function outlineSlugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`"'’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildSearchText(doc: DocEntry): string {
  const withoutCode = doc.content.replace(/```[\s\S]*?```/g, " ").replace(/`([^`]+)`/g, "$1");
  const headings = Array.from(withoutCode.matchAll(/^#{1,3}\s+(.+)$/gm), (match) => match[1]).join(
    " ",
  );
  return `${doc.title} ${doc.summary} ${doc.keywords.join(" ")} ${headings} ${withoutCode}`.toLowerCase();
}

function buildDocSections(doc: DocEntry): DocSection[] {
  const lines = doc.content.split(/\r?\n/);
  const sections: DocSection[] = [];
  let currentTitle = doc.title;
  let currentLines: string[] = [];

  const flush = () => {
    const rawContent = currentLines.join("\n").trim();
    if (!rawContent && sections.length > 0) return;

    const cleanContent = normalizeDocText(rawContent || doc.summary);
    const headingSlug = slugify(currentTitle);
    sections.push({
      id: headingSlug,
      title: currentTitle,
      searchText: `${doc.title} ${currentTitle} ${cleanContent}`.toLowerCase(),
      preview: cleanContent,
    });
  };

  for (const line of lines) {
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      flush();
      currentTitle = headingMatch[2].trim();
      currentLines = [];
      continue;
    }

    currentLines.push(line);
  }

  flush();

  return sections.length > 0
    ? sections
    : [
        {
          id: slugify(doc.title),
          title: doc.title,
          searchText: `${doc.title} ${doc.summary} ${doc.content}`.toLowerCase(),
          preview: doc.summary,
        },
      ];
}

function normalizeDocText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`"'’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
