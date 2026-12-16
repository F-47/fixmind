import { useEffect, useRef, useState } from "react";

const ACTIVATION_OFFSET = 140;
const USER_SCROLL_EVENTS = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

export function useActiveSection(ids: string[]) {
  const [activeId, setActiveId] = useState(ids[0]);
  const isPinned = useRef(false);
  const idsKey = ids.join(",");

  useEffect(() => {
    const sectionIds = idsKey.split(",");

    function update() {
      if (isPinned.current) return;
      const passed = sectionIds.filter((id) => {
        const section = document.getElementById(id);
        return section !== null && section.getBoundingClientRect().top <= ACTIVATION_OFFSET;
      });
      const atBottom =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      setActiveId((atBottom ? sectionIds.at(-1) : passed.at(-1)) ?? sectionIds[0]);
    }
    function unpin() {
      isPinned.current = false;
    }

    update();
    window.addEventListener("scroll", update, { passive: true });
    for (const name of USER_SCROLL_EVENTS) window.addEventListener(name, unpin, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      for (const name of USER_SCROLL_EVENTS) window.removeEventListener(name, unpin);
    };
  }, [idsKey]);

  function pinSection(id: string) {
    isPinned.current = true;
    setActiveId(id);
  }

  return { activeId, pinSection };
}
