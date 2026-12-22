import i18n from '../i18n';
import { decryptData, encryptData, sha256Hex } from './cryptoVault';
import {
  CORE_DATA_KEYS,
  createLocalSnapshot,
  getAllLocalDataMap,
  getDeviceId,
  getUserPrefs,
  writeLocalDataMap,
} from './omniStore';

/**
 * Cross-Device Zero-Knowledge Encrypted Sync Engine (.omnivault)
 *
 * Compatible across:
 *   - Omni Web App (React + TypeScript + localStorage)
 *   - Omni Desktop (Rust Tauri v2)
 *   - Omni Mobile (Flutter Android APK)
 *
 * Features:
 *   - Optional AES-GCM-256 passphrase encryption (PBKDF2-SHA256, 120k iter, random salt & IV)
 *   - SHA-256 integrity verification checksum over canonical JSON payload
 *   - Deterministic record-level merge (union by id/fingerprint, latest updatedAt/timestamp wins)
 *   - Pre-merge diff preview (added, updated, conflicts, unchanged)
 *   - Safety rollback snapshot automatically taken before applying incoming merge
 */

export interface OmniVaultBundle {
  format: 'omni-vault';
  version: 1;
  deviceId: string;
  deviceLabel: string;
  exportedAt: string;
  encrypted: boolean;
  checksum: string;
  payload: string;
}

export interface KeyMergeDiff {
  key: string;
  added: number;
  updated: number;
  conflicts: number;
  unchanged: number;
}

export interface SyncMergePreview {
  merged: Record<string, unknown>;
  summary: {
    totalAdded: number;
    totalUpdated: number;
    totalConflicts: number;
    totalUnchanged: number;
    keysChanged: number;
    perKey: KeyMergeDiff[];
  };
}

const ALLOWED_SYNC_KEYS = new Set<string>([
  ...CORE_DATA_KEYS,
  'omni_custom_themes_v2',
  'omni_active_theme_id_v2',
]);

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

function getRecordId(item: Record<string, unknown>): string {
  if (typeof item.id === 'string' && item.id.trim()) return item.id.trim();
  if (typeof item.id === 'number') return String(item.id);
  // Deterministic content fingerprint for legacy records without explicit id
  const fp = [
    item.date ?? '',
    item.time ?? '',
    item.timestamp ?? '',
    item.value ?? item.amount ?? item.systolic ?? item.weight ?? item.name ?? '',
  ].join('|');
  return `fp:${fp}`;
}

function getRecordTimestamp(item: Record<string, unknown>): number {
  const candidates = [item.updatedAt, item.timestamp, item.createdAt, item.date];
  for (const c of candidates) {
    if (typeof c === 'number' && Number.isFinite(c)) return c;
    if (typeof c === 'string' && c.trim()) {
      const t = Date.parse(c);
      if (!Number.isNaN(t)) return t;
    }
  }
  return 0;
}

export function previewSyncMerge(
  localMap: Record<string, unknown>,
  incomingMap: Record<string, unknown>
): SyncMergePreview {
  const merged: Record<string, unknown> = { ...localMap };
  const perKey: KeyMergeDiff[] = [];
  let totalAdded = 0;
  let totalUpdated = 0;
  let totalConflicts = 0;
  let totalUnchanged = 0;

  for (const [key, incomingVal] of Object.entries(incomingMap)) {
    if (!ALLOWED_SYNC_KEYS.has(key)) continue;
    if (incomingVal === undefined || incomingVal === null) continue;

    const localVal = localMap[key];

    // Array collections (trackers): deterministic record-level merge
    if (Array.isArray(incomingVal)) {
      const localArr = Array.isArray(localVal) ? localVal : [];
      const recordMap = new Map<string, Record<string, unknown>>();
      const localOriginIds = new Set<string>();

      for (const rawItem of localArr) {
        if (rawItem && typeof rawItem === 'object' && !Array.isArray(rawItem)) {
          const item = rawItem as Record<string, unknown>;
          const id = getRecordId(item);
          recordMap.set(id, item);
          localOriginIds.add(id);
        }
      }

      let added = 0;
      let updated = 0;
      let conflicts = 0;
      let unchanged = 0;

      for (const rawInc of incomingVal) {
        if (!rawInc || typeof rawInc !== 'object' || Array.isArray(rawInc)) continue;
        const inc = rawInc as Record<string, unknown>;
        const id = getRecordId(inc);

        if (!recordMap.has(id)) {
          recordMap.set(id, inc);
          added++;
          continue;
        }

        const existing = recordMap.get(id)!;
        if (stableStringify(existing) === stableStringify(inc)) {
          unchanged++;
          continue;
        }

        // Conflict detected: latest timestamp wins, otherwise incoming breaks exact tie
        conflicts++;
        const existingTs = getRecordTimestamp(existing);
        const incTs = getRecordTimestamp(inc);
        if (incTs >= existingTs) {
          recordMap.set(id, inc);
          updated++;
        }
      }

      const combined = Array.from(recordMap.values()).sort(
        (a, b) => getRecordTimestamp(b) - getRecordTimestamp(a)
      );
      merged[key] = combined;

      if (added || updated || conflicts || unchanged) {
        perKey.push({ key, added, updated, conflicts, unchanged });
      }
      totalAdded += added;
      totalUpdated += updated;
      totalConflicts += conflicts;
      totalUnchanged += unchanged;
      continue;
    }

    // Scalar / object preferences
    if (localVal === undefined || localVal === null) {
      merged[key] = incomingVal;
      perKey.push({ key, added: 1, updated: 0, conflicts: 0, unchanged: 0 });
      totalAdded++;
    } else if (stableStringify(localVal) === stableStringify(incomingVal)) {
      totalUnchanged++;
    } else {
      merged[key] = incomingVal;
      perKey.push({ key, added: 0, updated: 1, conflicts: 1, unchanged: 0 });
      totalUpdated++;
      totalConflicts++;
    }
  }

  return {
    merged,
    summary: {
      totalAdded,
      totalUpdated,
      totalConflicts,
      totalUnchanged,
      keysChanged: perKey.filter((p) => p.added > 0 || p.updated > 0).length,
      perKey,
    },
  };
}

