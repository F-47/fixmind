"use client";

import { useEffect } from "react";

const UMAMI_SCRIPT_ID = "fixmind-umami-script";
const UMAMI_SRC = "https://cloud.umami.is/script.js";
const UMAMI_WEBSITE_ID = "00ae5b9c-ed36-4af5-aabe-cbcc33b32097";

type UmamiTrackData = Record<string, string | number | boolean | null | undefined>;

declare global {
  interface Window {
    umami?: {
      track: (eventName: string, data?: UmamiTrackData) => void;
    };
  }
}

function isTrackedRoute(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/pricing" ||
    pathname === "/contact" ||
    pathname.startsWith("/docs")
  );
}

const BEFORE_SEND_HOOK = "fixmindUmamiBeforeSend";

// Umami sends a pageview with no event name; named events stay allowed on every route.
function keepTrackedPageviews(_type: string, payload: { name?: string }) {
  return payload.name || isTrackedRoute(window.location.pathname) ? payload : false;
}

export default function UmamiTracker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (document.getElementById(UMAMI_SCRIPT_ID)) return;

    (window as unknown as Record<string, unknown>)[BEFORE_SEND_HOOK] = keepTrackedPageviews;
    const script = document.createElement("script");
    script.id = UMAMI_SCRIPT_ID;
    script.defer = true;
    script.src = UMAMI_SRC;
    script.setAttribute("data-website-id", UMAMI_WEBSITE_ID);
    script.setAttribute("data-before-send", BEFORE_SEND_HOOK);
    document.head.append(script);
  }, []);

  return null;
}

export function trackUmamiEvent(eventName: string, data?: UmamiTrackData): void {
  if (typeof window === "undefined") return;
  window.umami?.track(eventName, data);
}
