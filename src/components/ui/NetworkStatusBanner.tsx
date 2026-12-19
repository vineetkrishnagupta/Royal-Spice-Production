import React, { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

export function NetworkStatusBanner() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [justRestored, setJustRestored] = useState(false);

  useEffect(() => {
    let restoreTimer: ReturnType<typeof setTimeout> | null = null;

    const handleOffline = () => {
      if (restoreTimer) clearTimeout(restoreTimer);
      setJustRestored(false);
      setIsOnline(false);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setJustRestored(true);
      restoreTimer = setTimeout(() => setJustRestored(false), 3500);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (restoreTimer) clearTimeout(restoreTimer);
    };
  }, []);

  if (isOnline && !justRestored) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print shrink-0 px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 border-b ${
        !isOnline
          ? 'bg-red-600 text-white border-red-700'
          : 'bg-emerald-600 text-white border-emerald-700'
      }`}
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Internet connection lost. Offline cached view is visible — wait for connection before billing or KOT.</span>
        </>
      ) : (
        <>
          <Wifi className="w-3.5 h-3.5 shrink-0" />
          <span>Internet connection restored.</span>
        </>
      )}
    </div>
  );
}