export async function exportSyncBundle(options?: {
  passphrase?: string;
  deviceLabel?: string;
  dataMap?: Record<string, unknown>;
  deviceId?: string;
}): Promise<OmniVaultBundle> {
  const dataMap = options?.dataMap ?? getAllLocalDataMap();
  const filtered: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(dataMap)) {
    if (ALLOWED_SYNC_KEYS.has(k)) {
      filtered[k] = v;
    }
  }
  const canonical = stableStringify(filtered);
  const checksum = await sha256Hex(canonical);
  const pass = options?.passphrase?.trim() || '';
  const encrypted = pass.length > 0;
  const payload = encrypted ? await encryptData(canonical, pass) : canonical;

  return {
    format: 'omni-vault',
    version: 1,
    deviceId: options?.deviceId ?? getDeviceId(),
    deviceLabel: options?.deviceLabel ?? getUserPrefs().deviceLabel,
    exportedAt: new Date().toISOString(),
    encrypted,
    checksum,
    payload,
  };
}

export async function parseSyncBundle(
  rawText: string,
  passphrase?: string
): Promise<{ bundle: OmniVaultBundle; dataMap: Record<string, unknown>; verified: boolean }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid sync file: not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid sync file structure.');
  }

  const obj = parsed as Partial<OmniVaultBundle>;
  if (obj.format !== 'omni-vault' || obj.version !== 1 || typeof obj.payload !== 'string') {
    throw new Error('Unrecognized sync format. Expected an Omni .omnivault bundle (v1).');
  }

  let canonicalJson: string;
  if (obj.encrypted) {
    if (!passphrase || !passphrase.trim()) {
      throw new Error('PASSPHRASE_REQUIRED');
    }
    canonicalJson = await decryptData(obj.payload, passphrase.trim());
  } else {
    canonicalJson = obj.payload;
  }

  const computedHash = await sha256Hex(canonicalJson);
  const verified = computedHash === obj.checksum;
  if (!verified) {
    throw new Error('Integrity verification failed: SHA-256 checksum mismatch.');
  }

  let dataMapRaw: unknown;
  try {
    dataMapRaw = JSON.parse(canonicalJson);
  } catch {
    throw new Error('Decrypted sync payload is corrupted.');
  }

  if (!dataMapRaw || typeof dataMapRaw !== 'object' || Array.isArray(dataMapRaw)) {
    throw new Error('Sync payload must be a key-value map.');
  }

  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(dataMapRaw as Record<string, unknown>)) {
    if (ALLOWED_SYNC_KEYS.has(k)) {
      sanitized[k] = v;
    }
  }

  return {
    bundle: obj as OmniVaultBundle,
    dataMap: sanitized,
    verified,
  };
}

export function applySyncMerge(merged: Record<string, unknown>): void {
  createLocalSnapshot(i18n.t('backup.pre_sync_snapshot', { defaultValue: 'Pre-Sync Safety Backup' }));
  writeLocalDataMap(merged);
}

export function downloadSyncBundle(bundle: OmniVaultBundle): void {
  const dateStr = new Date().toISOString().split('T')[0];
  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `omni_sync_${dateStr}.omnivault`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Compact base64url sync code for offline clipboard / air-gapped transfer
export function encodeCompactSyncCode(bundle: OmniVaultBundle): string {
  const json = JSON.stringify(bundle);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `OMNI1:${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function decodeCompactSyncCode(code: string): string {
  const trimmed = code.trim();
  if (!trimmed.startsWith('OMNI1:')) {
    return trimmed; // Allow pasting raw .omnivault JSON directly
  }
  const b64url = trimmed.slice('OMNI1:'.length);
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}
