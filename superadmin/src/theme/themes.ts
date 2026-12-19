export type SuperAdminThemeMode = 'light' | 'dark' | 'system';

export function resolveEffectiveThemeMode(mode: SuperAdminThemeMode): 'light' | 'dark' {
  if (mode === 'dark' || mode === 'light') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applySuperAdminTheme(mode: SuperAdminThemeMode) {
  if (typeof document === 'undefined') return;
  const resolved = resolveEffectiveThemeMode(mode);
  const root = document.documentElement;
  root.setAttribute('data-theme-preference', mode);
  root.setAttribute('data-theme-mode', resolved);
  root.style.colorScheme = resolved;
}

export function subscribeSystemThemeChange(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }
  mq.addListener(onChange);
  return () => mq.removeListener(onChange);
}
