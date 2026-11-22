import { useEffect, useState } from 'react';

const mobileQuery = '(max-width: 760px)';
const widthStorageKey = 'sidebar-width';
export const sidebarMinWidth = 212;

export function clampSidebarWidth(width: number) {
  return Math.round(Math.min(Math.max(width, sidebarMinWidth), window.innerWidth * 0.5));
}

function readStoredWidth() {
  try {
    const stored = Number(window.localStorage.getItem(widthStorageKey));
    return Number.isFinite(stored) && stored > 0 ? clampSidebarWidth(stored) : null;
  } catch {
    return null;
  }
}

export function useSidebar() {
  const [mobile, setMobile] = useState(() => window.matchMedia(mobileQuery).matches);
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  // null means "use the default of 1/8 of the screen width".
  const [width, setWidthState] = useState<number | null>(readStoredWidth);

  useEffect(() => {
    const media = window.matchMedia(mobileQuery);
    const update = () => {
      setMobile(media.matches);
      setMobileExpanded(false);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  function setWidth(next: number | null) {
    const value = next === null ? null : clampSidebarWidth(next);
    setWidthState(value);
    try {
      if (value === null) window.localStorage.removeItem(widthStorageKey);
      else window.localStorage.setItem(widthStorageKey, String(value));
    } catch {
      // Storage can be unavailable; the width then lasts for this visit only.
    }
  }

  return {
    mobile,
    expanded: mobile ? mobileExpanded : desktopExpanded,
    width,
    setWidth,
    toggle: () => {
      if (mobile) setMobileExpanded((current) => !current);
      else setDesktopExpanded((current) => !current);
    },
  };
}
