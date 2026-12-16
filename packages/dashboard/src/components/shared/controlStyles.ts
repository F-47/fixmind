const button =
  "inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

export const primaryButton = `${button} bg-accent text-white hover:bg-accent/85`;
export const secondaryButton = `${button} border border-line bg-surface-2 text-ink hover:bg-line`;
export const dangerButton = `${button} bg-danger text-page hover:bg-danger/85`;

export const textButton =
  "inline-flex items-center gap-1.5 text-sm text-accent hover:underline disabled:cursor-not-allowed disabled:opacity-50";

export const field =
  "w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink outline-none transition-colors placeholder:text-muted hover:border-muted/60 focus:border-accent";

export const dialogPanel =
  "fixed top-1/2 left-1/2 z-50 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-surface p-6 text-ink";
