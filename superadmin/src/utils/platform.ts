import { useEffect, useState } from 'react';

export type DesktopOs = 'mac' | 'windows' | 'linux';

export interface PlatformCapabilities {
  os: DesktopOs;
  isTouchDevice: boolean;
  showShortcuts: boolean;
  quickJumpLabel: string;
}

export function detectPlatformCapabilities(): PlatformCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { os: 'mac', isTouchDevice: false, showShortcuts: true, quickJumpLabel: '⌘K' };
  }
  const ua = navigator.userAgent || '';
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    '';

  const isMobileOrTabletUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Tablet|PlayBook/i.test(
    ua
  );
  const isIpadOs =
    /Mac/i.test(platform) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
  const hasCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const isSmallScreen = window.innerWidth < 1024;
  const isTouchDevice = isMobileOrTabletUa || isIpadOs || hasCoarsePointer || isSmallScreen;

  const os: DesktopOs = /Win/i.test(platform) || /Windows/i.test(ua)
    ? 'windows'
    : /Mac/i.test(platform) || /Macintosh/i.test(ua)
    ? 'mac'
    : 'linux';

  return {
    os,
    isTouchDevice,
    showShortcuts: !isTouchDevice,
    quickJumpLabel: os === 'mac' ? '⌘K' : 'Ctrl+K'
  };
}

export function usePlatformCapabilities(): PlatformCapabilities {
  const [caps, setCaps] = useState<PlatformCapabilities>(() => detectPlatformCapabilities());
  useEffect(() => {
    const update = () => setCaps(detectPlatformCapabilities());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return caps;
}
