"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function ScrollToTop() {
  const pathname = usePathname();

  // biome-ignore lint/correctness/useExhaustiveDependencies: every route transition should scroll to the top
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return null;
}

const STICKY_HEADER_OFFSET = 72;

export const HOME_SECTION_IDS = ["loop", "memory", "features", "tokens", "how"] as const;

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

export function scrollToTopSmoothly(): void {
  window.scrollTo({ top: 0, behavior: scrollBehavior() });
}

export function scrollToElement(target: HTMLElement): void {
  const top = target.getBoundingClientRect().top + window.scrollY - STICKY_HEADER_OFFSET;
  window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior() });
}

export function elementForHash(hash: string): HTMLElement | null {
  if (!hash) return null;
  try {
    return document.getElementById(decodeURIComponent(hash.replace(/^#/, "")));
  } catch {
    return null;
  }
}

export function useLocationHash(): string {
  const pathname = usePathname();
  const [hash, setHash] = useState(() =>
    typeof window === "undefined" ? "" : window.location.hash,
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: route changes can replace the hash without a hashchange event
  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [pathname]);

  return hash;
}

export function ScrollToHash() {
  const pathname = usePathname();
  const hash = useLocationHash();

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry anchor scrolling after route content changes
  useEffect(() => {
    const target = elementForHash(hash);
    if (target) window.requestAnimationFrame(() => scrollToElement(target));
  }, [hash, pathname]);

  return null;
}
