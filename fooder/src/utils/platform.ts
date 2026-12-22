import { useEffect, useState } from 'react';

export type DesktopOs = 'mac' | 'windows' | 'linux';

export interface PlatformCapabilities {
  os: DesktopOs;
  isTouchDevice: boolean;
  showShortcuts: boolean;
  shortcuts: {
    quickJump: string;
    search: string;
    kot: string;
    pay: string;
  };
}

export function detectPlatformCapabilities(): PlatformCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      os: 'mac',
      isTouchDevice: false,
      showShortcuts: true,
      shortcuts: { quickJump: '⌘K', search: '⌘/', kot: '⌥K', pay: '⌥P' }
    };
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

  const shortcuts =
    os === 'mac'
      ? { quickJump: '⌘K', search: '⌘/', kot: '⌥K', pay: '⌥P' }
      : { quickJump: 'Ctrl+K', search: 'F2', kot: 'F9', pay: 'F10' };

  return {
    os,
    isTouchDevice,
    showShortcuts: !isTouchDevice,
    shortcuts
  };
}

export function usePlatformCapabilities(): PlatformCapabilities {
  const [caps, setCaps] = useState<PlatformCapabilities>(() => detectPlatformCapabilities());

  useEffect(() => {
    const update = () => setCaps(detectPlatformCapabilities());
    window.addEventListener('resize', update);
    const mq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    mq?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      mq?.removeEventListener?.('change', update);
    };
  }, []);

  return caps;
}
