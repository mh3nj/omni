import { MH3NJ_THEMES, ThemeDefinition } from './mh3njThemes';
import { buildOmniLogoSvgString, OMNI_LOGOMARK_PATH } from '../components/OmniLogo';

export const OMNI_THEME_EVENT = 'omni:theme-changed';
const CUSTOM_THEMES_STORAGE_KEY = 'omni_custom_themes_v2';
const ACTIVE_THEME_STORAGE_KEY = 'omni_active_theme_id_v2';

export function getSavedCustomThemes(): ThemeDefinition[] {
  try {
    const raw = localStorage.getItem(CUSTOM_THEMES_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as ThemeDefinition[];
  } catch {
    return [];
  }
}

export function getAllThemes(): ThemeDefinition[] {
  const custom = getSavedCustomThemes();
  return [...MH3NJ_THEMES, ...custom];
}

export function saveCustomTheme(theme: ThemeDefinition): void {
  const custom = getSavedCustomThemes().filter((t) => t.id !== theme.id);
  custom.push({ ...theme, custom: true });
  localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(custom));
}

export function deleteCustomTheme(id: string): void {
  const custom = getSavedCustomThemes().filter((t) => t.id !== id);
  localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(custom));
}

export function getActiveTheme(): ThemeDefinition {
  const activeId = localStorage.getItem(ACTIVE_THEME_STORAGE_KEY) || 'firouzeh-dark';
  const all = getAllThemes();
  return all.find((t) => t.id === activeId) || MH3NJ_THEMES[0];
}

/**
 * Compute relative luminance per WCAG 2.1 and return high-contrast ink color
 * (#07110d dark ink on light accents, #ffffff crisp white on dark accents).
 */
export function getContrastInk(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length < 6) return '#ffffff';
  const r = parseInt(clean.substring(0, 2), 16) / 255;
  const g = parseInt(clean.substring(2, 4), 16) / 255;
  const b = parseInt(clean.substring(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const L = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrastWhite = (1.0 + 0.05) / (L + 0.05);
  const contrastDark = (L + 0.05) / (0.008 + 0.05);
  return contrastDark >= contrastWhite ? '#0b1411' : '#ffffff';
}

export function applyThemeToDOM(theme: ThemeDefinition): void {
  const root = document.documentElement;
  localStorage.setItem(ACTIVE_THEME_STORAGE_KEY, theme.id);
  localStorage.setItem('theme', theme.type);

  if (theme.type === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const isDark = theme.type === 'dark';
  const accentText = getContrastInk(theme.accent);

  // Full semantic token set across all 34 mh3nj themes
  root.style.setProperty('--bg-primary', theme.bgPrimary);
  root.style.setProperty('--bg-secondary', adjustBrightness(theme.bgPrimary, isDark ? 5 : -3));
  root.style.setProperty('--bg-tertiary', adjustBrightness(theme.surface, isDark ? 8 : -5));
  root.style.setProperty('--surface', theme.surface);
  root.style.setProperty('--surface-hover', theme.surfaceHover);
  root.style.setProperty('--surface-active', hexToRgba(theme.accent, isDark ? 0.18 : 0.12));
  root.style.setProperty('--accent', theme.accent);
  root.style.setProperty('--accent-hover', adjustBrightness(theme.accent, isDark ? 12 : -12));
  root.style.setProperty('--accent-soft', hexToRgba(theme.accent, isDark ? 0.16 : 0.12));
  root.style.setProperty('--accent-text', accentText);
  root.style.setProperty('--focus-ring', hexToRgba(theme.accent, 0.28));
  root.style.setProperty('--shadow-brand', `0 10px 28px -8px ${hexToRgba(theme.accent, isDark ? 0.45 : 0.32)}`);
  root.style.setProperty('--text-primary', theme.textPrimary);
  root.style.setProperty('--text-secondary', mixHex(theme.textPrimary, theme.textMuted, 0.35));
  root.style.setProperty('--text-muted', theme.textMuted);
  root.style.setProperty('--text-tertiary', mixHex(theme.textMuted, theme.bgPrimary, 0.2));
  root.style.setProperty('--border-light', theme.border);
  root.style.setProperty('--border-medium', adjustBrightness(theme.border, isDark ? 12 : -12));
  root.style.setProperty('--border-heavy', adjustBrightness(theme.border, isDark ? 24 : -22));

  // Status tokens tuned for high legibility on both light & dark themes
  root.style.setProperty('--status-good-solid', isDark ? '#34d399' : '#059669');
  root.style.setProperty('--status-good-bg', isDark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(5, 150, 105, 0.10)');
  root.style.setProperty('--status-good-text', isDark ? '#6ee7b7' : '#047857');
  root.style.setProperty('--status-warn-solid', isDark ? '#fbbf24' : '#d97706');
  root.style.setProperty('--status-warn-bg', isDark ? 'rgba(245, 158, 11, 0.14)' : 'rgba(217, 119, 6, 0.10)');
  root.style.setProperty('--status-warn-text', isDark ? '#fcd34d' : '#b45309');
  root.style.setProperty('--status-bad-solid', isDark ? '#f87171' : '#dc2626');
  root.style.setProperty('--status-bad-bg', isDark ? 'rgba(239, 68, 68, 0.14)' : 'rgba(220, 38, 38, 0.10)');
  root.style.setProperty('--status-bad-text', isDark ? '#fca5a5' : '#b91c1c');

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme.accent);
  }

  // Live-update SVG browser favicon to match active theme accent
  syncDynamicFavicon(theme.accent);
  // Live-update Desktop Tauri system tray icon to match active theme accent
  syncTauriTrayIcon(theme.accent);

  // Notify App.tsx and other listeners so logo variant & canvases stay synced
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(OMNI_THEME_EVENT, {
        detail: { theme, isDark },
      })
    );
  }
}

