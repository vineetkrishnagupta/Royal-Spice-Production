export type ThemeMode = 'light' | 'dark' | 'system';
export type ThemeSidebarStyle = 'dark' | 'light' | 'brand';
export type ThemeAccentKey =
  | 'orange'
  | 'indigo'
  | 'emerald'
  | 'blue'
  | 'rose'
  | 'amber'
  | 'teal'
  | 'violet';

export interface UiThemeConfig {
  mode: ThemeMode;
  accent: ThemeAccentKey;
  sidebar: ThemeSidebarStyle;
}

export const DEFAULT_UI_THEME: UiThemeConfig = {
  mode: 'light',
  accent: 'orange',
  sidebar: 'dark'
};

type ShadeMap = Record<
  '50' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900' | '950',
  string
>;

export interface AccentPreset {
  key: ThemeAccentKey;
  label: string;
  swatchHex: string;
  shades: ShadeMap;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    key: 'orange',
    label: 'Spice Orange',
    swatchHex: '#ea580c',
    shades: {
      '50': '255 247 237',
      '100': '255 237 213',
      '200': '254 215 170',
      '300': '253 186 116',
      '400': '251 146 60',
      '500': '249 115 22',
      '600': '234 88 12',
      '700': '194 65 12',
      '800': '154 52 18',
      '900': '124 45 18',
      '950': '67 20 7'
    }
  },
  {
    key: 'indigo',
    label: 'Royal Indigo',
    swatchHex: '#4f46e5',
    shades: {
      '50': '238 242 255',
      '100': '224 231 255',
      '200': '199 210 254',
      '300': '165 180 252',
      '400': '129 140 248',
      '500': '99 102 241',
      '600': '79 70 229',
      '700': '67 56 202',
      '800': '55 48 163',
      '900': '49 46 129',
      '950': '30 27 75'
    }
  },
  {
    key: 'emerald',
    label: 'Fresh Emerald',
    swatchHex: '#059669',
    shades: {
      '50': '236 253 245',
      '100': '209 250 229',
      '200': '167 243 208',
      '300': '110 231 183',
      '400': '52 211 153',
      '500': '16 185 129',
      '600': '5 150 105',
      '700': '4 120 87',
      '800': '6 95 70',
      '900': '6 78 59',
      '950': '2 44 34'
    }
  },
  {
    key: 'blue',
    label: 'Ocean Blue',
    swatchHex: '#2563eb',
    shades: {
      '50': '239 246 255',
      '100': '219 234 254',
      '200': '191 219 254',
      '300': '147 197 253',
      '400': '96 165 250',
      '500': '59 130 246',
      '600': '37 99 235',
      '700': '29 78 216',
      '800': '30 64 175',
      '900': '30 58 138',
      '950': '23 37 84'
    }
  },
  {
    key: 'rose',
    label: 'Berry Rose',
    swatchHex: '#e11d48',
    shades: {
      '50': '255 241 242',
      '100': '255 228 230',
      '200': '254 205 211',
      '300': '253 164 175',
      '400': '251 113 133',
      '500': '244 63 94',
      '600': '225 29 72',
      '700': '190 18 60',
      '800': '159 18 57',
      '900': '136 19 55',
      '950': '76 5 25'
    }
  },
  {
    key: 'amber',
    label: 'Saffron Gold',
    swatchHex: '#d97706',
    shades: {
      '50': '255 251 235',
      '100': '254 243 199',
      '200': '253 230 138',
      '300': '252 211 77',
      '400': '251 191 36',
      '500': '245 158 11',
      '600': '217 119 6',
      '700': '180 83 9',
      '800': '146 64 14',
      '900': '120 53 15',
      '950': '69 26 3'
    }
  },
  {
    key: 'teal',
    label: 'Teal Bistro',
    swatchHex: '#0d9488',
    shades: {
      '50': '240 253 250',
      '100': '204 251 241',
      '200': '153 246 228',
      '300': '94 234 212',
      '400': '45 212 191',
      '500': '20 184 166',
      '600': '13 148 136',
      '700': '15 118 110',
      '800': '17 94 89',
      '900': '19 78 74',
      '950': '4 47 46'
    }
  },
  {
    key: 'violet',
    label: 'Violet Lounge',
    swatchHex: '#7c3aed',
    shades: {
      '50': '245 243 255',
      '100': '237 233 254',
      '200': '221 214 254',
      '300': '196 181 253',
      '400': '167 139 250',
      '500': '139 92 246',
      '600': '124 58 237',
      '700': '109 40 217',
      '800': '91 33 182',
      '900': '76 29 149',
      '950': '46 16 101'
    }
  }
];

export function resolveEffectiveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'dark' || mode === 'light') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function normalizeTheme(partial?: Partial<UiThemeConfig> | null): UiThemeConfig {
  const mode: ThemeMode =
    partial?.mode === 'dark' || partial?.mode === 'system' ? partial.mode : 'light';
  const sidebar: ThemeSidebarStyle =
    partial?.sidebar === 'light' || partial?.sidebar === 'brand' ? partial.sidebar : 'dark';
  const validAccent = ACCENT_PRESETS.some((p) => p.key === partial?.accent)
    ? (partial!.accent as ThemeAccentKey)
    : 'orange';
  return { mode, accent: validAccent, sidebar };
}

export function applyUiTheme(input?: Partial<UiThemeConfig> | null) {
  if (typeof document === 'undefined') return;
  const theme = normalizeTheme(input);
  const resolvedMode = resolveEffectiveThemeMode(theme.mode);
  const preset = ACCENT_PRESETS.find((p) => p.key === theme.accent) || ACCENT_PRESETS[0];
  const root = document.documentElement;

  for (const [shade, rgb] of Object.entries(preset.shades)) {
    root.style.setProperty(`--accent-${shade}`, rgb);
  }
  root.setAttribute('data-theme-preference', theme.mode);
  root.setAttribute('data-theme-mode', resolvedMode);
  root.setAttribute('data-theme-accent', theme.accent);
  root.setAttribute('data-theme-sidebar', theme.sidebar);
  root.style.colorScheme = resolvedMode;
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
