import { decryptData, encryptData } from './cryptoVault';
import { getAllLocalDataMap, notifyOmniDataUpdated } from './omniStore';

export interface DesktopSettings {
  closeToTray: boolean;
  startupMode: 'disabled' | 'startup' | 'tray';
  activeTheme: string;
  hardwareEncryptionEnabled: boolean;
}

export interface DesktopSnapshotInfo {
  fileName: string;
  sizeBytes: number;
  modifiedAt: string;
}

const SETTINGS_KEY = 'omni_desktop_settings_v2';
const DATA_STORAGE_PREFIX = 'omni_vault_';

export function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
}

export function getDesktopSettings(): DesktopSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn('Failed to parse desktop settings:', e);
  }
  return {
    closeToTray: true,
    startupMode: 'disabled',
    activeTheme: 'firouzeh-dark',
    hardwareEncryptionEnabled: true,
  };
}

export async function saveDesktopSettings(settings: DesktopSettings): Promise<void> {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('save_app_config', {
        config: {
          close_to_tray: settings.closeToTray,
          startup_mode:
            settings.startupMode === 'disabled'
              ? 'Disabled'
              : settings.startupMode === 'startup'
              ? 'RunAtStartup'
              : 'RunAtStartupInTray',
          active_theme: settings.activeTheme,
        },
      });
    } catch (err) {
      console.warn('Tauri invoke save_app_config warning:', err);
    }
  }
}

/**
 * Unified encrypted save:
 * Merges the updated key into the full vault map BEFORE encrypting and saving
 * to Rust disk storage so sibling tracker keys are never overwritten.
 */
export async function saveOmniData(key: string, value: unknown): Promise<void> {
  const fullKey = key.startsWith('omni_') ? key : `omni_${key}`;
  try {
    localStorage.setItem(fullKey, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {}

  const fullMap = getAllLocalDataMap();
  fullMap[fullKey] = value;
  const serialized = JSON.stringify(fullMap);
  const encrypted = await encryptData(serialized);

  // Store encrypted mirror for recovery
  try {
    localStorage.setItem(DATA_STORAGE_PREFIX + 'full_map', encrypted);
  } catch {}

  // Broadcast live update to Dashboard, SynergyDashboard, BodyMap, etc.
  notifyOmniDataUpdated(fullKey);

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('save_health_data', { data: encrypted });
    } catch (err) {
      console.warn('Tauri invoke save_health_data warning:', err);
    }
  }
}

export async function loadOmniData(key: string, defaultValue: unknown = null): Promise<unknown> {
  const fullKey = key.startsWith('omni_') ? key : `omni_${key}`;
  let raw: string | null = null;

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const dataStr = await invoke<string>('load_health_data');
      if (dataStr && dataStr !== '{}') {
        raw = dataStr;
      }
    } catch (err) {
      console.warn('Tauri invoke load_health_data warning:', err);
    }
  }

  if (!raw) {
    raw = localStorage.getItem(DATA_STORAGE_PREFIX + 'full_map');
  }

  if (raw) {
    try {
      const decrypted = await decryptData(raw);
      const parsed = JSON.parse(decrypted);
      if (parsed && typeof parsed === 'object' && fullKey in parsed) {
        return parsed[fullKey];
      }
      if (parsed && typeof parsed === 'object' && key in parsed) {
        return parsed[key];
      }
    } catch {
      // Fallback to direct localStorage key below
    }
  }

  try {
    const direct = localStorage.getItem(fullKey);
    return direct ? JSON.parse(direct) : defaultValue;
  } catch {
    return defaultValue;
  }
}

export async function listDesktopSnapshots(): Promise<DesktopSnapshotInfo[]> {
  if (!isTauriEnvironment()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<DesktopSnapshotInfo[]>('list_backups');
  } catch {
    return [];
  }
}

export async function restoreDesktopSnapshot(fileName: string): Promise<string | null> {
  if (!isTauriEnvironment()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('restore_backup', { fileName });
  } catch {
    return null;
  }
}