function syncDynamicFavicon(accentHex: string): void {
  if (typeof document === 'undefined') return;
  const svg = buildOmniLogoSvgString(accentHex);
  const href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  let link = document.querySelector<HTMLLinkElement>('#omni-dynamic-favicon');
  if (!link) {
    link = document.createElement('link');
    link.id = 'omni-dynamic-favicon';
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    document.head.appendChild(link);
  }
  link.href = href;
}

function syncTauriTrayIcon(accentHex: string): void {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
  if (typeof document === 'undefined' || typeof Path2D === 'undefined') return;
  try {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const scale = size / 1200;
    ctx.scale(scale, scale);
    ctx.fillStyle = /^#[0-9a-fA-F]{3,8}$/.test(accentHex) ? accentHex : '#1f9d78';
    ctx.fill(new Path2D(OMNI_LOGOMARK_PATH), 'evenodd');
    const rgba = Array.from(ctx.getImageData(0, 0, size, size).data);
    import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke('set_tray_icon_rgba', { rgba, width: size, height: size }))
      .catch(() => {});
  } catch {
    // Gracefully skip on headless/non-canvas contexts
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length < 6) return `rgba(51, 183, 141, ${alpha})`;
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function adjustBrightness(hex: string, percent: number): string {
  const clean = hex.replace('#', '');
  if (clean.length < 6) return hex;
  const num = parseInt(clean, 16);
  const amt = Math.round(2.55 * percent);
  const R = Math.min(255, Math.max(0, (num >> 16) + amt));
  const G = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + amt));
  const B = Math.min(255, Math.max(0, (num & 0x0000ff) + amt));
  return `#${((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1)}`;
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const cleanA = hexA.replace('#', '');
  const cleanB = hexB.replace('#', '');
  if (cleanA.length < 6 || cleanB.length < 6) return hexA;
  const a = [0, 2, 4].map((i) => parseInt(cleanA.substring(i, i + 2), 16));
  const b = [0, 2, 4].map((i) => parseInt(cleanB.substring(i, i + 2), 16));
  const r = Math.round(a[0] * (1 - ratioB) + b[0] * ratioB);
  const g = Math.round(a[1] * (1 - ratioB) + b[1] * ratioB);
  const bl = Math.round(a[2] * (1 - ratioB) + b[2] * ratioB);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}
